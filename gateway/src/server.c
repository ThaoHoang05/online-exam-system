#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <signal.h>
#include <time.h>
#include <unistd.h>
#include <getopt.h>
#include <sys/signalfd.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include "frame.h"
#include "stream.h"
#include "conn.h"
#include "poller.h"
#include "tcpopt.h"

#define MAX_CLIENT        300    /* 5 phòng x 50 thí sinh + giảng viên, admin, dư cho kết nối lại */
#define LISTEN_BACKLOG    512
#define SWEEP_INTERVAL_MS 1000   /* mỗi giây quét hết giờ chờ một lần */
#define MAX_EVENTS        (MAX_CLIENT + 8)

/* Cấu hình, đổi được bằng tham số dòng lệnh */
static int maxPerIp      = 10;      /* -i: số kết nối tối đa mỗi IP, 0 = không giới hạn */
static int idleTimeoutMs = 30000;   /* -t: im lặng quá lâu -> đóng (client PING mỗi 10 s) */
static int frameTimeoutMs = 10000;  /* -f: một frame gửi dở quá lâu -> đóng (chống nhỏ giọt) */

/* Trạng thái server. Tra kết nối theo fd: connByFd[fd]. */
static struct Poller *poller;
static struct Conn *connByFd[POLLER_MAX_FDS];
static int maxFdInUse = -1;
static int liveCount = 0;
static uint64_t nextConnId = 1;
static int listenFd = -1, sigFd = -1;
static int running = 1;

/* Đồng hồ đơn điệu (không nhảy khi chỉnh giờ hệ thống): dùng để đo khoảng thời gian */
static long long monoMs(void){
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/* Giờ thực (ms từ 1970): gửi cho client để đồng bộ đồng hồ */
static long long serverNowMs(void){
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/** Gỡ khỏi poller, đóng, giải phóng. Chỉ gọi ở cuối vòng lặp (giải phóng trễ). */
static void connClose(struct Conn *c){
    int fd = c->fd;
    printf("#%llu %s closed: %s\n", (unsigned long long)c->id, c->ip,
           c->closeReason ? c->closeReason : "unknown");
    pollerDel(poller, fd);
    connByFd[fd] = NULL;
    liveCount--;
    connFree(c);                      /* close(fd) đúng một lần ở đây */
    while(maxFdInUse >= 0 && connByFd[maxFdInUse] == NULL) maxFdInUse--;
}

static void reply(struct Conn *c, uint8_t type, uint32_t corrId, const char *json){
    connSendFrame(c, type, corrId, json, strlen(json));
}

/** Xử lý một frame hoàn chỉnh. f->payload chỉ hợp lệ trong hàm này (trỏ vào bộ đệm đọc). */
static void handleFrame(struct Conn *c, const struct Frame *f){
    char json[128];
    int shown = f->payloadLen > 80 ? 80 : (int)f->payloadLen;

    printf("#%llu <- %s corrId=%u len=%zu %.*s%s\n", (unsigned long long)c->id,
           frameTypeName(f->type), f->corrId, f->payloadLen,
           shown, f->payload, f->payloadLen > 80 ? "..." : "");

    switch(f->type){
        case MSG_HELLO:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld,\"connId\":%llu}",
                     serverNowMs(), (unsigned long long)c->id);
            reply(c, MSG_HELLO_OK, f->corrId, json);
            break;
        case MSG_PING:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld}", serverNowMs());
            reply(c, MSG_PONG, f->corrId, json);
            break;
        case MSG_ECHO:
            connSendFrame(c, MSG_ECHO_OK, f->corrId, f->payload, f->payloadLen);
            break;
        case MSG_BYE:
            reply(c, MSG_BYE_OK, f->corrId, "{}");
            connMarkClose(c, CONN_CLOSE_AFTER_FLUSH, "client said BYE");
            break;
        default:
            /* Loại lạ: báo lỗi nhưng KHÔNG đóng, vì ranh giới frame vẫn đúng */
            reply(c, MSG_ERROR, f->corrId, "{\"code\":\"UNKNOWN_TYPE\"}");
            break;
    }
}

/** Đọc lặp đến EAGAIN; sau mỗi lần đọc cắt hết frame hoàn chỉnh. */
static void handleRead(struct Conn *c){
    for(;;){
        size_t space;
        char *dst = streamWritePtr(&c->in, &space);
        if(dst == NULL){
            connMarkClose(c, CONN_CLOSE_NOW, "read buffer full");
            return;
        }

        ssize_t bytes = recv(c->fd, dst, space, 0);
        if(bytes == 0){
            connMarkClose(c, CONN_CLOSE_NOW, "client closed (FIN)");
            return;
        }
        if(bytes < 0){
            if(errno == EINTR) continue;
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;
            /* ECONNRESET (RST), ETIMEDOUT (keepalive / TCP_USER_TIMEOUT báo chết)... */
            connMarkClose(c, CONN_CLOSE_NOW, strerror(errno));
            return;
        }

        long long now = monoMs();
        c->lastActiveMs = now;
        if(c->in.len == 0) c->frameStartMs = now;   /* byte đầu tiên của một frame mới */
        c->in.len += (size_t)bytes;

        size_t off = 0;
        for(;;){
            struct Frame f;
            size_t used;
            int r = frameParse(c->in.data + off, c->in.len - off, &f, &used);
            if(r == FRAME_NEED_MORE) break;
            if(r == FRAME_BAD){
                connMarkClose(c, CONN_CLOSE_NOW, "bad frame length");
                return;
            }
            handleFrame(c, &f);
            off += used;
            if(c->closing != CONN_OPEN) return;
        }
        streamConsume(&c->in, off);
        /* Còn byte dở thì đó là đầu một frame mới; hết thì không có frame dở */
        c->frameStartMs = c->in.len > 0 ? now : 0;
    }
}

/* Đếm kết nối đang mở từ cùng một IP */
static int countFromIp(in_addr_t ip4){
    int n = 0;
    for(int fd = 0; fd <= maxFdInUse; fd++){
        if(connByFd[fd] != NULL && connByFd[fd]->ip4 == ip4) n++;
    }
    return n;
}

/** accept lặp đến EAGAIN; kiểm tra giới hạn tổng và theo IP trước khi nhận. */
static void acceptClients(void){
    for(;;){
        struct sockaddr_in addr;
        socklen_t len = sizeof(addr);
        int fd = accept(listenFd, (struct sockaddr *)&addr, &len);
        if(fd < 0){
            if(errno == EINTR || errno == ECONNABORTED) continue;
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;
            perror("accept");      /* EMFILE/ENFILE: hết fd, thử lại vòng sau */
            return;
        }

        char ip[INET_ADDRSTRLEN];
        inet_ntop(AF_INET, &addr.sin_addr, ip, sizeof(ip));

        if(liveCount >= MAX_CLIENT){
            printf("[security] reject %s: server full (%d)\n", ip, MAX_CLIENT);
            close(fd);
            continue;
        }
        if(maxPerIp > 0 && countFromIp(addr.sin_addr.s_addr) >= maxPerIp){
            printf("[security] reject %s: more than %d connections from this IP\n", ip, maxPerIp);
            close(fd);
            continue;
        }
        if(fd >= POLLER_MAX_FDS){
            printf("[security] reject %s: fd %d >= %d\n", ip, fd, POLLER_MAX_FDS);
            close(fd);
            continue;
        }

        tcpApplyOptions(fd);
        struct Conn *c = connNew(fd, nextConnId++);
        if(c == NULL){
            close(fd);
            continue;
        }
        strcpy(c->ip, ip);
        c->ip4 = addr.sin_addr.s_addr;
        c->lastActiveMs = monoMs();

        if(pollerAdd(poller, fd, POLLER_READ) < 0){
            connFree(c);
            continue;
        }
        connByFd[fd] = c;
        liveCount++;
        if(fd > maxFdInUse) maxFdInUse = fd;

        char opts[160];
        tcpDescribeOptions(fd, opts, sizeof(opts));
        printf("#%llu %s:%d connected (fd %d, live %d) tcp: %s\n", (unsigned long long)c->id,
               ip, ntohs(addr.sin_port), fd, liveCount, opts);
    }
}

/** Mỗi giây: đóng kết nối im lặng quá lâu hoặc gửi một frame quá lâu chưa xong. */
static void sweepTimeouts(long long now){
    for(int fd = 0; fd <= maxFdInUse; fd++){
        struct Conn *c = connByFd[fd];
        if(c == NULL || c->closing == CONN_CLOSE_NOW) continue;

        if(now - c->lastActiveMs > idleTimeoutMs){
            connMarkClose(c, CONN_CLOSE_NOW, "idle timeout");
        } else if(c->frameStartMs != 0 && now - c->frameStartMs > frameTimeoutMs){
            connMarkClose(c, CONN_CLOSE_NOW, "frame not completed in time (slow sender)");
        }
    }
}

/** Cuối vòng: đóng kết nối đã đánh dấu; bật/tắt theo dõi ghi theo hàng đợi. */
static void endOfLoop(void){
    for(int fd = 0; fd <= maxFdInUse; fd++){
        struct Conn *c = connByFd[fd];
        if(c == NULL) continue;

        if(c->closing == CONN_CLOSE_NOW ||
           (c->closing == CONN_CLOSE_AFTER_FLUSH && c->outLen == 0)){
            connClose(c);
            continue;
        }
        /* Chỉ theo dõi ghi khi hàng đợi còn dữ liệu, nếu không poll/select báo liên tục */
        int want = c->outLen > 0;
        if(want != c->watchWrite){
            int ev = (c->closing == CONN_OPEN ? POLLER_READ : 0) | (want ? POLLER_WRITE : 0);
            pollerMod(poller, fd, ev);
            c->watchWrite = want;
        }
    }
}

static void handleSignal(void){
    struct signalfd_siginfo si;
    while(read(sigFd, &si, sizeof(si)) == (ssize_t)sizeof(si)){
        printf("received signal %u, shutting down\n", si.ssi_signo);
        running = 0;
    }
}

/** Tắt gọn: gửi nốt những gì còn trong hàng đợi (không chờ), đóng mọi kết nối. */
static void shutdownAll(void){
    int closed = 0;
    for(int fd = 0; fd <= maxFdInUse; fd++){
        struct Conn *c = connByFd[fd];
        if(c == NULL) continue;
        connFlush(c);
        connMarkClose(c, CONN_CLOSE_NOW, "server shutdown");
        connClose(c);
        closed++;
    }
    printf("closed %d connections\n", closed);
}

static void usage(const char *prog){
    fprintf(stderr,
        "Usage: %s [-i maxPerIp] [-t idleSec] [-f frameSec] PORT\n"
        "  -i  max connections per IP (default 10, 0 = unlimited)\n"
        "  -t  idle timeout in seconds (default 30)\n"
        "  -f  max seconds to receive one frame (default 10)\n", prog);
}

int main(int argc, char *argv[]){
    int opt;
    while((opt = getopt(argc, argv, "i:t:f:")) != -1){
        switch(opt){
            case 'i': maxPerIp = atoi(optarg); break;
            case 't': idleTimeoutMs = atoi(optarg) * 1000; break;
            case 'f': frameTimeoutMs = atoi(optarg) * 1000; break;
            default: usage(argv[0]); return -1;
        }
    }
    if(optind != argc - 1){
        usage(argv[0]);
        return -1;
    }
    int port = atoi(argv[optind]);
    if(port <= 0 || port > 65535 || idleTimeoutMs <= 0 || frameTimeoutMs <= 0 || maxPerIp < 0){
        usage(argv[0]);
        return -1;
    }

    /* SIGPIPE: ghi vào kết nối đã đóng không được giết server (đã dùng MSG_NOSIGNAL, thêm cho chắc) */
    signal(SIGPIPE, SIG_IGN);

    /* SIGINT, SIGTERM: chặn rồi nhận qua signalfd, như một sự kiện bình thường trong vòng lặp */
    sigset_t mask;
    sigemptyset(&mask);
    sigaddset(&mask, SIGINT);
    sigaddset(&mask, SIGTERM);
    if(sigprocmask(SIG_BLOCK, &mask, NULL) < 0){ perror("sigprocmask"); return -1; }
    sigFd = signalfd(-1, &mask, SFD_NONBLOCK | SFD_CLOEXEC);
    if(sigFd < 0){ perror("signalfd"); return -1; }

    /*-- Socket nghe --*/
    listenFd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if(listenFd < 0){ perror("socket"); return -1; }
    int on = 1;
    setsockopt(listenFd, SOL_SOCKET, SO_REUSEADDR, &on, sizeof(on));

    struct sockaddr_in serverAddress;
    memset(&serverAddress, 0, sizeof(serverAddress));
    serverAddress.sin_family = AF_INET;
    serverAddress.sin_port = htons(port);
    serverAddress.sin_addr.s_addr = htonl(INADDR_ANY);
    if(bind(listenFd, (struct sockaddr *)&serverAddress, sizeof(serverAddress)) < 0){ perror("bind"); return -1; }
    if(listen(listenFd, LISTEN_BACKLOG) < 0){ perror("listen"); return -1; }

    poller = pollerNew();
    if(poller == NULL || pollerAdd(poller, listenFd, POLLER_READ) < 0 || pollerAdd(poller, sigFd, POLLER_READ) < 0){
        fprintf(stderr, "ERROR: cannot init poller\n");
        return -1;
    }

    printf("SERVER [%s] listening on %d: max %d clients, %d per IP, idle %d s, frame %d s\n",
           pollerName(), port, MAX_CLIENT, maxPerIp, idleTimeoutMs / 1000, frameTimeoutMs / 1000);

    struct PollerEvent evs[MAX_EVENTS];
    long long nextSweep = monoMs() + SWEEP_INTERVAL_MS;

    while(running){
        /* Hết giờ chờ của poll/select = thời điểm quét kế tiếp: không cần timerfd */
        long long wait = nextSweep - monoMs();
        int n = pollerWait(poller, wait > 0 ? (int)wait : 0, evs, MAX_EVENTS);
        if(n < 0){
            if(errno == EINTR) continue;
            perror(pollerName());
            break;
        }

        for(int k = 0; k < n; k++){
            int fd = evs[k].fd;
            int ev = evs[k].events;

            if(fd == listenFd){ acceptClients(); continue; }
            if(fd == sigFd){ handleSignal(); continue; }

            struct Conn *c = connByFd[fd];
            if(c == NULL || c->closing == CONN_CLOSE_NOW) continue;

            if(ev & POLLER_WRITE){
                if(connFlush(c) < 0) connMarkClose(c, CONN_CLOSE_NOW, "send error");
            }
            if(c->closing == CONN_OPEN && (ev & (POLLER_READ | POLLER_ERROR))){
                handleRead(c);
            }
        }

        long long now = monoMs();
        if(now >= nextSweep){
            sweepTimeouts(now);
            nextSweep = now + SWEEP_INTERVAL_MS;
        }
        endOfLoop();
    }

    shutdownAll();
    pollerFree(poller);
    close(listenFd);
    close(sigFd);
    printf("server stopped\n");
    return 0;
}

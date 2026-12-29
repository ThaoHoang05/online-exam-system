/*
 * Phía client: nhận kết nối TCP, đọc và cắt frame, tự trả lời HELLO/PING/BYE,
 * chuyển mọi loại khác sang backend, kiểm soát hết giờ chờ và đóng kết nối.
 *
 * Quy tắc: giữa vòng lặp chỉ ĐÁNH DẤU đóng (connMarkClose); việc close/free làm ở
 * clientsEndOfLoop. Nhờ vậy không chỗ nào còn cầm con trỏ Conn đã giải phóng.
 */
#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include "gateway.h"
#include "clock.h"
#include "tcpopt.h"
#include "log.h"

static void reply(struct Conn *c, uint8_t type, uint32_t corrId, const char *json){
    connSendFrame(c, type, corrId, json, strlen(json));
}

void clientReplyError(struct Conn *c, uint32_t corrId, const char *code){
    char json[64];
    snprintf(json, sizeof(json), "{\"code\":\"%s\"}", code);
    reply(c, MSG_ERROR, corrId, json);
}

struct Conn *clientFindById(uint64_t connId){
    for(int fd = 0; fd <= gw.maxFdInUse; fd++){
        if(gw.connByFd[fd] != NULL && gw.connByFd[fd]->id == connId) return gw.connByFd[fd];
    }
    return NULL;
}

/** Gỡ khỏi poller, báo backend, đóng fd, giải phóng. Chỉ gọi ở cuối vòng lặp. */
static void closeClient(struct Conn *c){
    int fd = c->fd;
    const char *reason = c->closeReason ? c->closeReason : "unknown";
    /* Client tự rời đi, hoặc gateway đang tắt, là chuyện thường; còn lại (hết giờ, frame hỏng...) thì cảnh báo */
    int normal = strncmp(reason, "client ", 7) == 0 || strcmp(reason, "server shutdown") == 0;
    logLine(normal ? LOG_INFO : LOG_WARN, "CLIENT", "#%llu %s closed: %s", (unsigned long long)c->id, c->ip, reason);
    backendNotifyClose(c, reason);

    pollerDel(gw.poller, fd);
    gw.connByFd[fd] = NULL;
    gw.liveCount--;
    connFree(c);                      /* close(fd) đúng một lần ở đây */
    while(gw.maxFdInUse >= 0 && gw.connByFd[gw.maxFdInUse] == NULL) gw.maxFdInUse--;
}

/* ===================== Nhận kết nối ===================== */

static int countFromIp(in_addr_t ip4){
    int n = 0;
    for(int fd = 0; fd <= gw.maxFdInUse; fd++){
        if(gw.connByFd[fd] != NULL && gw.connByFd[fd]->ip4 == ip4) n++;
    }
    return n;
}

/* Lý do từ chối, hoặc NULL nếu nhận được */
static const char *admissionError(int fd, in_addr_t ip4, char *buf, size_t cap){
    if(gw.liveCount >= MAX_CLIENT){
        snprintf(buf, cap, "server full (%d)", MAX_CLIENT);
        return buf;
    }
    if(gw.maxPerIp > 0 && countFromIp(ip4) >= gw.maxPerIp){
        snprintf(buf, cap, "more than %d connections from this IP", gw.maxPerIp);
        return buf;
    }
    if(fd >= POLLER_MAX_FDS){
        snprintf(buf, cap, "fd %d >= %d", fd, POLLER_MAX_FDS);
        return buf;
    }
    return NULL;
}

void clientsAccept(int listenFd){
    for(;;){
        struct sockaddr_in addr;
        socklen_t len = sizeof(addr);
        /* NONBLOCK đặt ngay lúc nhận, thay cho hai lời gọi fcntl; CLOEXEC: tiến trình con không giữ socket của client */
        int fd = accept4(listenFd, (struct sockaddr *)&addr, &len, SOCK_NONBLOCK | SOCK_CLOEXEC);
        if(fd < 0){
            if(errno == EINTR || errno == ECONNABORTED) continue;
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;
            logErrno("accept4");      /* EMFILE/ENFILE: hết fd, thử lại vòng sau */
            return;
        }

        char ip[INET_ADDRSTRLEN];
        inet_ntop(AF_INET, &addr.sin_addr, ip, sizeof(ip));

        char why[64];
        if(admissionError(fd, addr.sin_addr.s_addr, why, sizeof(why)) != NULL){
            logLine(LOG_WARN, "SECURITY", "reject %s: %s", ip, why);
            close(fd);
            continue;
        }

        tcpApplyOptions(fd);
        struct Conn *c = connNew(fd, gw.nextConnId++);
        if(c == NULL){
            close(fd);
            continue;
        }
        strcpy(c->ip, ip);
        c->ip4 = addr.sin_addr.s_addr;
        c->lastActiveMs = monoMs();

        if(pollerAdd(gw.poller, fd, POLLER_READ) < 0){
            connFree(c);
            continue;
        }
        gw.connByFd[fd] = c;
        gw.liveCount++;
        if(fd > gw.maxFdInUse) gw.maxFdInUse = fd;
        backendNotifyOpen(c);

        logLine(LOG_OK, "CLIENT", "#%llu %s:%d connected (fd %d, live %d)", (unsigned long long)c->id,
                ip, ntohs(addr.sin_port), fd, gw.liveCount);
        if(c->id == 1){     /* kết nối nào cũng đặt giống nhau, nên chỉ in một lần để kiểm chứng */
            char opts[160];
            tcpDescribeOptions(fd, opts, sizeof(opts));
            logLine(LOG_DIM, "CLIENT", "tcp options: %s", opts);
        }
    }
}

/* ===================== Đọc và xử lý frame ===================== */

/** HELLO, PING, BYE thuộc về kết nối nên gateway tự trả lời; mọi loại khác chuyển cho backend. */
static void handleFrame(struct Conn *c, const struct Frame *f){
    char json[128];

    /* Không in payload: có thể chứa mật khẩu, token hoặc đáp án */
    logLine(f->type == MSG_PING ? LOG_DIM : LOG_INFO, "FRAME", "#%llu <- %s(0x%02x) corrId=%u len=%zu", (unsigned long long)c->id,
            frameTypeName(f->type), f->type, f->corrId, f->payloadLen);

    switch(f->type){
        case MSG_HELLO:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld,\"connId\":%llu,\"backend\":%s}",
                     wallMs(), (unsigned long long)c->id, backendIsUp() ? "true" : "false");
            reply(c, MSG_HELLO_OK, f->corrId, json);
            break;
        case MSG_PING:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld}", wallMs());
            reply(c, MSG_PONG, f->corrId, json);
            break;
        case MSG_BYE:
            /* Không đóng ngay: các yêu cầu gửi trước BYE vẫn phải nhận được trả lời.
               clientsEndOfLoop gửi BYE_OK khi inflight về 0. Frame gửi sau BYE bị bỏ qua. */
            c->byePending = 1;
            c->byeCorrId = f->corrId;
            break;
        default:
            /* Cả dải IPC chỉ dành cho gateway <-> backend; chặn theo dải để mã IPC thêm sau tự bị chặn */
            if(f->type >= MSG_IPC_FIRST && f->type <= MSG_IPC_LAST){
                clientReplyError(c, f->corrId, "FORBIDDEN_TYPE");
                break;
            }
            backendForward(c, f);
            break;
    }
}

/**
 * Cắt và xử lý các frame đang có trong bộ đệm.
 * Backpressure: đủ MAX_INFLIGHT_PER_CONN yêu cầu chưa có trả lời thì DỪNG, để phần còn lại
 * trong bộ đệm và ngừng đọc socket. Client gửi tiếp thì TCP của nó tự chậm lại.
 */
static void processBuffer(struct Conn *c){
    size_t off = 0;
    for(;;){
        if(c->byePending) break;
        if(c->inflight >= MAX_INFLIGHT_PER_CONN){ c->paused = 1; break; }
        struct Frame f;
        size_t used;
        int r = frameParse(c->in.data + off, c->in.len - off, &f, &used);
        if(r == FRAME_NEED_MORE) break;
        if(r == FRAME_BAD){
            connMarkClose(c, CONN_CLOSE_NOW, "bad frame length");
            return;
        }
        if(r == FRAME_BAD_HASH){
            logLine(LOG_ERROR, "SECURITY", "#%llu %s: SHA-256 mismatch, frame was altered", (unsigned long long)c->id, c->ip);
            connMarkClose(c, CONN_CLOSE_NOW, "bad frame SHA-256");
            return;
        }
        handleFrame(c, &f);
        off += used;
        if(c->closing != CONN_OPEN) break;
    }
    streamConsume(&c->in, off);
    c->frameStartMs = c->in.len > 0 ? monoMs() : 0;
}

/** Đọc lặp đến EAGAIN; sau mỗi lần đọc xử lý hết frame hoàn chỉnh. */
static void readFrames(struct Conn *c){
    for(;;){
        if(c->paused || c->byePending) return;   /* đang chờ backend: không đọc thêm */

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

        c->lastActiveMs = monoMs();
        c->in.len += (size_t)bytes;
        processBuffer(c);
        if(c->closing != CONN_OPEN) return;
    }
}

void clientOnEvent(struct Conn *c, int events){
    /* Đang tạm dừng đọc mà poll vẫn báo lỗi/HUP (poll luôn báo dù không đăng ký): đóng luôn,
       nếu không vòng lặp sẽ quay rỗng cho tới khi hết tạm dừng */
    if((c->paused || c->byePending) && (events & POLLER_ERROR) && !(events & POLLER_READ)){
        connMarkClose(c, CONN_CLOSE_NOW, "connection error while waiting for backend");
        return;
    }
    if(events & POLLER_WRITE){
        if(connFlush(c) < 0) connMarkClose(c, CONN_CLOSE_NOW, "send error");
    }
    if(c->closing == CONN_OPEN && (events & (POLLER_READ | POLLER_ERROR))){
        readFrames(c);
    }
}

/* ===================== Theo nhịp vòng lặp ===================== */

void clientsSweep(long long now){
    for(int fd = 0; fd <= gw.maxFdInUse; fd++){
        struct Conn *c = gw.connByFd[fd];
        if(c == NULL || c->closing == CONN_CLOSE_NOW) continue;

        if(now - c->lastActiveMs > gw.idleTimeoutMs){
            connMarkClose(c, CONN_CLOSE_NOW, "idle timeout");
        } else if(!c->paused && !c->byePending && c->frameStartMs != 0
                  && now - c->frameStartMs > gw.frameTimeoutMs){
            /* Đang tạm dừng vì chờ backend thì bộ đệm đầy frame trọn vẹn: không tính là gửi chậm */
            connMarkClose(c, CONN_CLOSE_NOW, "frame not completed in time (slow sender)");
        }
    }
}

void clientsEndOfLoop(void){
    for(int fd = 0; fd <= gw.maxFdInUse; fd++){
        struct Conn *c = gw.connByFd[fd];
        if(c == NULL) continue;

        /* Backend vừa trả bớt: frame đã nằm sẵn trong bộ đệm, xử lý luôn không chờ socket báo */
        if(c->paused && c->closing == CONN_OPEN && c->inflight < MAX_INFLIGHT_PER_CONN){
            c->paused = 0;
            processBuffer(c);
        }
        if(c->byePending && c->closing == CONN_OPEN && c->inflight == 0){
            reply(c, MSG_BYE_OK, c->byeCorrId, "{}");
            connMarkClose(c, CONN_CLOSE_AFTER_FLUSH, "client said BYE");
        }
        if(c->closing == CONN_CLOSE_NOW ||
           (c->closing == CONN_CLOSE_AFTER_FLUSH && c->outLen == 0)){
            closeClient(c);
            continue;
        }
        connWatch(c, gw.poller);
    }
}

void clientsCloseAll(void){
    int closed = 0;
    for(int fd = 0; fd <= gw.maxFdInUse; fd++){
        struct Conn *c = gw.connByFd[fd];
        if(c == NULL) continue;
        connFlush(c);                 /* gửi nốt những gì còn trong hàng đợi, không chờ */
        connMarkClose(c, CONN_CLOSE_NOW, "server shutdown");
        closeClient(c);
        closed++;
    }
    logLine(LOG_INFO, "SYSTEM", "closed %d connections", closed);
}

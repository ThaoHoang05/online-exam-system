/*
 * Gateway: điểm vào. Đọc tham số, mở socket nghe, chạy vòng lặp sự kiện một luồng.
 *
 * Mỗi vòng lặp:
 *   1. pollerWait   chờ sự kiện, tối đa tới lần quét kế tiếp
 *   2. phân phát    socket nghe -> accept; signalfd -> dừng; IPC -> backend; còn lại -> client
 *   3. quét         mỗi giây: hết giờ chờ của client và của yêu cầu gửi backend, nối lại backend
 *   4. cuối vòng    xử lý backend sập, cho client đọc tiếp, gửi BYE_OK, đóng thật các kết nối đã đánh dấu
 */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <signal.h>
#include <unistd.h>
#include <getopt.h>
#include <sys/signalfd.h>
#include <sys/socket.h>
#include <sys/un.h>
#include <arpa/inet.h>
#include "gateway.h"
#include "clock.h"
#include "log.h"

#define LISTEN_BACKLOG    512
#define SWEEP_INTERVAL_MS 1000
#define MAX_EVENTS        (MAX_CLIENT + 8)

struct Gateway gw = {
    .maxPerIp       = 10,
    .idleTimeoutMs  = 30000,
    .frameTimeoutMs = 10000,
    .backendPath    = "/tmp/exam-backend.sock",
    .maxFdInUse     = -1,
    .nextConnId     = 1,
};

static void usage(const char *prog){
    fprintf(stderr,
        "Usage: %s [-i maxPerIp] [-t idleSec] [-f frameSec] [-b backendSocket] PORT\n"
        "  -i  max connections per IP (default 10, 0 = unlimited)\n"
        "  -t  idle timeout in seconds (default 30)\n"
        "  -f  max seconds to receive one frame (default 10)\n"
        "  -b  backend Unix socket path (default /tmp/exam-backend.sock)\n", prog);
}

/** Đọc tham số vào gw. Trả cổng, hoặc -1 nếu tham số sai. */
static int parseArgs(int argc, char *argv[]){
    int opt;
    while((opt = getopt(argc, argv, "i:t:f:b:")) != -1){
        switch(opt){
            case 'i': gw.maxPerIp = atoi(optarg); break;
            case 't': gw.idleTimeoutMs = atoi(optarg) * 1000; break;
            case 'f': gw.frameTimeoutMs = atoi(optarg) * 1000; break;
            case 'b': gw.backendPath = optarg; break;
            default: return -1;
        }
    }
    if(optind != argc - 1) return -1;

    int port = atoi(argv[optind]);
    if(port <= 0 || port > 65535 || gw.idleTimeoutMs <= 0 || gw.frameTimeoutMs <= 0 || gw.maxPerIp < 0
       || strlen(gw.backendPath) >= sizeof(((struct sockaddr_un *)0)->sun_path)){
        return -1;
    }
    return port;
}

/** SIGINT, SIGTERM: chặn rồi nhận qua signalfd, như một sự kiện bình thường trong vòng lặp. */
static int openSignalFd(void){
    /* Ghi vào kết nối đã đóng không được giết server (send đã dùng MSG_NOSIGNAL, thêm cho chắc) */
    signal(SIGPIPE, SIG_IGN);

    sigset_t mask;
    sigemptyset(&mask);
    sigaddset(&mask, SIGINT);
    sigaddset(&mask, SIGTERM);
    if(sigprocmask(SIG_BLOCK, &mask, NULL) < 0){ logErrno("sigprocmask"); return -1; }
    int fd = signalfd(-1, &mask, SFD_NONBLOCK | SFD_CLOEXEC);
    if(fd < 0) logErrno("signalfd");
    return fd;
}

/** Trả 1 nếu đã nhận tín hiệu dừng. */
static int readSignals(int sigFd){
    struct signalfd_siginfo si;
    int stop = 0;
    while(read(sigFd, &si, sizeof(si)) == (ssize_t)sizeof(si)){
        logLine(LOG_INFO, "SYSTEM", "received signal %u, shutting down", si.ssi_signo);
        stop = 1;
    }
    return stop;
}

static int openListenSocket(int port){
    int fd = socket(AF_INET, SOCK_STREAM | SOCK_NONBLOCK | SOCK_CLOEXEC, 0);
    if(fd < 0){ logErrno("socket"); return -1; }
    int on = 1;
    setsockopt(fd, SOL_SOCKET, SO_REUSEADDR, &on, sizeof(on));

    struct sockaddr_in addr;
    memset(&addr, 0, sizeof(addr));
    addr.sin_family = AF_INET;
    addr.sin_port = htons(port);
    addr.sin_addr.s_addr = htonl(INADDR_ANY);
    if(bind(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0){ logErrno("bind"); close(fd); return -1; }
    if(listen(fd, LISTEN_BACKLOG) < 0){ logErrno("listen"); close(fd); return -1; }
    return fd;
}

int main(int argc, char *argv[]){
    int port = parseArgs(argc, argv);
    if(port < 0){
        usage(argv[0]);
        return -1;
    }

    /* Log ra file theo từng dòng (mặc định là theo khối 4 KB khi không phải terminal) */
    setvbuf(stdout, NULL, _IOLBF, 0);

    int sigFd = openSignalFd();
    if(sigFd < 0) return -1;
    int listenFd = openListenSocket(port);
    if(listenFd < 0) return -1;

    gw.poller = pollerNew();
    if(gw.poller == NULL || pollerAdd(gw.poller, listenFd, POLLER_READ) < 0
       || pollerAdd(gw.poller, sigFd, POLLER_READ) < 0){
        logLine(LOG_ERROR, "SYSTEM", "cannot init poller");
        return -1;
    }
    backendInit();

    logBanner("EXAM GATEWAY");
    logBannerRow("port", "%d", port);
    logBannerRow("limits", "%d clients, %d per IP", MAX_CLIENT, gw.maxPerIp);
    logBannerRow("timeouts", "idle %d s, frame %d s", gw.idleTimeoutMs / 1000, gw.frameTimeoutMs / 1000);
    logBannerRow("backend", "%s", gw.backendPath);
    logBannerEnd();

    backendConnect();     /* backend chưa chạy cũng không sao: gateway vẫn chạy, thử lại mỗi giây */

    struct PollerEvent evs[MAX_EVENTS];
    long long nextSweep = monoMs() + SWEEP_INTERVAL_MS;
    int running = 1;

    while(running){
        /* Hết giờ chờ của poll = thời điểm quét kế tiếp: không cần timerfd */
        long long wait = nextSweep - monoMs();
        int n = pollerWait(gw.poller, wait > 0 ? (int)wait : 0, evs, MAX_EVENTS);
        if(n < 0){
            if(errno == EINTR) continue;
            logErrno("poll");
            break;
        }

        for(int k = 0; k < n; k++){
            int fd = evs[k].fd;
            if(fd == listenFd){ clientsAccept(listenFd); continue; }
            if(fd == sigFd){ if(readSignals(sigFd)) running = 0; continue; }
            if(gw.ipc != NULL && fd == gw.ipc->fd){ backendOnEvent(evs[k].events); continue; }

            struct Conn *c = gw.connByFd[fd];
            if(c != NULL && c->closing != CONN_CLOSE_NOW) clientOnEvent(c, evs[k].events);
        }

        long long now = monoMs();
        if(now >= nextSweep){
            clientsSweep(now);
            backendSweep(now);
            nextSweep = now + SWEEP_INTERVAL_MS;
        }

        backendEndOfLoop();   /* trước: backend sập thì trả SERVICE_UNAVAILABLE cho client */
        clientsEndOfLoop();
        backendWatch();       /* sau: clientsEndOfLoop có thể vừa gửi thêm sang backend */
    }

    clientsCloseAll();
    backendShutdown();
    pollerFree(gw.poller);
    close(listenFd);
    close(sigFd);
    logLine(LOG_INFO, "SYSTEM", "server stopped");
    return 0;
}

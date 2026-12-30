/*
 * Phía backend: một kết nối Unix socket tới backend Node.js.
 *
 * Gateway không hiểu nghiệp vụ. Yêu cầu nào không phải HELLO/PING/BYE thì được bọc lại
 *   {"connId":N,"body":<payload gốc>}   corrId = ipcId mới (xem pending.h)
 * rồi gửi sang backend. Trả lời của backend mang đúng ipcId đó; gateway tra bảng pending
 * để biết trả cho client nào, với corrId gốc nào.
 */
#include <stdio.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/socket.h>
#include <sys/un.h>
#include "gateway.h"
#include "clock.h"
#include "pending.h"
#include "log.h"

static long long nextRetryMs = 0;
static int failLogged = 0;          /* chỉ in "not available" một lần cho tới khi nối được */

static const char ERR_UNAVAILABLE[] = "{\"code\":\"SERVICE_UNAVAILABLE\"}";
static const char ERR_TIMEOUT[]     = "{\"code\":\"TIMEOUT\"}";

void backendInit(void){
    pendingInit();
    nextRetryMs = monoMs() + IPC_RETRY_MS;
}

int backendIsUp(void){
    return gw.ipc != NULL;
}

/**
 * Kết thúc một yêu cầu: gửi frame (type, payload) cho client gốc nếu nó còn sống, rồi trả ô.
 * Dùng chung cho trả lời thật, TIMEOUT và SERVICE_UNAVAILABLE.
 */
static void finish(struct Pending *p, uint8_t type, const char *payload, size_t len){
    struct Conn *c = gw.connByFd[p->fd];
    if(c != NULL && c->id == p->connId){
        if(c->closing != CONN_CLOSE_NOW) connSendFrame(c, type, p->clientCorrId, payload, len);
        c->inflight--;      /* nếu client đang tạm dừng, clientsEndOfLoop sẽ cho đọc tiếp */
    }
    pendingRelease(p);
}

static void failAll(const char *payload, size_t len){
    for(int s = 0; s < PENDING_MAX; s++){
        struct Pending *p = pendingAt(s);
        if(p != NULL) finish(p, MSG_ERROR, payload, len);
    }
}

/* Thông báo không chờ trả lời (corrId 0) */
static void notify(uint8_t type, const char *json){
    if(gw.ipc != NULL && gw.ipc->closing == CONN_OPEN) connSendFrame(gw.ipc, type, 0, json, strlen(json));
}

void backendNotifyOpen(struct Conn *c){
    char json[96];
    snprintf(json, sizeof(json), "{\"connId\":%llu,\"ip\":\"%s\"}", (unsigned long long)c->id, c->ip);
    notify(IPC_CONN_OPEN, json);
}

void backendNotifyClose(struct Conn *c, const char *reason){
    char json[160];
    snprintf(json, sizeof(json), "{\"connId\":%llu,\"reason\":\"%s\"}", (unsigned long long)c->id, reason);
    notify(IPC_CONN_CLOSE, json);
}

/* ===================== Nối / mất kết nối ===================== */

void backendConnect(void){
    int fd = socket(AF_UNIX, SOCK_STREAM | SOCK_CLOEXEC, 0);
    if(fd < 0){ logErrno("socket(AF_UNIX)"); return; }

    struct sockaddr_un addr;
    memset(&addr, 0, sizeof(addr));
    addr.sun_family = AF_UNIX;
    strncpy(addr.sun_path, gw.backendPath, sizeof(addr.sun_path) - 1);

    /* Unix socket cục bộ: connect thành công hoặc báo lỗi ngay, không có bắt tay để chờ */
    if(connect(fd, (struct sockaddr *)&addr, sizeof(addr)) < 0){
        if(!failLogged){
            logLine(LOG_WARN, "BACKEND", "backend %s not available: %s (retry every %d ms)",
                   gw.backendPath, strerror(errno), IPC_RETRY_MS);
            failLogged = 1;
        }
        close(fd);
        return;
    }

    /* SO_PEERCRED: kernel cho biết pid/uid THẬT của tiến trình đầu bên kia.
       Chỉ chấp nhận backend chạy cùng người dùng với gateway. */
    struct ucred cred;
    socklen_t len = sizeof(cred);
    if(getsockopt(fd, SOL_SOCKET, SO_PEERCRED, &cred, &len) < 0){
        logErrno("SO_PEERCRED");
        close(fd);
        return;
    }
    if(cred.uid != getuid()){
        logLine(LOG_ERROR, "SECURITY", "backend socket owned by uid %u, expected %u: refused",
               (unsigned)cred.uid, (unsigned)getuid());
        close(fd);
        return;
    }
    if(fd >= POLLER_MAX_FDS){ close(fd); return; }

    /* connect ở trên cần chế độ chờ, nên giờ mới chuyển sang non-blocking */
    int flags = fcntl(fd, F_GETFL, 0);
    if(flags < 0 || fcntl(fd, F_SETFL, flags | O_NONBLOCK) < 0){
        logErrno("fcntl");
        close(fd);
        return;
    }

    struct Conn *c = connNew(fd, 0);
    if(c == NULL){ close(fd); return; }
    c->outMax = OUT_HIGH_IPC;
    streamInitMax(&c->in, STREAM_IPC_CAP);
    strcpy(c->ip, "backend");
    if(pollerAdd(gw.poller, fd, POLLER_READ) < 0){ connFree(c); return; }

    gw.ipc = c;
    failLogged = 0;
    logLine(LOG_OK, "BACKEND", "connected to backend %s (peer pid=%d uid=%u)",
           gw.backendPath, (int)cred.pid, (unsigned)cred.uid);

    /* Backend vừa khởi động không biết ai đang online: gửi lại danh sách */
    int n = 0;
    for(int fd2 = 0; fd2 <= gw.maxFdInUse; fd2++){
        struct Conn *cl = gw.connByFd[fd2];
        if(cl != NULL && cl->closing == CONN_OPEN){ backendNotifyOpen(cl); n++; }
    }
    if(n > 0) logLine(LOG_INFO, "BACKEND", "resent CONN_OPEN for %d clients", n);
}

/** Backend sập hoặc lỗi: mọi yêu cầu đang chờ nhận SERVICE_UNAVAILABLE, kết nối client giữ nguyên. */
static void backendDown(void){
    logLine(LOG_ERROR, "BACKEND", "backend connection lost: %s; %d pending requests failed",
           gw.ipc->closeReason ? gw.ipc->closeReason : "unknown", pendingCount());
    pollerDel(gw.poller, gw.ipc->fd);
    connFree(gw.ipc);
    gw.ipc = NULL;

    failAll(ERR_UNAVAILABLE, sizeof(ERR_UNAVAILABLE) - 1);
    nextRetryMs = monoMs();     /* thử nối lại ở lần quét tới */
}

/* ===================== Nhận từ backend ===================== */

/** IPC_SEND: payload = connId (8 byte big-endian) + type (1 byte) + body. Đẩy tới client, corrId 0. */
static void handlePush(const struct Frame *f){
    if(f->payloadLen < 9){
        logLine(LOG_WARN, "BACKEND", "IPC_SEND too short, ignored");
        return;
    }
    const unsigned char *p = (const unsigned char *)f->payload;
    uint64_t connId = frameReadBe64(p);
    struct Conn *c = clientFindById(connId);
    if(c != NULL && c->closing == CONN_OPEN){
        connSendFrame(c, p[8], 0, f->payload + 9, f->payloadLen - 9);
    } else {
        logLine(LOG_WARN, "BACKEND", "push to #%llu dropped: client gone", (unsigned long long)connId);
    }
}

static void handleFrame(const struct Frame *f){
    if(f->type == IPC_SEND){
        handlePush(f);
        return;
    }
    struct Pending *p = pendingFind(f->corrId);
    if(p == NULL){
        /* Đã TIMEOUT rồi, hoặc ipcId lạ: bỏ, không gửi nhầm cho ai */
        logLine(LOG_WARN, "BACKEND", "late or unknown reply ipcId=%u (%s) dropped", f->corrId, frameTypeName(f->type));
        return;
    }
    finish(p, f->type, f->payload, f->payloadLen);
}

static void readFrames(void){
    struct Conn *ipc = gw.ipc;
    for(;;){
        size_t space;
        char *dst = streamWritePtr(&ipc->in, &space);
        if(dst == NULL){ connMarkClose(ipc, CONN_CLOSE_NOW, "ipc read buffer full"); return; }

        ssize_t n = recv(ipc->fd, dst, space, 0);
        if(n == 0){ connMarkClose(ipc, CONN_CLOSE_NOW, "backend closed the socket"); return; }
        if(n < 0){
            if(errno == EINTR) continue;
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;
            connMarkClose(ipc, CONN_CLOSE_NOW, strerror(errno));
            return;
        }
        ipc->in.len += (size_t)n;

        size_t off = 0;
        for(;;){
            struct Frame f;
            size_t used;
            int r = frameParseLimit(ipc->in.data + off, ipc->in.len - off, IPC_MAX_PAYLOAD, &f, &used);
            if(r == FRAME_NEED_MORE) break;
            if(r < 0){ connMarkClose(ipc, CONN_CLOSE_NOW, "bad frame from backend"); return; }
            handleFrame(&f);
            off += used;
        }
        streamConsume(&ipc->in, off);
    }
}

void backendOnEvent(int events){
    struct Conn *ipc = gw.ipc;
    if(ipc->closing != CONN_OPEN) return;
    if((events & POLLER_WRITE) && connFlush(ipc) < 0) connMarkClose(ipc, CONN_CLOSE_NOW, "send to backend failed");
    if(ipc->closing == CONN_OPEN && (events & (POLLER_READ | POLLER_ERROR))) readFrames();
}

/* ===================== Gửi sang backend ===================== */

void backendForward(struct Conn *c, const struct Frame *f){
    if(gw.ipc == NULL || gw.ipc->closing != CONN_OPEN){
        clientReplyError(c, f->corrId, "SERVICE_UNAVAILABLE");
        return;
    }
    struct Pending *p = pendingAlloc();
    if(p == NULL){
        clientReplyError(c, f->corrId, "BUSY");
        return;
    }
    p->fd = c->fd;
    p->connId = c->id;
    p->clientCorrId = f->corrId;
    p->deadlineMs = monoMs() + (f->type == MSG_ACCOUNT_IMPORT ? IMPORT_TIMEOUT_MS : BACKEND_TIMEOUT_MS);
    c->inflight++;

    /* Bọc payload mà không copy ra bộ đệm tạm: gửi 3 mảnh  head + body + "}" */
    char head[64];
    int headLen = snprintf(head, sizeof(head), "{\"connId\":%llu,\"body\":", (unsigned long long)c->id);
    const char *body = f->payloadLen > 0 ? f->payload : "null";
    size_t bodyLen   = f->payloadLen > 0 ? f->payloadLen : 4;

    if(connSendFrame3(gw.ipc, f->type, p->ipcId, head, (size_t)headLen, body, bodyLen, "}", 1) < 0){
        finish(p, MSG_ERROR, ERR_UNAVAILABLE, sizeof(ERR_UNAVAILABLE) - 1);
    }
}

/* ===================== Theo nhịp vòng lặp ===================== */

void backendSweep(long long now){
    int expired = 0;
    for(int s = 0; s < PENDING_MAX; s++){
        struct Pending *p = pendingAt(s);
        if(p != NULL && now > p->deadlineMs){
            finish(p, MSG_ERROR, ERR_TIMEOUT, sizeof(ERR_TIMEOUT) - 1);
            expired++;
        }
    }
    if(expired > 0) logLine(LOG_WARN, "BACKEND", "%d requests timed out", expired);

    if(gw.ipc == NULL && now >= nextRetryMs){
        backendConnect();
        nextRetryMs = now + IPC_RETRY_MS;
    }
}

void backendEndOfLoop(void){
    if(gw.ipc == NULL) return;
    if(gw.ipc->closing != CONN_OPEN) backendDown();
    else connWatch(gw.ipc, gw.poller);
}

void backendWatch(void){
    if(gw.ipc != NULL && gw.ipc->closing == CONN_OPEN) connWatch(gw.ipc, gw.poller);
}

void backendShutdown(void){
    if(gw.ipc == NULL) return;
    connFlush(gw.ipc);
    pollerDel(gw.poller, gw.ipc->fd);
    connFree(gw.ipc);
    gw.ipc = NULL;
}

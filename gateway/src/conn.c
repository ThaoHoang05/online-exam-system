#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/socket.h>
#include "conn.h"

struct Conn *connNew(int fd, uint64_t id){
    int flags = fcntl(fd, F_GETFL, 0);
    if(flags < 0 || fcntl(fd, F_SETFL, flags | O_NONBLOCK) < 0){
        perror("fcntl");
        return NULL;
    }

    struct Conn *conn = calloc(1, sizeof(struct Conn));
    if(conn == NULL){
        perror("calloc");
        return NULL;
    }

    conn->id = id;
    conn->fd = fd;
    conn->outMax = OUT_HIGH;
    conn->closing = CONN_OPEN;
    streamInit(&conn->in);
    return conn;
}

/** Đánh dấu đóng. Chỉ nâng mức (OPEN -> AFTER_FLUSH -> NOW) và giữ lý do đầu tiên. */
void connMarkClose(struct Conn *conn, int mode, const char *reason){
    if(mode <= conn->closing) return;
    if(conn->closing == CONN_OPEN) conn->closeReason = reason;
    conn->closing = mode;
}

/** Đóng fd đúng một lần và giải phóng mọi bộ nhớ của kết nối. */
void connFree(struct Conn *conn){
    if(conn == NULL) return;
    close(conn->fd);
    streamFree(&conn->in);
    free(conn->out);
    free(conn);
}

/* Nối n mảnh vào cuối hàng đợi ghi trong MỘT lần (không xen dữ liệu khác vào giữa), rồi thử gửi ngay. */
static int enqueue(struct Conn *conn, int n, const void *parts[], const size_t lens[]){
    if(conn->closing == CONN_CLOSE_NOW) return -1;

    size_t total = 0;
    for(int k = 0; k < n; k++) total += lens[k];

    if(conn->outLen + total > conn->outMax){
        connMarkClose(conn, CONN_CLOSE_NOW, "write queue full (peer reads too slowly)");
        return -1;
    }

    char *bigger = realloc(conn->out, conn->outLen + total);
    if(bigger == NULL){
        perror("realloc");
        connMarkClose(conn, CONN_CLOSE_NOW, "out of memory");
        return -1;
    }
    conn->out = bigger;
    for(int k = 0; k < n; k++){
        if(lens[k] > 0) memcpy(conn->out + conn->outLen, parts[k], lens[k]);
        conn->outLen += lens[k];
    }

    if(connFlush(conn) < 0){
        connMarkClose(conn, CONN_CLOSE_NOW, "send error");
        return -1;
    }
    return 0;
}

int connSend(struct Conn *conn, const void *data, size_t len){
    const void *parts[1] = { data };
    size_t lens[1] = { len };
    return enqueue(conn, 1, parts, lens);
}

int connSendFrame3(struct Conn *conn, uint8_t type, uint32_t corrId,
                   const char *a, size_t aLen, const char *b, size_t bLen, const char *c, size_t cLen){
    unsigned char hdr[FRAME_HEADER_SIZE];
    frameWriteHeader(hdr, type, corrId, aLen + bLen + cLen);
    const void *parts[4] = { hdr, a, b, c };
    size_t lens[4] = { sizeof(hdr), aLen, bLen, cLen };
    return enqueue(conn, 4, parts, lens);
}

int connSendFrame(struct Conn *conn, uint8_t type, uint32_t corrId, const char *payload, size_t payloadLen){
    return connSendFrame3(conn, type, corrId, payload, payloadLen, NULL, 0, NULL, 0);
}

/**
 * Gửi càng nhiều càng tốt phần đang chờ trong hàng đợi ghi.
 * @return 1 nếu đã gửi hết; 0 nếu còn dư (kernel đầy, chờ POLLER_WRITE); -1 nếu lỗi.
 */
int connFlush(struct Conn *conn){
    while(conn->outLen > 0){
        ssize_t n = send(conn->fd, conn->out, conn->outLen, MSG_NOSIGNAL);
        if(n > 0){
            memmove(conn->out, conn->out + n, conn->outLen - n);
            conn->outLen -= n;
            continue;
        }
        if(n < 0 && errno == EINTR) continue;
        if(n < 0 && (errno == EAGAIN || errno == EWOULDBLOCK)) return 0;
        perror("send");
        return -1;
    }
    /* Hàng đợi rỗng: trả bộ nhớ, tránh giữ 1 MB cho mỗi kết nối sau một phản hồi lớn */
    free(conn->out);
    conn->out = NULL;
    return 1;
}

void connWatch(struct Conn *conn, struct Poller *poller){
    int ev = 0;
    if(conn->closing == CONN_OPEN && !conn->paused && !conn->byePending) ev |= POLLER_READ;
    if(conn->outLen > 0) ev |= POLLER_WRITE;
    /* Bit 0x100 để giá trị khởi tạo 0 của interest khác mọi tập hợp lệ: lần đầu luôn đăng ký */
    int key = ev | 0x100;
    if(key != conn->interest){
        pollerMod(poller, conn->fd, ev);
        conn->interest = key;
    }
}

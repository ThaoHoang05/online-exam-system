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

/* Nối hai mảnh (header + payload) vào cuối hàng đợi ghi trong MỘT lần, rồi thử gửi ngay. */
static int enqueue(struct Conn *conn, const void *a, size_t aLen, const void *b, size_t bLen){
    size_t total = aLen + bLen;
    if(conn->outLen + total > OUT_HIGH){
        connMarkClose(conn, CONN_CLOSE_NOW, "write queue over 1 MB (client reads too slowly)");
        return -1;
    }

    char *bigger = realloc(conn->out, conn->outLen + total);
    if(bigger == NULL){
        perror("realloc");
        connMarkClose(conn, CONN_CLOSE_NOW, "out of memory");
        return -1;
    }
    conn->out = bigger;
    memcpy(conn->out + conn->outLen, a, aLen);
    if(bLen > 0) memcpy(conn->out + conn->outLen + aLen, b, bLen);
    conn->outLen += total;

    if(connFlush(conn) < 0){
        connMarkClose(conn, CONN_CLOSE_NOW, "send error");
        return -1;
    }
    return 0;
}

int connSend(struct Conn *conn, const void *data, size_t len){
    return enqueue(conn, data, len, NULL, 0);
}

int connSendFrame(struct Conn *conn, uint8_t type, uint32_t corrId, const char *payload, size_t payloadLen){
    unsigned char hdr[FRAME_HEADER_SIZE];
    frameWriteHeader(hdr, type, corrId, payloadLen);
    return enqueue(conn, hdr, sizeof(hdr), payload, payloadLen);
}

/**
 * Gửi càng nhiều càng tốt phần đang chờ trong hàng đợi ghi.
 * @return 1 nếu đã gửi hết; 0 nếu còn dư (kernel đầy, chờ POLLOUT); -1 nếu lỗi.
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

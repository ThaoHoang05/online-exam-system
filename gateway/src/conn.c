#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <fcntl.h>
#include <sys/socket.h>
#include "conn.h"

/**
 * Tạo kết nối mới cho fd vừa accept: chuyển socket sang non-blocking,
 * khởi tạo bộ đệm đọc và hàng đợi ghi rỗng.
 */
struct Conn *connNew(int fd){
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

    conn->fd = fd;
    conn->closing = CONN_OPEN;
    streamInit(&conn->in);
    return conn;
}

/** Đóng fd đúng một lần và giải phóng mọi bộ nhớ của kết nối. */
void connFree(struct Conn *conn){
    if(conn == NULL) return;
    close(conn->fd);
    free(conn->out);
    free(conn);
}

/**
 * Gửi dữ liệu qua hàng đợi ghi. Không bao giờ gọi send() thẳng ở chỗ khác,
 * để dữ liệu luôn đi đúng thứ tự.
 * @return 0 nếu đã nhận vào hàng đợi; -1 nếu lỗi (kết nối bị đánh dấu đóng).
 */
int connSend(struct Conn *conn, const void *data, size_t len){
    if(conn->outLen + len > OUT_HIGH){
        fprintf(stderr, "fd %d: hang doi ghi vuot %d byte, dong ket noi\n", conn->fd, OUT_HIGH);
        conn->closing = CONN_CLOSE_NOW;
        return -1;
    }

    char *bigger = realloc(conn->out, conn->outLen + len);
    if(bigger == NULL){
        perror("realloc");
        conn->closing = CONN_CLOSE_NOW;
        return -1;
    }
    conn->out = bigger;
    memcpy(conn->out + conn->outLen, data, len);
    conn->outLen += len;

    if(connFlush(conn) < 0){
        conn->closing = CONN_CLOSE_NOW;
        return -1;
    }
    return 0;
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
    return 1;
}
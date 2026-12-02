#ifndef CONN_H
#define CONN_H

#include <stddef.h>
#include "stream.h"

/* Hàng đợi ghi tối đa của một kết nối. Vượt quá = client đọc quá chậm -> đóng. */
#define OUT_HIGH 65536

/* Trạng thái đóng của kết nối */
#define CONN_OPEN              0
#define CONN_CLOSE_AFTER_FLUSH 1   /* gửi nốt hàng đợi ghi rồi mới đóng (vd: sau "Bye!") */
#define CONN_CLOSE_NOW         2   /* đóng ngay ở cuối vòng lặp */

struct Conn {
    int fd;
    struct StreamBuffer in;  /* bộ đệm đọc */
    char *out;               /* hàng đợi ghi: phần chưa gửi được */
    size_t outLen;
    int closing;
};

struct Conn *connNew(int fd);
void connFree(struct Conn *conn);
int  connSend(struct Conn *conn, const void *data, size_t len);
int  connFlush(struct Conn *conn);

#endif
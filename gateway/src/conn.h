#ifndef CONN_H
#define CONN_H

#include <stddef.h>
#include <stdint.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include "stream.h"

/* Hàng đợi ghi tối đa: vừa một frame lớn nhất. Vượt quá = client đọc quá chậm -> đóng. */
#define OUT_HIGH (FRAME_HEADER_SIZE + FRAME_MAX_PAYLOAD)

/* Trạng thái đóng của kết nối (số lớn hơn = nặng hơn) */
#define CONN_OPEN              0
#define CONN_CLOSE_AFTER_FLUSH 1   /* gửi nốt hàng đợi ghi rồi mới đóng (vd: sau BYE_OK) */
#define CONN_CLOSE_NOW         2   /* đóng ngay ở cuối vòng lặp */

struct Conn {
    uint64_t id;             /* connectionId tự tăng: danh tính lâu dài, KHÔNG dùng fd */
    int fd;
    char ip[INET_ADDRSTRLEN];
    in_addr_t ip4;           /* để đếm số kết nối theo IP */

    struct StreamBuffer in;  /* bộ đệm đọc */
    char *out;               /* hàng đợi ghi: phần chưa gửi được */
    size_t outLen;
    int watchWrite;          /* đang đăng ký POLLER_WRITE với poller hay không */

    long long lastActiveMs;  /* lần cuối nhận được byte (đồng hồ CLOCK_MONOTONIC) */
    long long frameStartMs;  /* lúc bắt đầu nhận frame đang dở; 0 = không có frame dở */

    int closing;
    const char *closeReason; /* lý do đóng, để ghi log */
};

struct Conn *connNew(int fd, uint64_t id);
void connFree(struct Conn *conn);
void connMarkClose(struct Conn *conn, int mode, const char *reason);
int  connSend(struct Conn *conn, const void *data, size_t len);
int  connSendFrame(struct Conn *conn, uint8_t type, uint32_t corrId, const char *payload, size_t payloadLen);
int  connFlush(struct Conn *conn);

#endif

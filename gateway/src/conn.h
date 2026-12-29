#ifndef CONN_H
#define CONN_H

#include <stddef.h>
#include <stdint.h>
#include <netinet/in.h>
#include <arpa/inet.h>
#include "stream.h"
#include "poller.h"

/* Hàng đợi ghi tối đa: vừa một frame lớn nhất. Vượt quá = client đọc quá chậm -> đóng. */
#define OUT_HIGH     (FRAME_HEADER_SIZE + FRAME_MAX_PAYLOAD)
/* Đường IPC gom phản hồi của mọi client nên cho phép lớn hơn */
#define OUT_HIGH_IPC (64 * 1024 * 1024)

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
    size_t outMax;           /* giới hạn hàng đợi ghi (OUT_HIGH hoặc OUT_HIGH_IPC) */
    int interest;            /* tập sự kiện đã đăng ký với poller, để connWatch không gọi pollerMod thừa */

    long long lastActiveMs;  /* lần cuối nhận được byte (đồng hồ CLOCK_MONOTONIC) */
    long long frameStartMs;  /* lúc bắt đầu nhận frame đang dở; 0 = không có frame dở */

    int inflight;            /* số yêu cầu đã chuyển sang backend mà chưa có trả lời */
    int paused;              /* 1 = tạm ngừng đọc vì inflight đã đầy (backpressure) */
    int byePending;          /* đã nhận BYE, chờ các yêu cầu đang chờ backend trả lời xong mới đóng */
    uint32_t byeCorrId;

    int closing;
    const char *closeReason; /* lý do đóng, để ghi log */
};

/* fd phải ở chế độ non-blocking sẵn: vòng lặp chỉ có một luồng, một lần recv/send chờ là treo mọi client */
struct Conn *connNew(int fd, uint64_t id);
void connFree(struct Conn *conn);
void connMarkClose(struct Conn *conn, int mode, const char *reason);
int  connSendFrame(struct Conn *conn, uint8_t type, uint32_t corrId, const char *payload, size_t payloadLen);
/* Frame có payload ghép từ 3 mảnh (đầu + thân + đuôi) mà không phải copy ra bộ đệm tạm */
int  connSendFrame3(struct Conn *conn, uint8_t type, uint32_t corrId,
                    const char *a, size_t aLen, const char *b, size_t bLen, const char *c, size_t cLen);
int  connFlush(struct Conn *conn);

/*
 * Đăng ký với poller đúng thứ kết nối đang cần:
 *   đọc  khi còn mở, không tạm dừng (backpressure) và chưa nhận BYE;
 *   ghi  khi hàng đợi ghi còn dữ liệu.
 * Chỉ gọi pollerMod khi tập sự kiện thay đổi.
 */
void connWatch(struct Conn *conn, struct Poller *poller);

#endif

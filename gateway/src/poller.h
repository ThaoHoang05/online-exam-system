#ifndef POLLER_H
#define POLLER_H

/*
 * Bọc poll(): giữ mảng pollfd dày đặc để thêm / gỡ fd trong O(1). Cài đặt ở poller.c.
 */

#define POLLER_READ  1   /* có dữ liệu để đọc / có kết nối chờ accept */
#define POLLER_WRITE 2   /* bộ đệm gửi có chỗ trống                    */
#define POLLER_ERROR 4   /* lỗi hoặc bên kia đóng (POLLERR / POLLHUP / POLLNVAL) */

/* Bảng tra theo fd có cỡ cố định; 1024 là dư cho 300 client */
#define POLLER_MAX_FDS 1024

struct PollerEvent {
    int fd;
    int events;          /* tổ hợp POLLER_READ | POLLER_WRITE | POLLER_ERROR */
};

struct Poller;

struct Poller *pollerNew(void);
void pollerFree(struct Poller *p);

/* Thêm / đổi / gỡ fd. Trả -1 nếu fd >= POLLER_MAX_FDS hoặc lỗi. */
int pollerAdd(struct Poller *p, int fd, int events);
int pollerMod(struct Poller *p, int fd, int events);
int pollerDel(struct Poller *p, int fd);

/*
 * Chờ tối đa timeoutMs (-1 = chờ mãi). Ghi tối đa maxOut sự kiện vào out.
 * Trả số sự kiện, 0 nếu hết giờ, -1 nếu lỗi (errno giữ nguyên, EINTR = bị tín hiệu ngắt).
 */
int pollerWait(struct Poller *p, int timeoutMs, struct PollerEvent *out, int maxOut);

#endif

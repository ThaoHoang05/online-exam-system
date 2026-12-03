#ifndef POLLER_H
#define POLLER_H

/*
 * Giao diện chung cho ghép kênh vào/ra. Có hai bản cài đặt, chọn lúc link:
 *   poller_poll.c   -> dùng poll()   (bản chạy chính:   make server)
 *   poller_select.c -> dùng select() (bản để so sánh:  make server_select)
 * Server chỉ gọi các hàm dưới đây nên không biết bên dưới là poll hay select.
 */

#define POLLER_READ  1   /* có dữ liệu để đọc / có kết nối chờ accept */
#define POLLER_WRITE 2   /* bộ đệm gửi có chỗ trống                    */
#define POLLER_ERROR 4   /* lỗi hoặc bên kia đóng (chỉ bản poll báo riêng) */

/* select chỉ nhận fd < FD_SETSIZE (1024); dùng chung giới hạn này cho cả hai bản */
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

/* "poll" hoặc "select", để in log và so sánh */
const char *pollerName(void);

#endif

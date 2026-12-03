#ifndef TCPOPT_H
#define TCPOPT_H

/*
 * Tùy chọn TCP đặt cho mỗi kết nối ngay sau accept.
 * Gửi lại gói mất là việc của TCP; ứng dụng chỉ chỉnh để TCP báo kết nối chết SỚM:
 *   TCP_NODELAY        : tắt Nagle, frame nhỏ (PONG, ACK đáp án) đi ngay
 *   SO_KEEPALIVE + 10/5/3 : im lặng 10 s thì dò, mỗi 5 s, 3 lần không đáp -> chết (~25 s)
 *   TCP_USER_TIMEOUT 30 s : dữ liệu đã gửi mà 30 s chưa được ACK -> báo ETIMEDOUT
 *                           (mặc định Linux mất ~15 phút mới bỏ cuộc)
 */
#define TCP_KEEPIDLE_S      10
#define TCP_KEEPINTVL_S     5
#define TCP_KEEPCNT_N       3
#define TCP_USER_TIMEOUT_MS 30000

/* Đặt các tùy chọn trên. Trả 0 nếu đặt được hết. */
int tcpApplyOptions(int fd);

/* Đọc lại từ kernel để kiểm chứng; ghi chuỗi mô tả vào buf. */
void tcpDescribeOptions(int fd, char *buf, int cap);

#endif

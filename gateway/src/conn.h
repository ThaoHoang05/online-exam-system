#ifndef CONN_H
#define CONN_H

#include <stddef.h>
#include <stdint.h>
#include "stream.h"

/* Hàng đợi ghi tối đa: vừa một frame lớn nhất. Vượt quá = client đọc quá chậm -> đóng. */
#define OUT_HIGH (FRAME_HEADER_SIZE + FRAME_MAX_PAYLOAD)

/* Trạng thái đóng của kết nối */
#define CONN_OPEN              0
#define CONN_CLOSE_AFTER_FLUSH 1   /* gửi nốt hàng đợi ghi rồi mới đóng (vd: sau BYE_OK) */
#define CONN_CLOSE_NOW         2   /* đóng ngay ở cuối vòng lặp */

struct Conn {
    uint64_t id;             /* connectionId tự tăng: danh tính lâu dài, KHÔNG dùng fd */
    int fd;
    struct StreamBuffer in;  /* bộ đệm đọc */
    char *out;               /* hàng đợi ghi: phần chưa gửi được */
    size_t outLen;
    int closing;
};

/**
 * @brief  Tạo đối tượng kết nối cho socket vừa accept và chuyển socket sang non-blocking.
 * @param  fd  Socket đã accept.
 * @param  id  connectionId duy nhất (server tự tăng).
 * @return Conn mới (closing = CONN_OPEN); NULL nếu fcntl/calloc lỗi.
 * @note   Khi trả NULL, hàm KHÔNG đóng fd: người gọi tự close.
 */
struct Conn *connNew(int fd, uint64_t id);

/**
 * @brief  Đóng fd đúng một lần và giải phóng mọi bộ nhớ của kết nối.
 * @param  conn  Kết nối cần hủy; NULL thì bỏ qua.
 */
void connFree(struct Conn *conn);

/**
 * @brief  Nối dữ liệu thô vào hàng đợi ghi rồi thử gửi ngay.
 * @param  conn  Kết nối.
 * @param  data  Dữ liệu cần gửi (được copy, người gọi giữ quyền sở hữu).
 * @param  len   Số byte.
 * @return 0 nếu đã gửi hoặc đã xếp hàng; -1 nếu lỗi (conn->closing được đặt CONN_CLOSE_NOW).
 */
int  connSend(struct Conn *conn, const void *data, size_t len);

/**
 * @brief  Dựng header rồi xếp cả frame (header + payload) vào hàng đợi ghi, thử gửi ngay.
 * @param  conn        Kết nối.
 * @param  type        Loại thông điệp.
 * @param  corrId      corrId của yêu cầu đang trả lời.
 * @param  payload     Nội dung (thường là JSON); có thể trỏ vào bộ đệm đọc vì được copy ngay.
 * @param  payloadLen  Độ dài payload.
 * @return 0 nếu thành công; -1 nếu vượt OUT_HIGH, hết bộ nhớ hoặc lỗi send
 *         (khi đó conn->closing = CONN_CLOSE_NOW).
 */
int  connSendFrame(struct Conn *conn, uint8_t type, uint32_t corrId, const char *payload, size_t payloadLen);

/**
 * @brief  Gửi càng nhiều càng tốt phần đang chờ trong hàng đợi ghi.
 * @param  conn  Kết nối (socket non-blocking).
 * @return 1 nếu đã gửi hết (hàng đợi được free);
 *         0 nếu còn dư vì kernel đầy (chờ POLLOUT);
 *        -1 nếu send lỗi.
 */
int  connFlush(struct Conn *conn);

#endif

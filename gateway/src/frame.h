#ifndef FRAME_H
#define FRAME_H

#include <stddef.h>
#include <stdint.h>

/*
 * Khung thông điệp dùng chung cho client và server:
 *
 *   0         4      5          9           41
 *   +---------+------+----------+-----------+----------------------+
 *   | length  | type | corrId   | SHA-256   | payload (JSON)       |
 *   | 4 byte  | 1    | 4 byte   | 32 byte   | length - 37 byte     |
 *   +---------+------+----------+-----------+----------------------+
 *
 * length, corrId: big-endian (thứ tự byte mạng).
 * length = 1 (type) + 4 (corrId) + 32 (SHA-256) + độ dài payload, KHÔNG tính 4 byte của chính nó.
 * SHA-256 tính trên 9 byte đầu (length, type, corrId) nối với payload. Bên nhận tính lại, lệch thì đóng.
 * Không có khóa bí mật: phát hiện gói bị hỏng, KHÔNG chặn được kẻ sửa gói rồi tự tính lại mã băm.
 */
#define FRAME_LEN_FIELD   4
#define FRAME_HASH_OFFSET 9
#define FRAME_HASH_SIZE   32
#define FRAME_HEADER_SIZE (FRAME_HASH_OFFSET + FRAME_HASH_SIZE)       /* 41 */
#define FRAME_MIN_LENGTH  (FRAME_HEADER_SIZE - FRAME_LEN_FIELD)       /* 37 */
#define FRAME_MAX_PAYLOAD (1024 * 1024)                       /* 1 MB */
#define FRAME_MAX_LENGTH  (FRAME_MIN_LENGTH + FRAME_MAX_PAYLOAD)

/* Đường IPC gateway <-> backend chở frame của mọi client cộng phần bọc, nên cho lớn hơn */
#define IPC_MAX_PAYLOAD   (16 * 1024 * 1024)                  /* 16 MB */

/*
 * Dải mã loại thông điệp. Gateway chỉ xét dải, nên thêm loại nghiệp vụ mới không phải sửa gateway.
 * Sửa bảng này thì sửa cùng lúc backend/frame.js.
 *   0x01-0x0F  lõi: gateway tự xử lý HELLO, PING, BYE; ECHO, NOTICE đi qua backend
 *   0x10-0x4F  yêu cầu nghiệp vụ, chuyển sang backend: 0x10 đăng nhập/phiên, 0x20 tài khoản/cấu hình/log,
 *              0x30 câu hỏi/danh mục, 0x40 phòng thi. Thành công trả mã *_OK liền kề, lỗi trả MSG_ERROR.
 *   0x50-0x5F  IPC gateway <-> backend, client gửi thì bị chặn FORBIDDEN_TYPE
 *   0x60-0x7E  yêu cầu nghiệp vụ (tiếp): 0x60 bài thi/đáp án/kết quả, 0x70 luyện tập/thống kê/xuất file
 *   0x7F       MSG_ERROR
 * Tin backend chủ động đẩy xuống dùng MSG_NOTICE với corrId = 0, phân biệt bằng trường "kind".
 */
#define MSG_BIZ_FIRST   0x10
#define MSG_BIZ_LAST    0x4F
#define MSG_IPC_FIRST   0x50
#define MSG_IPC_LAST    0x5F
#define MSG_BIZ2_FIRST  0x60
#define MSG_BIZ2_LAST   0x7E

enum MsgType {
    MSG_HELLO    = 0x01,  /* client -> server: chào, gửi phiên bản giao thức   */
    MSG_HELLO_OK = 0x02,  /* server -> client: serverNow, connId               */
    MSG_PING     = 0x03,  /* client -> server: heartbeat                       */
    MSG_PONG     = 0x04,  /* server -> client: serverNow                       */
    MSG_ECHO     = 0x05,  /* client -> server: thông điệp thử                  */
    MSG_ECHO_OK  = 0x06,  /* server -> client: trả lại đúng payload            */
    MSG_BYE      = 0x07,  /* client -> server: xin đóng kết nối                */
    MSG_BYE_OK   = 0x08,  /* server -> client: gửi xong thì server đóng        */
    MSG_NOTICE   = 0x09,  /* server -> client: thông báo đẩy xuống, corrId = 0 */
    MSG_ACCOUNT_IMPORT = 0x24, /* loại nghiệp vụ duy nhất gateway phải biết, vì chờ lâu hơn */
    MSG_ERROR    = 0x7F,  /* server -> client: {"code": "..."}                 */

    /* Chỉ dùng trên đường IPC gateway <-> backend, client không bao giờ thấy */
    IPC_SEND       = 0x50, /* backend -> gateway: đẩy frame tới một client.
                              payload = connId (8 byte big-endian) + type (1 byte) + body */
    IPC_CONN_OPEN  = 0x51, /* gateway -> backend: {"connId":..,"ip":".."}       */
    IPC_CONN_CLOSE = 0x52  /* gateway -> backend: {"connId":..,"reason":".."}   */
};

struct Frame {
    uint8_t type;
    uint32_t corrId;
    const char *payload;     /* trỏ thẳng vào bộ đệm đọc, KHÔNG copy */
    size_t payloadLen;
};

#define FRAME_OK         1
#define FRAME_NEED_MORE  0
#define FRAME_BAD       -1
#define FRAME_BAD_HASH  -2

/*
 * Cắt một frame từ đầu buf. Hàm thuần: không đọc socket, không cấp phát.
 *   FRAME_OK        -> *out hợp lệ, *consumed = số byte của frame
 *   FRAME_NEED_MORE -> chưa đủ byte, giữ nguyên bộ đệm và chờ lần đọc sau
 *   FRAME_BAD       -> độ dài sai (< 37 hoặc > giới hạn): phải đóng kết nối
 *   FRAME_BAD_HASH  -> SHA-256 không khớp: gói bị thay đổi, phải đóng kết nối
 */
int frameParse(const char *buf, size_t len, struct Frame *out, size_t *consumed);

/* Như frameParse nhưng với giới hạn payload tùy chọn (IPC dùng IPC_MAX_PAYLOAD). */
int frameParseLimit(const char *buf, size_t len, size_t maxPayload, struct Frame *out, size_t *consumed);

/* Đọc số 64 bit big-endian (connId trong IPC_SEND). */
uint64_t frameReadBe64(const unsigned char *p);

/* Ghi FRAME_HEADER_SIZE byte header vào hdr, gồm SHA-256 của header và payload.
   Payload là n mảnh nối nhau. Trả 0, hoặc -1 nếu OpenSSL lỗi (hết bộ nhớ). */
int frameWriteHeader(unsigned char *hdr, uint8_t type, uint32_t corrId,
                     int n, const void *const parts[], const size_t lens[]);

/* Tên loại thông điệp để in log. */
const char *frameTypeName(uint8_t type);

#endif

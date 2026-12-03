#ifndef FRAME_H
#define FRAME_H

#include <stddef.h>
#include <stdint.h>

/*
 * Khung thông điệp dùng chung cho client và server:
 *
 *   0         4      5          9
 *   +---------+------+----------+----------------------+
 *   | length  | type | corrId   | payload (JSON)       |
 *   | 4 byte  | 1    | 4 byte   | length - 5 byte      |
 *   +---------+------+----------+----------------------+
 *
 * length, corrId: big-endian (thứ tự byte mạng).
 * length = 1 (type) + 4 (corrId) + độ dài payload, KHÔNG tính 4 byte của chính nó.
 */
#define FRAME_LEN_FIELD   4
#define FRAME_HEADER_SIZE 9
#define FRAME_MIN_LENGTH  5
#define FRAME_MAX_PAYLOAD (1024 * 1024)                       /* 1 MB */
#define FRAME_MAX_LENGTH  (FRAME_MIN_LENGTH + FRAME_MAX_PAYLOAD)

/* Loại thông điệp của bước này. Các loại nghiệp vụ (ROOM_*, ANSWER_*...) thêm sau. */
enum MsgType {
    MSG_HELLO    = 0x01,  /* client -> server: chào, gửi phiên bản giao thức   */
    MSG_HELLO_OK = 0x02,  /* server -> client: serverNow, connId               */
    MSG_PING     = 0x03,  /* client -> server: heartbeat                       */
    MSG_PONG     = 0x04,  /* server -> client: serverNow                       */
    MSG_ECHO     = 0x05,  /* client -> server: thông điệp thử                  */
    MSG_ECHO_OK  = 0x06,  /* server -> client: trả lại đúng payload            */
    MSG_BYE      = 0x07,  /* client -> server: xin đóng kết nối                */
    MSG_BYE_OK   = 0x08,  /* server -> client: gửi xong thì server đóng        */
    MSG_ERROR    = 0x7F   /* server -> client: {"code": "..."}                 */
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

/*
 * Cắt một frame từ đầu buf. Hàm thuần: không đọc socket, không cấp phát.
 *   FRAME_OK        -> *out hợp lệ, *consumed = số byte của frame
 *   FRAME_NEED_MORE -> chưa đủ byte, giữ nguyên bộ đệm và chờ lần đọc sau
 *   FRAME_BAD       -> độ dài sai (< 5 hoặc > giới hạn): phải đóng kết nối
 */
int frameParse(const char *buf, size_t len, struct Frame *out, size_t *consumed);

/* Ghi 9 byte header vào hdr. */
void frameWriteHeader(unsigned char *hdr, uint8_t type, uint32_t corrId, size_t payloadLen);

/* Tên loại thông điệp để in log. */
const char *frameTypeName(uint8_t type);

#endif

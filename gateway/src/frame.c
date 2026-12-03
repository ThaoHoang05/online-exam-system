#include "frame.h"

/* Các hàm public: xem tài liệu trong frame.h */

/**
 * @brief  Đọc số nguyên 32 bit big-endian tại p.
 * @param  p  Trỏ tới 4 byte liên tiếp.
 * @return Giá trị theo thứ tự byte của máy.
 * @note   Ghép từng byte thay vì ép kiểu (uint32_t *): không phụ thuộc căn lề bộ nhớ và endianness của CPU.
 */
static uint32_t readBe32(const unsigned char *p){
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | (uint32_t)p[3];
}

/**
 * @brief  Ghi v vào 4 byte tại p theo big-endian (thứ tự byte mạng).
 * @param  p  [out] Vùng nhớ ít nhất 4 byte.
 * @param  v  Giá trị cần ghi.
 */
static void writeBe32(unsigned char *p, uint32_t v){
    p[0] = (unsigned char)(v >> 24);
    p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8);
    p[3] = (unsigned char)v;
}

int frameParse(const char *buf, size_t len, struct Frame *out, size_t *consumed){
    const unsigned char *p = (const unsigned char *)buf;

    if(len < FRAME_LEN_FIELD) return FRAME_NEED_MORE;          /* chưa đọc được độ dài */

    uint32_t length = readBe32(p);
    /* Kiểm tra độ dài NGAY khi đọc được 4 byte, trước khi chờ thêm:
       chống độ dài giả kiểu 0x7FFFFFFF làm server chờ (và giữ RAM) mãi */
    if(length < FRAME_MIN_LENGTH || length > FRAME_MAX_LENGTH) return FRAME_BAD;

    if(len - FRAME_LEN_FIELD < length) return FRAME_NEED_MORE; /* thân chưa đủ */

    out->type = p[4];
    out->corrId = readBe32(p + 5);
    out->payload = buf + FRAME_HEADER_SIZE;
    out->payloadLen = length - FRAME_MIN_LENGTH;
    *consumed = FRAME_LEN_FIELD + length;
    return FRAME_OK;
}

void frameWriteHeader(unsigned char *hdr, uint8_t type, uint32_t corrId, size_t payloadLen){
    writeBe32(hdr, (uint32_t)(FRAME_MIN_LENGTH + payloadLen));
    hdr[4] = type;
    writeBe32(hdr + 5, corrId);
}

const char *frameTypeName(uint8_t type){
    switch(type){
        case MSG_HELLO:    return "HELLO";
        case MSG_HELLO_OK: return "HELLO_OK";
        case MSG_PING:     return "PING";
        case MSG_PONG:     return "PONG";
        case MSG_ECHO:     return "ECHO";
        case MSG_ECHO_OK:  return "ECHO_OK";
        case MSG_BYE:      return "BYE";
        case MSG_BYE_OK:   return "BYE_OK";
        case MSG_ERROR:    return "ERROR";
        default:           return "UNKNOWN";
    }
}

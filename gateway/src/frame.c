#include <string.h>
#include <openssl/evp.h>
#include "frame.h"

/* Ghép từng byte thay vì ép kiểu (uint32_t *): không phụ thuộc căn lề bộ nhớ và endianness của CPU */
static uint32_t readBe32(const unsigned char *p){
    return ((uint32_t)p[0] << 24) | ((uint32_t)p[1] << 16) | ((uint32_t)p[2] << 8) | (uint32_t)p[3];
}

static void writeBe32(unsigned char *p, uint32_t v){
    p[0] = (unsigned char)(v >> 24);
    p[1] = (unsigned char)(v >> 16);
    p[2] = (unsigned char)(v >> 8);
    p[3] = (unsigned char)v;
}

uint64_t frameReadBe64(const unsigned char *p){
    return ((uint64_t)readBe32(p) << 32) | readBe32(p + 4);
}

/* SHA-256 của 9 byte đầu header và các mảnh payload. Trả 0, hoặc -1 nếu OpenSSL lỗi. */
static int frameHash(const unsigned char *hdr, int n, const void *const parts[], const size_t lens[],
                     unsigned char out[FRAME_HASH_SIZE]){
    EVP_MD_CTX *ctx = EVP_MD_CTX_new();
    if(ctx == NULL) return -1;
    int ok = EVP_DigestInit_ex(ctx, EVP_sha256(), NULL) && EVP_DigestUpdate(ctx, hdr, FRAME_HASH_OFFSET);
    for(int k = 0; ok && k < n; k++){
        if(lens[k] > 0) ok = EVP_DigestUpdate(ctx, parts[k], lens[k]);
    }
    ok = ok && EVP_DigestFinal_ex(ctx, out, NULL);
    EVP_MD_CTX_free(ctx);
    return ok ? 0 : -1;
}

int frameParse(const char *buf, size_t len, struct Frame *out, size_t *consumed){
    return frameParseLimit(buf, len, FRAME_MAX_PAYLOAD, out, consumed);
}

int frameParseLimit(const char *buf, size_t len, size_t maxPayload, struct Frame *out, size_t *consumed){
    const unsigned char *p = (const unsigned char *)buf;

    if(len < FRAME_LEN_FIELD) return FRAME_NEED_MORE;          /* chưa đọc được độ dài */

    uint32_t length = readBe32(p);
    /* Kiểm tra độ dài NGAY khi đọc được 4 byte, trước khi chờ thêm:
       chống độ dài giả kiểu 0x7FFFFFFF làm server chờ (và giữ RAM) mãi */
    if(length < FRAME_MIN_LENGTH || length - FRAME_MIN_LENGTH > maxPayload) return FRAME_BAD;

    if(len - FRAME_LEN_FIELD < length) return FRAME_NEED_MORE; /* thân chưa đủ */

    const void *payload = buf + FRAME_HEADER_SIZE;
    size_t payloadLen = length - FRAME_MIN_LENGTH;
    unsigned char hash[FRAME_HASH_SIZE];
    if(frameHash(p, 1, &payload, &payloadLen, hash) < 0
       || memcmp(hash, p + FRAME_HASH_OFFSET, FRAME_HASH_SIZE) != 0) return FRAME_BAD_HASH;

    out->type = p[4];
    out->corrId = readBe32(p + 5);
    out->payload = payload;
    out->payloadLen = payloadLen;
    *consumed = FRAME_LEN_FIELD + length;
    return FRAME_OK;
}

int frameWriteHeader(unsigned char *hdr, uint8_t type, uint32_t corrId,
                     int n, const void *const parts[], const size_t lens[]){
    size_t payloadLen = 0;
    for(int k = 0; k < n; k++) payloadLen += lens[k];
    writeBe32(hdr, (uint32_t)(FRAME_MIN_LENGTH + payloadLen));
    hdr[4] = type;
    writeBe32(hdr + 5, corrId);
    return frameHash(hdr, n, parts, lens, hdr + FRAME_HASH_OFFSET);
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
        case MSG_NOTICE:   return "NOTICE";
        case MSG_ERROR:    return "ERROR";
        case IPC_SEND:       return "IPC_SEND";
        case IPC_CONN_OPEN:  return "IPC_CONN_OPEN";
        case IPC_CONN_CLOSE: return "IPC_CONN_CLOSE";
    }
    /* Gateway không biết từng lệnh nghiệp vụ, chỉ biết nhóm (bảng dải mã ở README §4) */
    switch(type >> 4){
        case 0x1: return "AUTH";
        case 0x2: return "ADMIN";
        case 0x3: return "QUESTION";
        case 0x4: return "ROOM";
        case 0x6: return "ATTEMPT";
        case 0x7: return "PRACTICE";
        default:  return "UNKNOWN";
    }
}

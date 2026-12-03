/* Unit test cho frameParse / frameWriteHeader: không cần mạng. Chạy: make test_frame && ./test_frame */
#include <stdio.h>
#include <string.h>
#include "../frame.h"

static int passed = 0, failed = 0;
#define CHECK(cond, name) do { \
    if(cond){ passed++; printf("  OK   %s\n", name); } \
    else    { failed++; printf("  FAIL %s (dong %d)\n", name, __LINE__); } \
} while(0)

/**
 * @brief  Dựng một frame hoàn chỉnh vào buf.
 * @param  buf      [out] Vùng nhớ đủ FRAME_HEADER_SIZE + strlen(payload).
 * @param  type     Loại thông điệp.
 * @param  corrId   Mã tương quan.
 * @param  payload  Chuỗi payload.
 * @return Tổng số byte của frame.
 */
static size_t build(unsigned char *buf, uint8_t type, uint32_t corrId, const char *payload){
    size_t n = strlen(payload);
    frameWriteHeader(buf, type, corrId, n);
    memcpy(buf + FRAME_HEADER_SIZE, payload, n);
    return FRAME_HEADER_SIZE + n;
}

/**
 * @brief  Chạy các ca kiểm thử frameParse / frameWriteHeader.
 * @return 0 nếu mọi ca OK; 1 nếu có ca FAIL.
 */
int main(void){
    unsigned char buf[512];
    struct Frame f;
    size_t used = 0;

    /* 1. Gói bị tách: đưa vào từng byte, mọi độ dài thiếu đều phải NEED_MORE */
    size_t n = build(buf, MSG_ECHO, 42, "{\"a\":1}");
    int allNeedMore = 1;
    for(size_t k = 0; k < n; k++){
        if(frameParse((char *)buf, k, &f, &used) != FRAME_NEED_MORE) allNeedMore = 0;
    }
    CHECK(allNeedMore, "tach goi: thieu byte nao cung NEED_MORE");
    CHECK(frameParse((char *)buf, n, &f, &used) == FRAME_OK && used == n
          && f.type == MSG_ECHO && f.corrId == 42
          && f.payloadLen == 7 && memcmp(f.payload, "{\"a\":1}", 7) == 0,
          "tach goi: du byte thi cat dung type, corrId, payload");

    /* 2. Gói dính: hai frame liền nhau trong một bộ đệm */
    size_t n2 = build(buf + n, MSG_PING, 7, "{}");
    int ok1 = frameParse((char *)buf, n + n2, &f, &used) == FRAME_OK && used == n && f.type == MSG_ECHO;
    size_t off = used;
    int ok2 = frameParse((char *)buf + off, n + n2 - off, &f, &used) == FRAME_OK
              && used == n2 && f.type == MSG_PING && f.corrId == 7;
    CHECK(ok1 && ok2, "dinh goi: cat lan luot hai frame, consumed dung");

    /* 3. Độ dài giả: quá lớn và quá nhỏ đều BAD ngay khi có 4 byte */
    unsigned char huge[4] = {0x7F, 0xFF, 0xFF, 0xFF};
    unsigned char tiny[4] = {0x00, 0x00, 0x00, 0x03};
    CHECK(frameParse((char *)huge, 4, &f, &used) == FRAME_BAD, "do dai 0x7FFFFFFF -> BAD");
    CHECK(frameParse((char *)tiny, 4, &f, &used) == FRAME_BAD, "do dai 3 (< 5) -> BAD");

    /* 4. Payload rỗng là hợp lệ: frame chỉ có 9 byte header */
    n = build(buf, MSG_PING, 0, "");
    CHECK(frameParse((char *)buf, n, &f, &used) == FRAME_OK && used == 9 && f.payloadLen == 0,
          "payload rong: frame 9 byte hop le");

    /* 5. Big-endian: corrId 0xA1B2C3D4 nằm đúng thứ tự byte mạng */
    build(buf, MSG_ECHO, 0xA1B2C3D4u, "x");
    CHECK(buf[5] == 0xA1 && buf[6] == 0xB2 && buf[7] == 0xC3 && buf[8] == 0xD4
          && buf[0] == 0 && buf[3] == 6,
          "header big-endian: length=6, corrId A1 B2 C3 D4");
    CHECK(frameParse((char *)buf, 10, &f, &used) == FRAME_OK && f.corrId == 0xA1B2C3D4u,
          "doc lai corrId 0xA1B2C3D4");

    /* 6. Độ dài đúng bằng giới hạn vẫn hợp lệ, vượt 1 byte thì BAD */
    unsigned char lim[FRAME_HEADER_SIZE], over[FRAME_HEADER_SIZE];
    frameWriteHeader(lim, MSG_ECHO, 0, FRAME_MAX_PAYLOAD);
    frameWriteHeader(over, MSG_ECHO, 0, FRAME_MAX_PAYLOAD + 1);
    CHECK(frameParse((char *)lim, 4, &f, &used) == FRAME_NEED_MORE, "payload dung 1 MB -> cho them byte");
    CHECK(frameParse((char *)over, 4, &f, &used) == FRAME_BAD, "payload 1 MB + 1 -> BAD");

    printf("test_frame: %d OK, %d FAIL\n", passed, failed);
    return failed == 0 ? 0 : 1;
}

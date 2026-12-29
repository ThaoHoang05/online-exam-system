/* Unit test cho frameParse / frameWriteHeader: không cần mạng. Chạy: make test_frame && ./test_frame */
#include <stdio.h>
#include <string.h>
#include "frame.h"

static int passed = 0, failed = 0;
#define CHECK(cond, name) do { \
    if(cond){ passed++; printf("  OK   %s\n", name); } \
    else    { failed++; printf("  FAIL %s (dong %d)\n", name, __LINE__); } \
} while(0)

/* Dựng một frame vào buf, trả về tổng số byte */
static size_t build(unsigned char *buf, uint8_t type, uint32_t corrId, const char *payload){
    size_t n = strlen(payload);
    const void *part = payload;
    frameWriteHeader(buf, type, corrId, 1, &part, &n);
    memcpy(buf + FRAME_HEADER_SIZE, payload, n);
    return FRAME_HEADER_SIZE + n;
}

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
    CHECK(frameParse((char *)tiny, 4, &f, &used) == FRAME_BAD, "do dai 3 (< 37) -> BAD");

    /* 4. Payload rỗng là hợp lệ: frame chỉ có 41 byte header */
    n = build(buf, MSG_PING, 0, "");
    CHECK(frameParse((char *)buf, n, &f, &used) == FRAME_OK && used == 41 && f.payloadLen == 0,
          "payload rong: frame 41 byte hop le");

    /* 5. Big-endian: corrId 0xA1B2C3D4 nằm đúng thứ tự byte mạng */
    build(buf, MSG_ECHO, 0xA1B2C3D4u, "x");
    CHECK(buf[5] == 0xA1 && buf[6] == 0xB2 && buf[7] == 0xC3 && buf[8] == 0xD4
          && buf[0] == 0 && buf[3] == 38,
          "header big-endian: length=38, corrId A1 B2 C3 D4");
    CHECK(frameParse((char *)buf, 42, &f, &used) == FRAME_OK && f.corrId == 0xA1B2C3D4u,
          "doc lai corrId 0xA1B2C3D4");

    /* 6. Độ dài đúng bằng giới hạn vẫn hợp lệ, vượt 1 byte thì BAD */
    static const char big[FRAME_MAX_PAYLOAD + 1];
    const void *part = big;
    size_t limLen = FRAME_MAX_PAYLOAD, overLen = FRAME_MAX_PAYLOAD + 1;
    unsigned char lim[FRAME_HEADER_SIZE], over[FRAME_HEADER_SIZE];
    frameWriteHeader(lim, MSG_ECHO, 0, 1, &part, &limLen);
    frameWriteHeader(over, MSG_ECHO, 0, 1, &part, &overLen);
    CHECK(frameParse((char *)lim, 4, &f, &used) == FRAME_NEED_MORE, "payload dung 1 MB -> cho them byte");
    CHECK(frameParse((char *)over, 4, &f, &used) == FRAME_BAD, "payload 1 MB + 1 -> BAD");

    /* 7. SHA-256: lật một bit ở bất kỳ byte nào sau length đều bị phát hiện */
    n = build(buf, MSG_ECHO, 42, "{\"diem\":5}");
    int allCaught = 1;
    for(size_t k = FRAME_LEN_FIELD; k < n; k++){
        buf[k] ^= 1;
        if(frameParse((char *)buf, n, &f, &used) != FRAME_BAD_HASH) allCaught = 0;
        buf[k] ^= 1;
    }
    CHECK(allCaught, "sua 1 bit o type, corrId, SHA-256 hay payload -> BAD_HASH");

    /* 8. Payload ghép từ nhiều mảnh có cùng mã băm với payload liền; giá trị mẫu dùng chung với frame.test.js */
    const void *parts[3] = { "{\"a\"", ":1", "}" };
    size_t lens[3] = { 4, 2, 1 };
    unsigned char split[FRAME_HEADER_SIZE];
    frameWriteHeader(split, MSG_ECHO, 42, 3, parts, lens);
    build(buf, MSG_ECHO, 42, "{\"a\":1}");
    CHECK(memcmp(split, buf, FRAME_HEADER_SIZE) == 0, "payload 3 manh: cung ma bam voi payload lien");
    CHECK(memcmp(buf + FRAME_HASH_OFFSET, "\xab\x5a\x0e\x1b\xa8\x02\x92\xda", 8) == 0, "8 byte dau SHA-256 dung gia tri mau");

    printf("test_frame: %d OK, %d FAIL\n", passed, failed);
    return failed == 0 ? 0 : 1;
}

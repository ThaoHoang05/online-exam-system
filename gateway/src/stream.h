#ifndef STREAM_H
#define STREAM_H

#include <stddef.h> // size_t

#define STREAM_BUF_SIZE 4096

/* Bộ đệm đọc riêng của mỗi kết nối: giữ các byte đã nhận nhưng chưa đủ một thông điệp. */
struct StreamBuffer {
    char data[STREAM_BUF_SIZE];
    size_t len;
};

void streamInit(struct StreamBuffer *sb);
int streamNextMessage(struct StreamBuffer *sb, char *out, size_t outSize);

#endif
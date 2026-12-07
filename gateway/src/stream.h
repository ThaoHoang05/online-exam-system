#ifndef STREAM_H
#define STREAM_H

#include <stddef.h>
#include "frame.h"

/* Bộ đệm đọc co giãn: bắt đầu 4 KB, nhân đôi khi đầy, tối đa vừa một frame lớn nhất. */
#define STREAM_INIT_CAP 4096
#define STREAM_MAX_CAP  (FRAME_LEN_FIELD + FRAME_MAX_LENGTH)                      /* client */
#define STREAM_IPC_CAP  (FRAME_LEN_FIELD + FRAME_MIN_LENGTH + IPC_MAX_PAYLOAD)    /* IPC    */

struct StreamBuffer {
    char *data;
    size_t len;     /* số byte đang giữ (đã đọc, chưa cắt) */
    size_t cap;     /* dung lượng đã cấp phát */
    size_t maxCap;  /* không nới quá mức này */
};

void streamInit(struct StreamBuffer *sb);                 /* giới hạn STREAM_MAX_CAP */
void streamInitMax(struct StreamBuffer *sb, size_t maxCap);
void streamFree(struct StreamBuffer *sb);

/*
 * Trả con trỏ tới chỗ trống để recv() ghi vào và số byte trống (*space > 0).
 * Tự nới rộng khi đầy. Trả NULL nếu đã ở giới hạn mà vẫn đầy, hoặc hết bộ nhớ.
 */
char *streamWritePtr(struct StreamBuffer *sb, size_t *space);

/* Bỏ n byte đầu (đã cắt xong). Bộ đệm rỗng thì trả RAM nếu đã từng phình to. */
void streamConsume(struct StreamBuffer *sb, size_t n);

#endif

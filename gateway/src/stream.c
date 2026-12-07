#include <stdlib.h>
#include <string.h>
#include "stream.h"

void streamInitMax(struct StreamBuffer *sb, size_t maxCap){
    sb->data = NULL;
    sb->len = 0;
    sb->cap = 0;
    sb->maxCap = maxCap;
}

void streamInit(struct StreamBuffer *sb){
    streamInitMax(sb, STREAM_MAX_CAP);
}

void streamFree(struct StreamBuffer *sb){
    free(sb->data);
    streamInitMax(sb, sb->maxCap);
}

char *streamWritePtr(struct StreamBuffer *sb, size_t *space){
    if(sb->len == sb->cap){
        size_t newCap = sb->cap == 0 ? STREAM_INIT_CAP : sb->cap * 2;
        if(newCap > sb->maxCap) newCap = sb->maxCap;
        if(newCap == sb->cap) return NULL;          /* đã ở giới hạn mà vẫn đầy */

        char *bigger = realloc(sb->data, newCap);
        if(bigger == NULL) return NULL;
        sb->data = bigger;
        sb->cap = newCap;
    }
    *space = sb->cap - sb->len;
    return sb->data + sb->len;
}

void streamConsume(struct StreamBuffer *sb, size_t n){
    if(n == 0) return;
    if(n >= sb->len){
        sb->len = 0;
        /* Một frame 1 MB làm bộ đệm phình to; xong việc thì trả RAM lại,
           để 300 kết nối không giữ 300 MB */
        if(sb->cap > STREAM_INIT_CAP) streamFree(sb);
        return;
    }
    memmove(sb->data, sb->data + n, sb->len - n);
    sb->len -= n;
}

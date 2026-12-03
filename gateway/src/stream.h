#ifndef STREAM_H
#define STREAM_H

#include <stddef.h>
#include "frame.h"

/* Bộ đệm đọc co giãn: bắt đầu 4 KB, nhân đôi khi đầy, tối đa vừa một frame lớn nhất. */
#define STREAM_INIT_CAP 4096
#define STREAM_MAX_CAP  (FRAME_LEN_FIELD + FRAME_MAX_LENGTH)

struct StreamBuffer {
    char *data;
    size_t len;   /* số byte đang giữ (đã đọc, chưa cắt) */
    size_t cap;   /* dung lượng đã cấp phát */
};

/**
 * @brief  Đưa bộ đệm về trạng thái rỗng, chưa cấp phát (data = NULL).
 * @param  sb  Bộ đệm cần khởi tạo.
 * @note   Không free: chỉ gọi cho bộ đệm mới, hoặc sau streamFree.
 */
void streamInit(struct StreamBuffer *sb);

/**
 * @brief  Giải phóng bộ nhớ của bộ đệm và đưa về trạng thái như streamInit.
 * @param  sb  Bộ đệm cần giải phóng. Gọi nhiều lần vẫn an toàn.
 */
void streamFree(struct StreamBuffer *sb);

/**
 * @brief  Lấy chỗ trống ở cuối bộ đệm để recv() ghi vào; tự nhân đôi dung lượng khi đầy.
 * @param  sb     Bộ đệm.
 * @param  space  [out] Số byte trống (> 0) bắt đầu từ con trỏ trả về.
 * @return Con trỏ tới data + len; NULL nếu đã ở STREAM_MAX_CAP mà vẫn đầy, hoặc hết bộ nhớ.
 * @note   Sau khi recv() được n byte, người gọi phải tự cộng sb->len += n.
 *         Con trỏ cũ vào sb->data có thể mất hiệu lực vì realloc.
 */
char *streamWritePtr(struct StreamBuffer *sb, size_t *space);

/**
 * @brief  Bỏ n byte đầu bộ đệm (các frame đã xử lý xong), dời phần còn lại lên đầu.
 * @param  sb  Bộ đệm.
 * @param  n   Số byte cần bỏ; n >= len nghĩa là xóa hết.
 * @note   Khi bộ đệm rỗng và đã từng phình quá STREAM_INIT_CAP thì trả RAM (streamFree).
 *         Mọi con trỏ Frame.payload trỏ vào sb mất hiệu lực sau lời gọi này.
 */
void streamConsume(struct StreamBuffer *sb, size_t n);

#endif

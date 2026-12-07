#ifndef PENDING_H
#define PENDING_H

#include <stdint.h>

/*
 * Bảng các yêu cầu đã chuyển sang backend mà chưa có trả lời (toàn gateway).
 *
 * Mỗi yêu cầu có một ipcId = (thế hệ << PENDING_BITS) | ô:
 *  - tra ngược O(1): ô = ipcId & (PENDING_MAX - 1)
 *  - ô được dùng lại thì thế hệ tăng, nên trả lời đến muộn của yêu cầu cũ
 *    (đã TIMEOUT) không khớp với yêu cầu mới đang ở cùng ô.
 */
#define PENDING_BITS 12
#define PENDING_MAX  (1 << PENDING_BITS)   /* 4096 yêu cầu */

struct Pending {
    uint32_t ipcId;          /* 0 = ô trống */
    int fd;                  /* fd + connId: fd có thể đã được cấp lại cho client khác */
    uint64_t connId;
    uint32_t clientCorrId;   /* corrId gốc của client, trả lời phải mang đúng số này */
    long long sentMs;        /* lúc gửi sang backend (monoMs), để tính TIMEOUT */
};

void pendingInit(void);

/* Lấy một ô trống và cấp ipcId mới. NULL nếu bảng đầy. */
struct Pending *pendingAlloc(void);

/* Tìm yêu cầu theo ipcId. NULL nếu không có (đã xong, đã TIMEOUT, hoặc ipcId lạ). */
struct Pending *pendingFind(uint32_t ipcId);

/* Ô thứ slot (0..PENDING_MAX-1) nếu đang dùng, NULL nếu trống. Dùng để duyệt cả bảng. */
struct Pending *pendingAt(int slot);

/* Trả ô về bảng. */
void pendingRelease(struct Pending *p);

/* Số yêu cầu đang chờ. */
int pendingCount(void);

#endif

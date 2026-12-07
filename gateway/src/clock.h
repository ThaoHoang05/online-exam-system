#ifndef CLOCK_H
#define CLOCK_H

/* Đồng hồ đơn điệu (ms): không nhảy khi chỉnh giờ hệ thống, dùng để đo khoảng thời gian. */
long long monoMs(void);

/* Giờ thực (ms từ 1970): gửi cho client để đồng bộ đồng hồ làm bài. */
long long wallMs(void);

#endif

#ifndef LOG_H
#define LOG_H

/*
 * Mọi dòng log của gateway đi qua đây để có cùng một dạng, giống backend/log.js:
 *   22:57:49  ✓ CLIENT   #1 127.0.0.1:44064 connected (fd 5, live 1)
 * Chỉ tô màu khi stdout là terminal và không đặt NO_COLOR. Ghi ra file thì không màu và có thêm ngày.
 * Không bao giờ đưa payload vào log: có thể chứa mật khẩu, token hoặc đáp án.
 */
enum LogLevel {
    LOG_DIM,      /* · việc lặp lại, ít cần đọc (PING) */
    LOG_INFO,     /* • */
    LOG_OK,       /* ✓ kết nối được */
    LOG_WARN,     /* ! bất thường nhưng gateway vẫn chạy bình thường */
    LOG_ERROR     /* ✗ */
};

void logLine(enum LogLevel level, const char *tag, const char *fmt, ...) __attribute__((format(printf, 3, 4)));

/* Thay cho perror: "what: <lý do theo errno>". */
void logErrno(const char *what);

/* Khung thông tin lúc khởi động: một dòng tiêu đề, các cặp tên - giá trị, rồi logBannerEnd. */
void logBanner(const char *title);
void logBannerRow(const char *name, const char *fmt, ...) __attribute__((format(printf, 2, 3)));
void logBannerEnd(void);

#endif

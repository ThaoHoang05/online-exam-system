#include <errno.h>
#include <stdarg.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <time.h>
#include <unistd.h>
#include "log.h"

#define DIM   "\033[2m"
#define BOLD  "\033[1m"
#define RESET "\033[0m"

static const struct { const char *mark, *color; } STYLE[] = {
    [LOG_DIM]   = { "·", DIM },
    [LOG_INFO]  = { "•", "\033[36m" },
    [LOG_OK]    = { "✓", "\033[32m" },
    [LOG_WARN]  = { "!", "\033[33m" },
    [LOG_ERROR] = { "✗", "\033[31m" },
};

static int isTerminal(void){
    static int cached = -1;
    if(cached < 0) cached = isatty(STDOUT_FILENO);
    return cached;
}

/** Trả mã màu, hoặc chuỗi rỗng khi không được tô màu. */
static const char *paint(const char *code){
    static int on = -1;
    if(on < 0){
        const char *noColor = getenv("NO_COLOR");
        on = isTerminal() && (noColor == NULL || noColor[0] == '\0');
    }
    return on ? code : "";
}

void logLine(enum LogLevel level, const char *tag, const char *fmt, ...){
    char when[32];
    struct tm tm;
    time_t now = time(NULL);
    localtime_r(&now, &tm);
    strftime(when, sizeof(when), isTerminal() ? "%H:%M:%S" : "%Y-%m-%d %H:%M:%S", &tm);

    const char *color = paint(STYLE[level].color);
    printf("%s%s%s  %s%s %-8s%s ", paint(DIM), when, paint(RESET), color, STYLE[level].mark, tag, paint(RESET));
    /* Dòng thường để chữ màu mặc định cho dễ đọc; dòng mờ và dòng cảnh báo tô cả câu */
    if(level != LOG_INFO && level != LOG_OK) printf("%s", color);
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
    printf("%s\n", paint(RESET));
}

void logErrno(const char *what){
    logLine(LOG_ERROR, "SYSTEM", "%s: %s", what, strerror(errno));
}

void logBanner(const char *title){
    printf("\n%s╭─%s %s%s%s\n", paint(DIM), paint(RESET), paint(BOLD), title, paint(RESET));
}

void logBannerRow(const char *name, const char *fmt, ...){
    printf("%s│  %-10s%s", paint(DIM), name, paint(RESET));
    va_list ap;
    va_start(ap, fmt);
    vprintf(fmt, ap);
    va_end(ap);
    printf("\n");
}

void logBannerEnd(void){
    printf("%s╰─%s\n\n", paint(DIM), paint(RESET));
}

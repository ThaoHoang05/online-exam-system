#include <time.h>
#include "clock.h"

static long long readMs(clockid_t id){
    struct timespec ts;
    clock_gettime(id, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

long long monoMs(void){ return readMs(CLOCK_MONOTONIC); }
long long wallMs(void){ return readMs(CLOCK_REALTIME); }

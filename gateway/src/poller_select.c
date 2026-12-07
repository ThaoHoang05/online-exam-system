#include <stdlib.h>
#include <string.h>
#include <sys/select.h>
#include "poller.h"

/*
 * select() ghi đè lên fd_set mỗi lần gọi, nên giữ "danh sách đăng ký" riêng
 * và dựng lại hai fd_set (đọc, ghi) trước mỗi lần chờ.
 * Kernel duyệt 0..maxFd: O(fd lớn nhất), kể cả các fd không theo dõi.
 */
struct Poller {
    int events[POLLER_MAX_FDS];   /* 0 = không theo dõi */
    int maxFd;                    /* fd lớn nhất đang theo dõi, -1 nếu rỗng */
};

struct Poller *pollerNew(void){
    struct Poller *p = calloc(1, sizeof(struct Poller));
    if(p == NULL) return NULL;
    p->maxFd = -1;
    return p;
}

void pollerFree(struct Poller *p){
    free(p);
}

int pollerAdd(struct Poller *p, int fd, int events){
    /* FD_SET với fd >= FD_SETSIZE là ghi tràn bộ nhớ: phải chặn ở đây */
    if(fd < 0 || fd >= POLLER_MAX_FDS || fd >= FD_SETSIZE || p->events[fd] != 0) return -1;
    p->events[fd] = events | 0x100;   /* bit 0x100: đánh dấu "đang theo dõi" kể cả khi events = 0 */
    if(fd > p->maxFd) p->maxFd = fd;
    return 0;
}

int pollerMod(struct Poller *p, int fd, int events){
    if(fd < 0 || fd >= POLLER_MAX_FDS || p->events[fd] == 0) return -1;
    p->events[fd] = events | 0x100;
    return 0;
}

int pollerDel(struct Poller *p, int fd){
    if(fd < 0 || fd >= POLLER_MAX_FDS || p->events[fd] == 0) return -1;
    p->events[fd] = 0;
    while(p->maxFd >= 0 && p->events[p->maxFd] == 0) p->maxFd--;
    return 0;
}

int pollerWait(struct Poller *p, int timeoutMs, struct PollerEvent *out, int maxOut){
    fd_set rset, wset;
    FD_ZERO(&rset);
    FD_ZERO(&wset);
    for(int fd = 0; fd <= p->maxFd; fd++){
        if(p->events[fd] & POLLER_READ)  FD_SET(fd, &rset);
        if(p->events[fd] & POLLER_WRITE) FD_SET(fd, &wset);
    }

    /* Linux sửa timeval sau mỗi lần gọi: luôn dựng lại */
    struct timeval tv, *ptv = NULL;
    if(timeoutMs >= 0){
        tv.tv_sec = timeoutMs / 1000;
        tv.tv_usec = (timeoutMs % 1000) * 1000;
        ptv = &tv;
    }

    int ready = select(p->maxFd + 1, &rset, &wset, NULL, ptv);
    if(ready <= 0) return ready;

    int n = 0;
    for(int fd = 0; fd <= p->maxFd && n < maxOut; fd++){
        int e = 0;
        if(FD_ISSET(fd, &rset)) e |= POLLER_READ;   /* lỗi / đóng cũng hiện ra là "đọc được" */
        if(FD_ISSET(fd, &wset)) e |= POLLER_WRITE;
        if(e == 0) continue;
        out[n].fd = fd;
        out[n].events = e;
        n++;
    }
    return n;
}

const char *pollerName(void){
    return "select";
}

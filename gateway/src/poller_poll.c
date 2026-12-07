#include <stdlib.h>
#include <poll.h>
#include "poller.h"

/*
 * Mảng pollfd dày đặc (không có ô trống) + bảng fd -> vị trí trong mảng.
 * Gỡ fd: đổi chỗ với phần tử cuối rồi bớt độ dài, O(1).
 * Mỗi lần chờ, kernel duyệt n phần tử: O(số fd đang theo dõi).
 */
struct Poller {
    struct pollfd fds[POLLER_MAX_FDS];
    int count;
    int indexOf[POLLER_MAX_FDS];   /* -1 = fd không được theo dõi */
};

static short toPoll(int events){
    short e = 0;
    if(events & POLLER_READ)  e |= POLLIN;
    if(events & POLLER_WRITE) e |= POLLOUT;
    return e;   /* POLLERR, POLLHUP, POLLNVAL kernel luôn báo, không cần đăng ký */
}

struct Poller *pollerNew(void){
    struct Poller *p = calloc(1, sizeof(struct Poller));
    if(p == NULL) return NULL;
    for(int i = 0; i < POLLER_MAX_FDS; i++) p->indexOf[i] = -1;
    return p;
}

void pollerFree(struct Poller *p){
    free(p);
}

int pollerAdd(struct Poller *p, int fd, int events){
    if(fd < 0 || fd >= POLLER_MAX_FDS || p->indexOf[fd] != -1) return -1;
    int k = p->count++;
    p->fds[k].fd = fd;
    p->fds[k].events = toPoll(events);
    p->fds[k].revents = 0;
    p->indexOf[fd] = k;
    return 0;
}

int pollerMod(struct Poller *p, int fd, int events){
    if(fd < 0 || fd >= POLLER_MAX_FDS || p->indexOf[fd] == -1) return -1;
    p->fds[p->indexOf[fd]].events = toPoll(events);
    return 0;
}

int pollerDel(struct Poller *p, int fd){
    if(fd < 0 || fd >= POLLER_MAX_FDS || p->indexOf[fd] == -1) return -1;
    int k = p->indexOf[fd];
    int last = --p->count;
    if(k != last){
        p->fds[k] = p->fds[last];
        p->indexOf[p->fds[k].fd] = k;
    }
    p->indexOf[fd] = -1;
    return 0;
}

int pollerWait(struct Poller *p, int timeoutMs, struct PollerEvent *out, int maxOut){
    int ready = poll(p->fds, (nfds_t)p->count, timeoutMs);
    if(ready <= 0) return ready;

    /* Chép kết quả ra mảng riêng: server có thể Add/Del trong lúc xử lý
       mà không làm hỏng vòng duyệt này */
    int n = 0;
    for(int k = 0; k < p->count && n < maxOut; k++){
        short re = p->fds[k].revents;
        if(re == 0) continue;
        int e = 0;
        if(re & POLLIN)  e |= POLLER_READ;
        if(re & POLLOUT) e |= POLLER_WRITE;
        if(re & (POLLERR | POLLHUP | POLLNVAL)) e |= POLLER_ERROR;
        out[n].fd = p->fds[k].fd;
        out[n].events = e;
        n++;
    }
    return n;
}

const char *pollerName(void){
    return "poll";
}

#include <stdio.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include <netinet/tcp.h>
#include "tcpopt.h"
#include "log.h"

static int setInt(int fd, int level, int name, int value, const char *label){
    if(setsockopt(fd, level, name, &value, sizeof(value)) < 0){
        logErrno(label);
        return -1;
    }
    return 0;
}

int tcpApplyOptions(int fd){
    int err = 0;
    err |= setInt(fd, IPPROTO_TCP, TCP_NODELAY,      1,                   "TCP_NODELAY");
    err |= setInt(fd, SOL_SOCKET,  SO_KEEPALIVE,     1,                   "SO_KEEPALIVE");
    err |= setInt(fd, IPPROTO_TCP, TCP_KEEPIDLE,     TCP_KEEPIDLE_S,      "TCP_KEEPIDLE");
    err |= setInt(fd, IPPROTO_TCP, TCP_KEEPINTVL,    TCP_KEEPINTVL_S,     "TCP_KEEPINTVL");
    err |= setInt(fd, IPPROTO_TCP, TCP_KEEPCNT,      TCP_KEEPCNT_N,       "TCP_KEEPCNT");
    err |= setInt(fd, IPPROTO_TCP, TCP_USER_TIMEOUT, TCP_USER_TIMEOUT_MS, "TCP_USER_TIMEOUT");
    return err ? -1 : 0;
}

static int getInt(int fd, int level, int name){
    int v = -1;
    socklen_t len = sizeof(v);
    if(getsockopt(fd, level, name, &v, &len) < 0) return -1;
    return v;
}

void tcpDescribeOptions(int fd, char *buf, int cap){
    snprintf(buf, (size_t)cap, "nodelay=%d keepalive=%d idle=%d intvl=%d cnt=%d user_timeout=%d",
             getInt(fd, IPPROTO_TCP, TCP_NODELAY) != 0,
             getInt(fd, SOL_SOCKET, SO_KEEPALIVE) != 0,
             getInt(fd, IPPROTO_TCP, TCP_KEEPIDLE),
             getInt(fd, IPPROTO_TCP, TCP_KEEPINTVL),
             getInt(fd, IPPROTO_TCP, TCP_KEEPCNT),
             getInt(fd, IPPROTO_TCP, TCP_USER_TIMEOUT));
}

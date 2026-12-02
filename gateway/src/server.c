#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <unistd.h>
#include <poll.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include "stream.h"
#include "conn.h"

#define MAX_CLIENT 50

/* fds[0] là socket nghe; fds[1..MAX_CLIENT] là client. clientConn[i] đi cùng fds[i]. */
struct pollfd fds[MAX_CLIENT + 1];
struct Conn *clientConn[MAX_CLIENT + 1];

/** Giải phóng kết nối ở ô i và trả ô về trạng thái trống. Chỉ gọi ở cuối vòng lặp. */
static void connClose(int i){
    connFree(clientConn[i]);          /* close(fd) đúng một lần ở đây */
    clientConn[i] = NULL;
    fds[i].fd = -1;
    fds[i].events = 0;
    fds[i].revents = 0;
}

/** Xử lý một thông điệp hoàn chỉnh của client ở ô i. Mọi phản hồi đi qua connSend. */
static void processMessage(int i, const char *msg){
    struct Conn *c = clientConn[i];
    printf("[%d] Client Message: %s\n", i, msg);

    if(strcmp(msg, "Exit") == 0){
        const char *bye = "Bye!\n";
        connSend(c, bye, strlen(bye) + 1);
        if(c->closing == CONN_OPEN) c->closing = CONN_CLOSE_AFTER_FLUSH;
        printf("Client [%d] exited!\n", i);
        return;
    }

    const char *ok = "Server da nhan duoc tin\n";
    connSend(c, ok, strlen(ok) + 1);
}

/**
 * Socket non-blocking: đọc lặp đến EAGAIN. Sau mỗi lần đọc, cắt hết các
 * thông điệp hoàn chỉnh; phần dở giữ lại trong c->in cho lần sau.
 */
static void handleRead(int i){
    struct Conn *c = clientConn[i];
    char msg[STREAM_BUF_SIZE];

    for(;;){
        size_t space = STREAM_BUF_SIZE - c->in.len;
        ssize_t bytes = recv(c->fd, c->in.data + c->in.len, space, 0);

        if(bytes == 0){
            printf("[%d] Client is disconnected\n", i);
            c->closing = CONN_CLOSE_NOW;
            return;
        }
        if(bytes < 0){
            if(errno == EINTR) continue;                          /* bị tín hiệu ngắt: đọc lại */
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;   /* đã đọc hết, chờ poll báo tiếp */
            perror("recv");
            c->closing = CONN_CLOSE_NOW;
            return;
        }

        c->in.len += bytes;
        for(;;){
            int r = streamNextMessage(&c->in, msg, sizeof(msg));
            if(r == 0) break;                   /* chưa đủ một thông điệp */
            if(r == -1){                        /* đầy bộ đệm mà chưa thấy '\0' */
                printf("[%d] Message too long\n", i);
                c->closing = CONN_CLOSE_NOW;
                return;
            }
            processMessage(i, msg);
            if(c->closing != CONN_OPEN) return; /* Exit hoặc lỗi gửi: bỏ phần còn lại */
        }
    }
}

/** Socket nghe non-blocking: accept lặp đến EAGAIN, xếp mỗi client vào một ô trống. */
static void acceptClients(int sockFd){
    for(;;){
        struct sockaddr_in clientAddress;
        socklen_t clientLen = sizeof(clientAddress);
        int connFd = accept(sockFd, (struct sockaddr *)&clientAddress, &clientLen);
        if(connFd < 0){
            if(errno == EINTR || errno == ECONNABORTED) continue;
            if(errno == EAGAIN || errno == EWOULDBLOCK) return;
            perror("accept");
            return;
        }

        int slot = 0;
        for(int i = 1; i <= MAX_CLIENT; i++){
            if(clientConn[i] == NULL){ slot = i; break; }
        }
        if(slot == 0){
            printf("SERVER is full\n");
            close(connFd);
            continue;
        }

        struct Conn *c = connNew(connFd);
        if(c == NULL){
            close(connFd);
            continue;
        }
        clientConn[slot] = c;
        fds[slot].fd = connFd;
        fds[slot].events = POLLIN;
        fds[slot].revents = 0;

        char ip[INET_ADDRSTRLEN];
        inet_ntop(AF_INET, &clientAddress.sin_addr, ip, sizeof(ip));
        printf("New Client in [%d] %s:%d\n", slot, ip, ntohs(clientAddress.sin_port));
    }
}

int main(int argc, char *argv[]){
    int sockFd;
    struct sockaddr_in serverAddress;

    if(argc != 2){
        fprintf(stderr, "ERROR: The number of input arguments is incorrect.\nTrue form: ./server [PORT]\n");
        return -1;
    }
    int port = atoi(argv[1]);
    if(port <= 0 || port > 65535){
        fprintf(stderr, "ERROR: Port number should be in range of (0, 65535]\n");
        return -1;
    }

    /*-- Create server socket --*/
    sockFd = socket(AF_INET, SOCK_STREAM, 0);
    if(sockFd < 0){
        perror("socket");
        return -1;
    }

    /*-- Setting socket option --*/
    int opt = 1;
    setsockopt(sockFd, SOL_SOCKET, SO_REUSEADDR, &opt, sizeof(opt));

    /*-- Binding --*/
    memset(&serverAddress, 0, sizeof(serverAddress));
    serverAddress.sin_family = AF_INET;
    serverAddress.sin_port = htons(port);
    serverAddress.sin_addr.s_addr = htonl(INADDR_ANY);
    if(bind(sockFd, (struct sockaddr *)&serverAddress, sizeof(serverAddress)) < 0){
        perror("bind");
        return -1;
    }

    /*-- Listen --*/
    if(listen(sockFd, 10) < 0){
        perror("listen");
        return -1;
    }

    /* Socket nghe cũng non-blocking để accept lặp đến EAGAIN không bị treo */
    int flags = fcntl(sockFd, F_GETFL, 0);
    fcntl(sockFd, F_SETFL, flags | O_NONBLOCK);

    /*-- Init poll array --*/
    for(int i = 0; i <= MAX_CLIENT; i++){
        fds[i].fd = -1;
        fds[i].events = 0;
        fds[i].revents = 0;
        clientConn[i] = NULL;
    }
    fds[0].fd = sockFd;
    fds[0].events = POLLIN;

    printf("SERVER is listening on %d\n", port);

    while(1){
        /* Chỉ theo dõi POLLOUT khi hàng đợi ghi còn dữ liệu, nếu không poll báo liên tục */
        for(int i = 1; i <= MAX_CLIENT; i++){
            if(clientConn[i] == NULL) continue;
            fds[i].events = POLLIN;
            if(clientConn[i]->outLen > 0) fds[i].events |= POLLOUT;
        }

        int ready = poll(fds, MAX_CLIENT + 1, -1);   /* wait infinite time (-1) */
        if(ready < 0){
            if(errno == EINTR) continue;
            perror("poll");
            break;
        }

        if(fds[0].revents & POLLIN){
            acceptClients(sockFd);
        }

        for(int i = 1; i <= MAX_CLIENT; i++){
            struct Conn *c = clientConn[i];
            short re = fds[i].revents;
            if(c == NULL || re == 0) continue;

            if(re & POLLNVAL){
                c->closing = CONN_CLOSE_NOW;
                continue;
            }
            if(re & POLLOUT){
                if(connFlush(c) < 0) c->closing = CONN_CLOSE_NOW;
            }
            if(c->closing == CONN_OPEN && (re & (POLLIN | POLLERR | POLLHUP))){
                handleRead(i);
            }
        }

        /* Cuối vòng: mới thật sự đóng và giải phóng các kết nối đã đánh dấu */
        for(int i = 1; i <= MAX_CLIENT; i++){
            struct Conn *c = clientConn[i];
            if(c == NULL) continue;
            if(c->closing == CONN_CLOSE_NOW ||
               (c->closing == CONN_CLOSE_AFTER_FLUSH && c->outLen == 0)){
                connClose(i);
            }
        }
    }

    for(int i = 1; i <= MAX_CLIENT; i++){
        if(clientConn[i] != NULL) connClose(i);
    }
    close(sockFd);
    return 0;
}
#include <stdio.h>
#include <stdlib.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include <string.h>
#include <unistd.h>
#include <poll.h>
#include "stream.h"

/*
 * BẢN CŨ (bước 3): server poll, tin nhắn tách bằng ký tự xuống dòng.
 * Không nằm trong Makefile và KHÔNG còn biên dịch được: dùng STREAM_BUF_SIZE và
 * streamNextMessage của stream.h phiên bản cũ. Server hiện tại: server.c.
 */

#define MAX_CLIENT 50
#define MAX 1024

struct pollfd fds[MAX_CLIENT + 1];
struct StreamBuffer streams[MAX_CLIENT+1];

/**
 * @brief  Xử lý một tin nhắn đã tách: in ra và gửi xác nhận; "Exit" thì đóng client.
 * @param  p    pollfd của client.
 * @param  msg  Tin nhắn (chuỗi kết thúc bằng '\0').
 * @return 1 nếu client đã bị đóng; 0 nếu còn mở.
 */
int processMessage(struct pollfd *p, char *msg){
    char serverMsg[64];
    strcpy(serverMsg, "Server da nhan duoc tin\n");
    printf("[%ld] Client Message: %s\n", p-fds, msg);
    if(strcmp(msg,"Exit") == 0){
        strcpy(serverMsg, "Bye!\n");
        send(p->fd, serverMsg, strlen(serverMsg)+1, 0);
        printf("Client [%ld] exited!\n", p-fds);
        close(p->fd);
        p->fd = -1;
        return 1;
    }

    send(p->fd, serverMsg, strlen(serverMsg)+1, 0);
    return 0;
}

/**
 * @brief  Đọc một lần từ client rồi tách và xử lý các tin nhắn đã đủ.
 * @param  p       pollfd của client.
 * @param  stream  Bộ đệm đọc của client.
 */
void handleClient(struct pollfd *p, struct StreamBuffer *stream){
    // Received a msg from client
    size_t space = STREAM_BUF_SIZE - stream->len;
    ssize_t bytes = recv(p->fd,stream->data + stream->len, space, 0);
    if(bytes < 0){
        perror("recv");
        close(p->fd);
        p->fd = -1;
        return;
    }
    if(bytes == 0){
        printf("[%ld] Client is disconnected\n", p - fds);
        close(p->fd);
        p->fd = -1;
        return;
    }

    // printf message
    stream->len += bytes;
    char msg[STREAM_BUF_SIZE];
    while (1) {
        int r = streamNextMessage(stream, msg, sizeof(msg));
        if (r == 0) break;                     // hết tin đủ, chờ lần poll sau
        if (r == -1) {                         // tin quá dài
            printf("[%ld] Message too long\n", p - fds);
            close(p->fd); p->fd = -1;
            return;
        }
        if (processMessage(p, msg) == 1) return;   // client đã bị đóng (Exit)
    }
}

/**
 * @brief  Server poll tối đa MAX_CLIENT client.
 * @param  argc  Phải bằng 2.
 * @param  argv  argv[1] là cổng.
 * @return -1 nếu lỗi khởi tạo; 0 khi thoát vòng lặp.
 */
int main(int argc, char *argv[]){
    int sockFd;
    struct sockaddr_in serverAddress, clientAddress;
    socklen_t serverLen, clientLen;

    /**
     * CHECK CONDITION
     *  check argument
     *  check port
     */

    if(argc != 2){
        fprintf(stderr, "ERROR: The number of input arguments is incorrect.\nTrue form: ./server [PORT]\n");
        return -1;
    }
    int port = atoi(argv[1]);
    if(port <=0 || port > 65535){
        fprintf(stderr, "ERROR: Port number should be in range of (0, 65535]\n");
        return -1;
    }
    /*-- Create server socket --*/
    sockFd = socket(AF_INET,SOCK_STREAM, 0);
    if(sockFd < 0){
        fprintf(stderr, "ERROR: Failed to create socket\n");
        return -1;
    }

    /*-- Setting socket option --*/
    int opt = 1;
    setsockopt(sockFd,SOL_SOCKET,SO_REUSEADDR, &opt, sizeof(opt));

    /*-- Binding --*/
    serverLen = sizeof(serverAddress);
    memset(&serverAddress,0,serverLen);
    serverAddress.sin_family = AF_INET;
    serverAddress.sin_port = htons(port);
    serverAddress.sin_addr.s_addr = htonl(INADDR_ANY);
    if(bind(sockFd,(struct sockaddr *) &serverAddress, serverLen) < 0){
        perror("bind");
        return -1;
    }

    /*-- Listen --*/
    if(listen(sockFd, 10) < 0){
        perror("listen");
        return -1;
    }

    /*--  accept -> handle request from client --*/
    // Initial client poll fd array
    for(int i = 0; i < MAX_CLIENT + 1; i++){
        fds[i].fd = -1;
        fds[i].events = 0;
        fds[i].revents = 0;
    }
    // set fds[0] to sockfd
        fds[0].fd = sockFd;
        fds[0].events = POLLIN;

    // memset client
    clientLen = sizeof(clientAddress);
    memset(&clientAddress, 0, clientLen);

    while(1){
        int ready = poll(fds,MAX_CLIENT+1, -1); // wait infinite time (-1)
        if(ready < 0){
            perror("poll");
            break;
        }
        if(fds[0].revents & POLLIN){
            int connFd = accept(sockFd, (struct sockaddr *)&clientAddress, &clientLen);
            int isFull = 1;
            if(connFd < 0){
                perror("accept");
                continue;
            }
            for(int i= 1; i < MAX_CLIENT +1; i++){
                if(fds[i].fd == -1){
                    fds[i].fd = connFd;
                    fds[i].events = POLLIN;
                    streamInit(&streams[i]);
                    printf("New Client in [%d]\n", i);
                    isFull = 0;
                    break;
                }
            }
            if(isFull){
                printf("SERVER is full\n");
                close(connFd);
            }
        }

        for(int i = 1; i < MAX_CLIENT; i++){
            if(fds[i].fd == -1) continue;
            if(fds[i].revents & (POLLIN | POLLERR | POLLHUP)){
                handleClient(&fds[i], &streams[i]);
            }
        }
    }

    // clear fds
    for(int i = 0; i < MAX_CLIENT + 1; i++)fds[i].fd = -1;
    close(sockFd);

    return 0;
}
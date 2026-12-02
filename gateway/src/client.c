#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <arpa/inet.h>   // htons, inet_pton
#include <sys/socket.h>  // socket()
#include <netinet/in.h>  // sockaddr_in
#include "stream.h"

/**
 * Đầu vào hợp lệ: ./client 127.0.0.1 5500
 */

/** Gửi đủ len byte (send có thể chỉ gửi được một phần). */
static int sendAll(int fd, const char *data, size_t len){
    while(len > 0){
        ssize_t n = send(fd, data, len, MSG_NOSIGNAL);
        if(n < 0){
            if(errno == EINTR) continue;
            return -1;
        }
        data += n;
        len -= (size_t)n;
    }
    return 0;
}

/**
 * Nhận đúng một thông điệp kết thúc bằng '\0'. Phần dư (thông điệp sau bị dính)
 * nằm lại trong sb cho lần gọi sau.
 * @return 1 nếu có thông điệp; 0 nếu server đóng kết nối; -1 nếu lỗi.
 */
static int recvMessage(int fd, struct StreamBuffer *sb, char *out, size_t outSize){
    for(;;){
        int r = streamNextMessage(sb, out, outSize);
        if(r == 1) return 1;
        if(r == -1) return -1;              // quá dài mà chưa thấy '\0'

        ssize_t n = recv(fd, sb->data + sb->len, STREAM_BUF_SIZE - sb->len, 0);
        if(n == 0) return 0;
        if(n < 0){
            if(errno == EINTR) continue;
            return -1;
        }
        sb->len += (size_t)n;
    }
}

int main(int argc, char *argv[]){
    int clientFd;
    int port;
    struct in_addr address;
    struct sockaddr_in serverAddress;
    struct StreamBuffer in;
    char buf[1025];
    char reply[STREAM_BUF_SIZE];

    // Kiểm tra đầu vào có hợp lệ hay không
    if(argc != 3){
        fprintf(stderr, "ERROR: Sai đầu vào. Dạng đúng: ./client [IP] [PORT]\n");
        return -1;
    }

    // Kiểm tra port có hợp lệ
    port = atoi(argv[2]);
    if(port <= 0 || port > 65535){
        fprintf(stderr, "ERROR: Sai port\n");
        return -1;
    }

    // Kiểm tra address
    if(inet_pton(AF_INET, argv[1], &address) != 1){
        fprintf(stderr, "ERROR: Địa chỉ mạng không hợp lệ\n");
        return -1;
    }

    // Tạo socket
    clientFd = socket(AF_INET, SOCK_STREAM, 0);
    if(clientFd < 0){
        perror("socket");
        return -1;
    }

    // Gán địa chỉ server
    memset(&serverAddress, 0, sizeof(serverAddress));
    serverAddress.sin_family = AF_INET;
    serverAddress.sin_port = htons(port);
    serverAddress.sin_addr = address;

    if(connect(clientFd, (struct sockaddr *)&serverAddress, sizeof(serverAddress)) < 0){
        perror("connect");
        close(clientFd);
        return -1;
    }

    streamInit(&in);

    while(1){
        printf("Nhập thông điệp: ");
        fflush(stdout);
        if(fgets(buf, sizeof(buf), stdin) == NULL){
            break;          // Ctrl+D hoặc hết dữ liệu nhập: thoát vòng lặp
        }
        buf[strcspn(buf, "\n")] = '\0';   // xóa ký tự xuống dòng

        // Gửi thông điệp kèm '\0' làm dấu kết thúc
        if(sendAll(clientFd, buf, strlen(buf) + 1) < 0){
            perror("send");
            break;
        }

        // Nhận đúng một thông điệp trả lời, dù nó bị tách hay dính với thông điệp khác
        int r = recvMessage(clientFd, &in, reply, sizeof(reply));
        if(r == 0){
            printf("Server đã đóng kết nối\n");
            break;
        }
        if(r < 0){
            fprintf(stderr, "ERROR: Lỗi nhận dữ liệu hoặc thông điệp quá dài\n");
            break;
        }
        printf("%s", reply);

        // Có thông điệp server đóng thì thoát ra và đóng kết nối.
        if(strcmp(reply, "Bye!\n") == 0){
            break;
        }
    }

    close(clientFd);
    return 0;
}
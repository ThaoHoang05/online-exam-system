#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <time.h>
#include <unistd.h>
#include <poll.h>
#include <arpa/inet.h>
#include <sys/socket.h>
#include <netinet/in.h>
#include "frame.h"
#include "stream.h"

/**
 * Client dòng lệnh để thử giao thức frame.
 *   ./client 127.0.0.1 5500
 * Lệnh: chữ bất kỳ -> ECHO;  /ping -> PING;  /bad -> loại lạ;  Exit -> BYE
 *
 * Dùng poll trên HAI nguồn: bàn phím (stdin) và socket. Nhờ vậy client vừa chờ
 * người dùng gõ, vừa nhận được frame server gửi bất kỳ lúc nào, vừa tự gửi PING
 * mỗi 10 s để server không đóng vì im lặng (server đóng sau 30 s).
 */
#define HEARTBEAT_MS 10000

static long long monoMs(void){
    struct timespec ts;
    clock_gettime(CLOCK_MONOTONIC, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/** Gửi đủ len byte (send có thể chỉ gửi được một phần). */
static int sendAll(int fd, const void *data, size_t len){
    const char *p = data;
    while(len > 0){
        ssize_t n = send(fd, p, len, MSG_NOSIGNAL);
        if(n < 0){
            if(errno == EINTR) continue;
            return -1;
        }
        p += n;
        len -= (size_t)n;
    }
    return 0;
}

static int sendFrame(int fd, uint8_t type, uint32_t corrId, const char *payload){
    unsigned char hdr[FRAME_HEADER_SIZE];
    size_t n = strlen(payload);
    frameWriteHeader(hdr, type, corrId, n);
    if(sendAll(fd, hdr, sizeof(hdr)) < 0) return -1;
    return sendAll(fd, payload, n);
}

/* Đưa chữ người dùng gõ vào chuỗi JSON: escape " \ và ký tự điều khiển. */
static int jsonEscape(const char *in, char *out, size_t cap){
    size_t k = 0;
    for(; *in; in++){
        unsigned char ch = (unsigned char)*in;
        if(k + 7 >= cap) return -1;
        if(ch == '"' || ch == '\\'){ out[k++] = '\\'; out[k++] = (char)ch; }
        else if(ch < 0x20){ k += (size_t)snprintf(out + k, cap - k, "\\u%04x", ch); }
        else out[k++] = (char)ch;
    }
    out[k] = '\0';
    return 0;
}

/**
 * Đọc những gì đang có trên socket rồi in mọi frame hoàn chỉnh.
 * @return 1 bình thường; 0 nếu server đóng hoặc đã nhận BYE_OK; -1 nếu lỗi.
 */
static int readAndPrint(int fd, struct StreamBuffer *sb){
    size_t space;
    char *dst = streamWritePtr(sb, &space);
    if(dst == NULL) return -1;
    ssize_t n = recv(fd, dst, space, 0);
    if(n == 0){ printf("\nServer đã đóng kết nối\n"); return 0; }
    if(n < 0) return (errno == EINTR) ? 1 : -1;
    sb->len += (size_t)n;

    size_t off = 0;
    int result = 1;
    for(;;){
        struct Frame f;
        size_t used;
        int r = frameParse(sb->data + off, sb->len - off, &f, &used);
        if(r == FRAME_NEED_MORE) break;
        if(r == FRAME_BAD){ result = -1; break; }
        printf("\n<- %s #%u %.*s\n", frameTypeName(f.type), f.corrId, (int)f.payloadLen, f.payload);
        off += used;
        if(f.type == MSG_BYE_OK){ result = 0; break; }
    }
    streamConsume(sb, off);
    return result;
}

int main(int argc, char *argv[]){
    struct in_addr address;
    struct sockaddr_in serverAddress;
    struct StreamBuffer in;
    char buf[1025];
    char text[6 * sizeof(buf) + 1];
    char payload[sizeof(text) + 16];
    uint32_t nextCorrId = 1;

    if(argc != 3){
        fprintf(stderr, "ERROR: Sai đầu vào. Dạng đúng: ./client [IP] [PORT]\n");
        return -1;
    }
    int port = atoi(argv[2]);
    if(port <= 0 || port > 65535){
        fprintf(stderr, "ERROR: Sai port\n");
        return -1;
    }
    if(inet_pton(AF_INET, argv[1], &address) != 1){
        fprintf(stderr, "ERROR: Địa chỉ mạng không hợp lệ\n");
        return -1;
    }

    int sock = socket(AF_INET, SOCK_STREAM, 0);
    if(sock < 0){ perror("socket"); return -1; }

    memset(&serverAddress, 0, sizeof(serverAddress));
    serverAddress.sin_family = AF_INET;
    serverAddress.sin_port = htons(port);
    serverAddress.sin_addr = address;
    if(connect(sock, (struct sockaddr *)&serverAddress, sizeof(serverAddress)) < 0){
        perror("connect");
        close(sock);
        return -1;
    }

    streamInit(&in);
    int exitCode = 0;
    int stdinOpen = 1;

    if(sendFrame(sock, MSG_HELLO, nextCorrId++, "{\"version\":1}") < 0){
        perror("send");
        exitCode = -1;
        goto done;
    }
    long long nextPing = monoMs() + HEARTBEAT_MS;

    for(;;){
        struct pollfd pfd[2];
        pfd[0].fd = sock;
        pfd[0].events = POLLIN;
        pfd[1].fd = stdinOpen ? STDIN_FILENO : -1;   /* fd âm: poll bỏ qua */
        pfd[1].events = POLLIN;

        printf("> ");
        fflush(stdout);

        long long wait = nextPing - monoMs();
        int ready = poll(pfd, 2, wait > 0 ? (int)wait : 0);
        if(ready < 0){
            if(errno == EINTR) continue;
            perror("poll");
            exitCode = -1;
            break;
        }

        /* Hết 10 s không gửi gì: gửi PING giữ kết nối */
        if(ready == 0){
            if(sendFrame(sock, MSG_PING, nextCorrId++, "{}") < 0){ perror("send"); exitCode = -1; break; }
            printf("(heartbeat PING)\n");
            nextPing = monoMs() + HEARTBEAT_MS;
            continue;
        }

        if(pfd[0].revents & (POLLIN | POLLERR | POLLHUP)){
            int r = readAndPrint(sock, &in);
            if(r == 0) break;
            if(r < 0){ fprintf(stderr, "ERROR: Lỗi nhận dữ liệu hoặc frame sai\n"); exitCode = -1; break; }
        }

        if(pfd[1].revents & (POLLIN | POLLHUP)){
            if(fgets(buf, sizeof(buf), stdin) == NULL){
                /* Hết dữ liệu nhập (Ctrl+D hoặc hết file): xin đóng lịch sự */
                stdinOpen = 0;
                strcpy(buf, "Exit");
            } else {
                buf[strcspn(buf, "\n")] = '\0';
            }

            uint8_t type;
            if(strcmp(buf, "Exit") == 0){
                type = MSG_BYE;  strcpy(payload, "{}");
            } else if(strcmp(buf, "/ping") == 0){
                type = MSG_PING; strcpy(payload, "{}");
            } else if(strcmp(buf, "/bad") == 0){
                type = 0x55;     strcpy(payload, "{}");
            } else {
                type = MSG_ECHO;
                if(jsonEscape(buf, text, sizeof(text)) < 0){ fprintf(stderr, "Thông điệp quá dài\n"); continue; }
                snprintf(payload, sizeof(payload), "{\"text\":\"%s\"}", text);
            }
            if(sendFrame(sock, type, nextCorrId++, payload) < 0){ perror("send"); exitCode = -1; break; }
            nextPing = monoMs() + HEARTBEAT_MS;   /* vừa gửi thì chưa cần PING */
        }
    }

done:
    streamFree(&in);
    close(sock);
    return exitCode;
}

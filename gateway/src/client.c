#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <unistd.h>
#include <arpa/inet.h>   // htons, inet_pton
#include <sys/socket.h>  // socket()
#include <netinet/in.h>  // sockaddr_in
#include "frame.h"
#include "stream.h"

/**
 * Client dòng lệnh để thử giao thức frame.
 *   ./client 127.0.0.1 5500
 * Lệnh: gõ chữ bất kỳ -> ECHO;  /ping -> PING;  /bad -> loại lạ;  Exit -> BYE
 */

/**
 * @brief  Gửi đủ len byte trên socket blocking (send có thể chỉ gửi được một phần).
 * @param  fd    Socket.
 * @param  data  Dữ liệu cần gửi.
 * @param  len   Số byte.
 * @return 0 nếu gửi hết; -1 nếu send lỗi (errno giữ nguyên).
 */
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

/**
 * @brief  Gửi một frame có payload là chuỗi kết thúc bằng '\0'.
 * @param  fd       Socket.
 * @param  type     Loại thông điệp.
 * @param  corrId   Mã tương quan của yêu cầu.
 * @param  payload  Chuỗi JSON.
 * @return 0 nếu thành công; -1 nếu lỗi.
 */
static int sendFrame(int fd, uint8_t type, uint32_t corrId, const char *payload){
    unsigned char hdr[FRAME_HEADER_SIZE];
    size_t n = strlen(payload);
    frameWriteHeader(hdr, type, corrId, n);
    if(sendAll(fd, hdr, sizeof(hdr)) < 0) return -1;
    return sendAll(fd, payload, n);
}

/**
 * @brief  Nhận đúng một frame (blocking). Phần dư (frame sau bị dính) nằm lại trong sb.
 * @param  fd    Socket.
 * @param  sb    Bộ đệm đọc dùng xuyên suốt phiên.
 * @param  f     [out] Frame nhận được; f->payload trỏ vào sb.
 * @param  used  [out] Số byte của frame.
 * @return 1 nếu có frame; 0 nếu server đóng; -1 nếu recv lỗi, bộ đệm đầy hoặc độ dài sai.
 * @note   Dùng xong f thì gọi streamConsume(sb, *used).
 */
static int recvFrame(int fd, struct StreamBuffer *sb, struct Frame *f, size_t *used){
    for(;;){
        if(sb->len > 0){
            int r = frameParse(sb->data, sb->len, f, used);
            if(r == FRAME_OK) return 1;
            if(r == FRAME_BAD) return -1;
        }
        size_t space;
        char *dst = streamWritePtr(sb, &space);
        if(dst == NULL) return -1;
        ssize_t n = recv(fd, dst, space, 0);
        if(n == 0) return 0;
        if(n < 0){
            if(errno == EINTR) continue;
            return -1;
        }
        sb->len += (size_t)n;
    }
}

/**
 * @brief  Escape chuỗi người dùng gõ để đặt vào giá trị JSON: " \ và ký tự điều khiển (< 0x20).
 * @param  in   Chuỗi đầu vào.
 * @param  out  [out] Chuỗi đã escape, kết thúc bằng '\0'.
 * @param  cap  Kích thước out; cần tối đa 6 * strlen(in) + 1 byte.
 * @return 0 nếu thành công; -1 nếu out không đủ chỗ.
 */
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
 * @brief  Client dòng lệnh: kết nối, gửi HELLO, rồi luân phiên nhận một phản hồi / gửi một lệnh.
 * @param  argc  Phải bằng 3.
 * @param  argv  argv[1] là IPv4 server, argv[2] là cổng.
 * @return 0 khi kết thúc bình thường (BYE_OK, server đóng, Ctrl+D); -1 nếu lỗi.
 */
int main(int argc, char *argv[]){
    int clientFd;
    int port;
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
    port = atoi(argv[2]);
    if(port <= 0 || port > 65535){
        fprintf(stderr, "ERROR: Sai port\n");
        return -1;
    }
    if(inet_pton(AF_INET, argv[1], &address) != 1){
        fprintf(stderr, "ERROR: Địa chỉ mạng không hợp lệ\n");
        return -1;
    }

    clientFd = socket(AF_INET, SOCK_STREAM, 0);
    if(clientFd < 0){
        perror("socket");
        return -1;
    }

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
    int exitCode = 0;

    /* Vừa kết nối thì gửi HELLO */
    if(sendFrame(clientFd, MSG_HELLO, nextCorrId++, "{\"version\":1}") < 0){
        perror("send");
        exitCode = -1;
        goto done;
    }

    for(;;){
        struct Frame f;
        size_t used;
        int r = recvFrame(clientFd, &in, &f, &used);
        if(r == 0){ printf("Server đã đóng kết nối\n"); break; }
        if(r < 0){ fprintf(stderr, "ERROR: Lỗi nhận dữ liệu hoặc frame sai\n"); exitCode = -1; break; }

        printf("<- %s #%u %.*s\n", frameTypeName(f.type), f.corrId, (int)f.payloadLen, f.payload);
        uint8_t gotType = f.type;
        streamConsume(&in, used);
        if(gotType == MSG_BYE_OK) break;

        printf("Nhập thông điệp: ");
        fflush(stdout);
        if(fgets(buf, sizeof(buf), stdin) == NULL) break;   // Ctrl+D
        buf[strcspn(buf, "\n")] = '\0';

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

        if(sendFrame(clientFd, type, nextCorrId++, payload) < 0){
            perror("send");
            exitCode = -1;
            break;
        }
    }

done:
    streamFree(&in);
    close(clientFd);
    return exitCode;
}

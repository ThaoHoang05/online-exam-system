#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <errno.h>
#include <fcntl.h>
#include <time.h>
#include <unistd.h>
#include <poll.h>
#include <sys/socket.h>
#include <arpa/inet.h>
#include "frame.h"
#include "stream.h"
#include "conn.h"

#define MAX_CLIENT 300     /* 5 phòng x 50 thí sinh + giảng viên, admin, dư cho kết nối lại */
#define LISTEN_BACKLOG 512

/* fds[0] là socket nghe; fds[1..MAX_CLIENT] là client. clientConn[i] đi cùng fds[i]. */
struct pollfd fds[MAX_CLIENT + 1];
struct Conn *clientConn[MAX_CLIENT + 1];
static uint64_t nextConnId = 1;

/**
 * @brief  Giờ hiện tại của server, gửi kèm phản hồi để client đồng bộ đồng hồ.
 * @return Số mili giây kể từ 1970-01-01 (CLOCK_REALTIME).
 */
static long long serverNowMs(void){
    struct timespec ts;
    clock_gettime(CLOCK_REALTIME, &ts);
    return (long long)ts.tv_sec * 1000 + ts.tv_nsec / 1000000;
}

/**
 * @brief  Giải phóng kết nối ở ô i và trả ô về trạng thái trống.
 * @param  i  Chỉ số ô (1..MAX_CLIENT), clientConn[i] phải khác NULL.
 * @note   Chỉ gọi ở cuối vòng lặp poll, để không ai còn dùng con trỏ Conn trong vòng hiện tại.
 */
static void connClose(int i){
    printf("[%d] #%llu closed\n", i, (unsigned long long)clientConn[i]->id);
    connFree(clientConn[i]);          /* close(fd) đúng một lần ở đây */
    clientConn[i] = NULL;
    fds[i].fd = -1;
    fds[i].events = 0;
    fds[i].revents = 0;
}

/**
 * @brief  Gửi frame có payload là một chuỗi JSON kết thúc bằng '\0'.
 * @param  c       Kết nối.
 * @param  type    Loại phản hồi.
 * @param  corrId  corrId của yêu cầu.
 * @param  json    Chuỗi JSON đã định dạng sẵn.
 * @note   Bỏ qua mã trả về: nếu lỗi, connSendFrame đã đặt c->closing.
 */
static void reply(struct Conn *c, uint8_t type, uint32_t corrId, const char *json){
    connSendFrame(c, type, corrId, json, strlen(json));
}

/**
 * @brief  Xử lý một frame hoàn chỉnh và xếp phản hồi vào hàng đợi ghi.
 * @param  i  Chỉ số ô của client.
 * @param  f  Frame đã cắt; f->payload chỉ hợp lệ trong hàm này (trỏ vào bộ đệm đọc).
 * @note   HELLO -> HELLO_OK, PING -> PONG, ECHO -> ECHO_OK, BYE -> BYE_OK rồi đánh dấu
 *         CONN_CLOSE_AFTER_FLUSH, loại lạ -> ERROR UNKNOWN_TYPE (không đóng kết nối).
 */
static void handleFrame(int i, const struct Frame *f){
    struct Conn *c = clientConn[i];
    char json[128];
    int shown = f->payloadLen > 80 ? 80 : (int)f->payloadLen;

    printf("[%d] #%llu <- %s corrId=%u len=%zu %.*s%s\n", i, (unsigned long long)c->id,
           frameTypeName(f->type), f->corrId, f->payloadLen,
           shown, f->payload, f->payloadLen > 80 ? "..." : "");

    switch(f->type){
        case MSG_HELLO:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld,\"connId\":%llu}",
                     serverNowMs(), (unsigned long long)c->id);
            reply(c, MSG_HELLO_OK, f->corrId, json);
            break;

        case MSG_PING:
            snprintf(json, sizeof(json), "{\"serverNow\":%lld}", serverNowMs());
            reply(c, MSG_PONG, f->corrId, json);
            break;

        case MSG_ECHO:
            /* Trả lại nguyên payload: kiểm chứng đường đi hai chiều và việc cắt frame */
            connSendFrame(c, MSG_ECHO_OK, f->corrId, f->payload, f->payloadLen);
            break;

        case MSG_BYE:
            reply(c, MSG_BYE_OK, f->corrId, "{}");
            if(c->closing == CONN_OPEN) c->closing = CONN_CLOSE_AFTER_FLUSH;
            break;

        default:
            /* Loại lạ: báo lỗi nhưng KHÔNG đóng, vì ranh giới frame vẫn đúng */
            reply(c, MSG_ERROR, f->corrId, "{\"code\":\"UNKNOWN_TYPE\"}");
            break;
    }
}

/**
 * @brief  Đọc dữ liệu từ client ở ô i và xử lý mọi frame hoàn chỉnh.
 * @param  i  Chỉ số ô của client.
 * @note   Socket non-blocking: đọc lặp đến EAGAIN. Sau mỗi lần recv, cắt hết các frame
 *         hoàn chỉnh rồi dời bộ đệm một lần; phần dở giữ lại trong c->in cho lần sau.
 *         Không đóng kết nối trực tiếp: chỉ đặt c->closing khi client ngắt, recv lỗi,
 *         bộ đệm đầy, frame sai độ dài hoặc sau BYE.
 */
static void handleRead(int i){
    struct Conn *c = clientConn[i];

    for(;;){
        size_t space;
        char *dst = streamWritePtr(&c->in, &space);
        if(dst == NULL){
            printf("[%d] read buffer full\n", i);
            c->closing = CONN_CLOSE_NOW;
            return;
        }

        ssize_t bytes = recv(c->fd, dst, space, 0);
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
        c->in.len += (size_t)bytes;

        /* Cắt lần lượt; dời bộ đệm MỘT lần sau khi cắt hết, không dời sau từng frame */
        size_t off = 0;
        for(;;){
            struct Frame f;
            size_t used;
            int r = frameParse(c->in.data + off, c->in.len - off, &f, &used);
            if(r == FRAME_NEED_MORE) break;
            if(r == FRAME_BAD){
                /* Độ dài sai thì không còn biết frame sau bắt đầu ở đâu: phải đóng */
                printf("[%d] #%llu bad frame length, closing\n", i, (unsigned long long)c->id);
                c->closing = CONN_CLOSE_NOW;
                return;
            }
            handleFrame(i, &f);
            off += used;
            if(c->closing != CONN_OPEN) return;   /* BYE hoặc lỗi gửi: bỏ phần còn lại */
        }
        streamConsume(&c->in, off);
    }
}

/**
 * @brief  Nhận mọi kết nối đang chờ và xếp mỗi client vào một ô trống.
 * @param  sockFd  Socket nghe (non-blocking).
 * @note   accept lặp đến EAGAIN. Hết ô (đủ MAX_CLIENT) thì đóng ngay kết nối mới.
 */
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

        struct Conn *c = connNew(connFd, nextConnId++);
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
        printf("New Client in [%d] #%llu %s:%d\n", slot, (unsigned long long)c->id,
               ip, ntohs(clientAddress.sin_port));
    }
}

/**
 * @brief  Khởi động server TCP và chạy vòng lặp poll một luồng.
 * @param  argc  Phải bằng 2.
 * @param  argv  argv[1] là cổng (1..65535).
 * @return -1 nếu tham số sai hoặc socket/bind/listen lỗi; 0 khi thoát vòng lặp.
 * @note   Mỗi vòng: cập nhật events (POLLOUT khi còn hàng đợi ghi) -> poll -> accept
 *         -> flush/đọc từng client -> cuối vòng mới đóng các kết nối đã đánh dấu.
 */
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
    if(listen(sockFd, LISTEN_BACKLOG) < 0){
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

    printf("SERVER is listening on %d (max %d clients)\n", port, MAX_CLIENT);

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

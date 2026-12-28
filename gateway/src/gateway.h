#ifndef GATEWAY_H
#define GATEWAY_H

/*
 * Trạng thái và giao diện dùng chung giữa ba phần của gateway:
 *   server.c   khởi động, vòng lặp sự kiện, tắt máy
 *   clients.c  các kết nối TCP từ client
 *   backend.c  kết nối IPC (Unix socket) tới backend Node.js
 */

#include <stdint.h>
#include "conn.h"
#include "frame.h"
#include "poller.h"

#define MAX_CLIENT            300    /* 5 phòng x 50 thí sinh + giảng viên, admin, dư cho kết nối lại */
#define MAX_INFLIGHT_PER_CONN 8      /* mỗi client tối đa 8 yêu cầu chưa có trả lời (backpressure) */
#define BACKEND_TIMEOUT_MS    5000   /* backend không trả lời trong 5 s -> ERROR TIMEOUT */
#define IMPORT_TIMEOUT_MS     60000  /* riêng MSG_ACCOUNT_IMPORT: băm tới 1000 mật khẩu; bỏ trả lời là mất luôn mật khẩu */
#define IPC_RETRY_MS          1000   /* backend sập -> thử nối lại mỗi giây */

struct Gateway {
    /* Cấu hình, đổi được bằng tham số dòng lệnh */
    int maxPerIp;               /* -i: số kết nối tối đa mỗi IP, 0 = không giới hạn */
    int idleTimeoutMs;          /* -t: im lặng quá lâu -> đóng (client PING mỗi 10 s) */
    int frameTimeoutMs;         /* -f: một frame gửi dở quá lâu -> đóng (chống nhỏ giọt) */
    const char *backendPath;    /* -b: đường dẫn Unix socket của backend */

    struct Poller *poller;

    /* Client: tra theo fd. connId (tự tăng) mới là danh tính lâu dài, vì fd được dùng lại. */
    struct Conn *connByFd[POLLER_MAX_FDS];
    int maxFdInUse;
    int liveCount;
    uint64_t nextConnId;

    /* Backend: NULL khi backend chưa chạy hoặc đã sập */
    struct Conn *ipc;
};

extern struct Gateway gw;

/* ---------- clients.c ---------- */
void clientsAccept(int listenFd);                      /* accept lặp tới EAGAIN */
void clientOnEvent(struct Conn *c, int events);        /* sự kiện poller trên một client */
void clientsSweep(long long now);                      /* mỗi giây: idle / frame dở quá lâu */
void clientsEndOfLoop(void);                           /* cuối vòng: đọc tiếp, BYE_OK, đóng thật */
void clientsCloseAll(void);                            /* khi tắt server */
struct Conn *clientFindById(uint64_t connId);
void clientReplyError(struct Conn *c, uint32_t corrId, const char *code);

/* ---------- backend.c ---------- */
void backendInit(void);
void backendConnect(void);                             /* thử nối; thất bại thì thôi, lần quét sau thử lại */
int  backendIsUp(void);
void backendOnEvent(int events);                       /* sự kiện poller trên socket IPC */
void backendForward(struct Conn *c, const struct Frame *f);
void backendNotifyOpen(struct Conn *c);                /* IPC_CONN_OPEN  */
void backendNotifyClose(struct Conn *c, const char *reason); /* IPC_CONN_CLOSE */
void backendSweep(long long now);                      /* mỗi giây: TIMEOUT yêu cầu, thử nối lại */
void backendEndOfLoop(void);                           /* cuối vòng: xử lý backend sập */
void backendWatch(void);                               /* đăng ký lại sự kiện cho socket IPC */
void backendShutdown(void);

#endif

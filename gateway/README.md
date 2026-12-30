# Gateway – hệ thống thi trực tuyến

Gateway là **server TCP viết bằng C, chạy một luồng**. Mọi client (thí sinh, giảng viên, admin) đều kết nối vào gateway. Gateway không chứa nghiệp vụ thi. Nó lo phần mạng: giữ kết nối, cắt luồng byte thành thông điệp, chặn client xấu, rồi chuyển yêu cầu sang **backend Node.js** qua Unix socket và đưa câu trả lời về đúng client.

```
 client TCP ─┐                                  Unix socket
 client TCP ─┼──► GATEWAY (C, poll)       ◄──────────────► BACKEND (Node.js)
 client TCP ─┘   kết nối, frame, giới hạn,       IPC        nghiệp vụ: phòng thi,
                 heartbeat, hết giờ chờ                     đề, đáp án...
```

## Mục lục

1. [Build và chạy](#1-build-và-chạy)
2. [Cấu trúc thư mục](#2-cấu-trúc-thư-mục)
3. [Gateway làm gì](#3-gateway-làm-gì)
4. [Giao thức frame](#4-giao-thức-frame)
5. [Gateway làm như thế nào](#5-gateway-làm-như-thế-nào)
6. [Đường IPC tới backend](#6-đường-ipc-tới-backend)
7. [Giới hạn và bảo vệ](#7-giới-hạn-và-bảo-vệ)
8. [Kiểm thử](#8-kiểm-thử)
9. [Quy ước code](#9-quy-ước-code)

---

## 1. Build và chạy

Cần `gcc`, `make`, `libssl-dev` (OpenSSL), Node.js ≥ 18 (cho backend và `node --test`) và Python 3 (cho kiểm thử tích hợp).

```bash
cd gateway
make                                  # build server, client, test_frame

(cd ../backend && npm ci)             # một lần, cài pg và bcrypt
node --env-file=../.env ../backend/backend.js &   # backend, mặc định nghe /tmp/exam-backend.sock
./server 5500                         # gateway nghe cổng 5500
./client 127.0.0.1 5500               # client dòng lệnh để thử bằng tay

make test                             # unit test C + JS, kiểm thử tích hợp
make asan && make test                # chạy lại kiểm thử với AddressSanitizer + UBSan
make clean                            # xóa file build và log
```

Tham số của `server`:

| Tham số | Mặc định | Ý nghĩa |
|---|---|---|
| `-i N` | 10 | Số kết nối tối đa từ một IP (0 = không giới hạn) |
| `-t S` | 30 | Đóng kết nối im lặng quá S giây |
| `-f S` | 10 | Đóng kết nối gửi một frame dở dang quá S giây |
| `-b PATH` | `/tmp/exam-backend.sock` | Unix socket của backend |
| `PORT` | (bắt buộc) | Cổng TCP để nghe |

Lệnh trong `client`: gõ chữ bất kỳ thì gửi `ECHO` (backend phải chạy với `EXAM_TEST=1`, vì `client` không đăng nhập được), `/ping` gửi `PING`, `/bad` gửi một loại lạ, `Exit` (hoặc Ctrl+D) gửi `BYE`. Client tự gửi `PING` mỗi 10 giây.

## 2. Cấu trúc thư mục

```
gateway/
├── Makefile
├── README.md
├── src/
│   ├── server.c          điểm vào: tham số, socket nghe, tín hiệu, vòng lặp sự kiện
│   ├── gateway.h         trạng thái dùng chung + giao diện giữa server / clients / backend
│   ├── clients.c         phía client: accept, đọc, cắt frame, tự trả lời, hết giờ, đóng
│   ├── backend.c         phía backend: nối Unix socket, chuyển yêu cầu, nhận trả lời, đẩy tin
│   ├── pending.h/.c      bảng yêu cầu đang chờ backend trả lời (ipcId)
│   ├── conn.h/.c         một kết nối non-blocking: bộ đệm đọc, hàng đợi ghi, trạng thái đóng
│   ├── stream.h/.c       bộ đệm đọc co giãn
│   ├── frame.h/.c        định dạng frame, mã loại thông điệp, cắt/dựng header
│   ├── poller.h/.c       bọc poll(): mảng pollfd, thêm / đổi / gỡ fd
│   ├── tcpopt.h/.c       tùy chọn TCP: NODELAY, keepalive, USER_TIMEOUT
│   ├── log.h/.c          dạng chung của mọi dòng log, màu khi in ra terminal
│   ├── clock.h/.c        đồng hồ đơn điệu và giờ thực (ms)
│   └── client.c          client dòng lệnh để thử giao thức
└── test/
    ├── test_frame.c      unit test cho frame.c (không cần mạng)
    └── test_server.py    kiểm thử tích hợp: tự bật backend + gateway, chạy 44 kịch bản
```

### Vai trò từng file

| File | Xử lý những gì |
|---|---|
| **`server.c`** | Đọc tham số (`-i -t -f -b PORT`). Chặn `SIGINT`/`SIGTERM` và nhận chúng qua `signalfd` như một sự kiện bình thường. Mở socket nghe non-blocking. Chạy vòng lặp: chờ sự kiện → phân phát cho đúng chỗ → quét hết giờ mỗi giây → dọn dẹp cuối vòng. Khi dừng thì gửi nốt dữ liệu, đóng mọi kết nối và thoát với mã 0. |
| **`gateway.h`** | Hằng cấu hình (`MAX_CLIENT = 300`, `MAX_INFLIGHT_PER_CONN = 8`, `BACKEND_TIMEOUT_MS = 5000`, `IPC_RETRY_MS = 1000`). Khai báo `struct Gateway gw`, trạng thái duy nhất của chương trình: cấu hình, poller, bảng `connByFd`, kết nối IPC. Khai báo các hàm mà `clients.c` và `backend.c` gọi lẫn nhau. |
| **`clients.c`** | Nhận kết nối (`clientsAccept`): từ chối nếu đầy 300, quá số kết nối từ một IP, hoặc fd quá lớn. Đặt tùy chọn TCP. Đọc socket tới `EAGAIN`, cắt frame, xử lý từng frame: **tự trả lời** `HELLO`, `PING`, `BYE`; chặn client gửi loại `IPC_*`; còn lại gửi sang backend. Áp dụng **backpressure** (tối đa 8 yêu cầu chờ mỗi client). Quét mỗi giây để đóng kết nối im lặng hoặc gửi nhỏ giọt. Cuối vòng thì cho đọc tiếp, gửi `BYE_OK` và đóng thật các kết nối đã đánh dấu. |
| **`backend.c`** | Nối tới backend qua Unix socket. Kiểm tra `SO_PEERCRED` để chỉ nhận backend chạy cùng user. Gửi lại danh sách client đang online khi backend khởi động lại. Bọc yêu cầu thành `{"connId":N,"body":...}` và cấp `ipcId`. Nhận trả lời và tra `ipcId` để gửi về đúng client với đúng `corrId` gốc. Xử lý `IPC_SEND` (backend chủ động đẩy tin tới một client). Báo `ERROR TIMEOUT` sau 5 giây. Khi backend sập thì trả `SERVICE_UNAVAILABLE` cho mọi yêu cầu đang chờ và thử nối lại mỗi giây. |
| **`pending.c`** | Bảng 4096 ô cho các yêu cầu đang chờ backend. Cấp `ipcId = (thế hệ << 12) | ô`, nên tra ngược được trong O(1), và trả lời đến muộn của yêu cầu cũ không bao giờ khớp nhầm với yêu cầu mới dùng lại cùng ô. |
| **`conn.c`** | Một kết nối: đặt non-blocking, cấp/giải phóng bộ nhớ. `connSendFrame` nối frame vào hàng đợi ghi rồi **gửi thử ngay**. Phần dư chờ sự kiện ghi (`connFlush`). Hàng đợi vượt giới hạn thì đóng (client đọc quá chậm). `connMarkClose` chỉ đánh dấu, không đóng ngay. `connWatch` đăng ký với poller đúng các sự kiện đang cần. |
| **`stream.c`** | Bộ đệm đọc: bắt đầu 4 KB, nhân đôi khi đầy, tối đa vừa một frame lớn nhất (1 MB cho client, 16 MB cho IPC). Khi rỗng thì trả RAM. |
| **`frame.c`** | Hàm thuần, không đụng socket: `frameParse` cắt một frame từ đầu bộ đệm và trả `OK` / `NEED_MORE` / `BAD`. `frameWriteHeader` dựng 41 byte header, gồm SHA-256. Đọc/ghi số big-endian từng byte. `frameTypeName` trả tên loại để in log. |
| **`poller.h`**, **`poller.c`** | Bọc `poll()`: giữ mảng `pollfd` dày đặc và bảng fd → vị trí, nên thêm / gỡ fd trong O(1). `pollerWait` chép kết quả ra mảng riêng để server thêm / gỡ fd giữa lúc xử lý mà không hỏng vòng duyệt. |
| **`tcpopt.c`** | Đặt `TCP_NODELAY`, keepalive (10 s / 5 s / 3 lần) và `TCP_USER_TIMEOUT` 30 s cho mỗi kết nối. Đọc lại từ kernel để in log và kiểm chứng. |
| **`clock.c`** | `monoMs()` (đồng hồ đơn điệu, để đo thời gian chờ) và `wallMs()` (giờ thực, gửi cho client đồng bộ đồng hồ). |
| **`client.c`** | Client thử nghiệm: `poll` trên cả bàn phím và socket, nên vừa chờ người gõ vừa nhận được tin server đẩy xuống. Dùng chung `frame.c` và `stream.c` với server. |

Phụ thuộc giữa các module (mũi tên = "dùng"):

```
server.c ──► clients.c ◄──► backend.c ──► pending.c
                │               │
                ▼               ▼
              conn.c ───► stream.c ───► frame.c
                │
                ▼
          poller.c   tcpopt.c   clock.c
```

## 3. Gateway làm gì

| Việc | Cụ thể |
|---|---|
| **Giữ kết nối** | Tối đa 300 client cùng lúc (5 phòng × 50 thí sinh, cộng giảng viên, admin và dư cho kết nối lại). Mỗi kết nối có `connId` tự tăng làm danh tính, vì số `fd` được hệ điều hành dùng lại. |
| **Cắt thông điệp** | TCP là luồng byte, không có ranh giới tin. Gateway cắt luồng thành các *frame* có độ dài, chịu được gói bị tách và gói bị dính. |
| **Tự trả lời việc của kết nối** | `HELLO` (kèm giờ server để đồng bộ đồng hồ làm bài), `PING`/`PONG` (heartbeat), `BYE` (đóng lịch sự). |
| **Chuyển nghiệp vụ sang backend** | Mọi loại thông điệp khác được bọc thêm `connId` rồi gửi sang backend Node.js. Trả lời của backend được đưa về đúng client, đúng `corrId`. |
| **Đẩy tin từ backend** | Backend có thể chủ động gửi tin tới bất kỳ client nào (ví dụ thông báo bắt đầu thi) bằng `IPC_SEND`. |
| **Báo client vào/ra** | Gửi `IPC_CONN_OPEN` / `IPC_CONN_CLOSE` để backend biết ai đang online. |
| **Bảo vệ server** | Giới hạn số kết nối, giới hạn theo IP, giới hạn kích thước frame, đóng client im lặng, gửi nhỏ giọt hoặc đọc quá chậm, backpressure khi backend chậm. |
| **Chịu lỗi backend** | Backend sập thì client vẫn giữ kết nối và `PING` vẫn được trả lời. Yêu cầu nghiệp vụ nhận `SERVICE_UNAVAILABLE`. Backend lên lại thì gateway tự nối lại. |

## 4. Giao thức frame

Mọi thông điệp, cả client ↔ gateway lẫn gateway ↔ backend, đều có cùng khung:

```
 0         4      5          9           41
 +---------+------+----------+-----------+----------------------+
 | length  | type | corrId   | SHA-256   | payload (JSON)       |
 | 4 byte  | 1    | 4 byte   | 32 byte   | length - 37 byte     |
 +---------+------+----------+-----------+----------------------+
```

- `length`, `corrId` là số không dấu **big-endian**.
- `length = 1 + 4 + 32 + độ dài payload`, **không** tính 4 byte của chính nó. Hợp lệ khi `37 ≤ length ≤ 37 + 1 MB` (đường IPC: 16 MB).
- `SHA-256` tính trên 9 byte đầu nối với payload (`EVP_sha256` trong `frame.c`, `node:crypto` trong `backend/frame.js`). Bên nhận tính lại, lệch thì đóng kết nối. Mã băm **không có khóa** và **không mã hóa**: nó phát hiện gói bị hỏng, nhưng ai cố ý sửa gói vẫn tính lại được, và nội dung vẫn đọc được khi bắt gói.
- `corrId` do client tự đánh số. Câu trả lời mang **đúng `corrId` của yêu cầu**, để client ghép câu hỏi với câu trả lời. Tin đẩy chủ động có `corrId = 0`.

| Mã | Tên | Chiều | Payload |
|---|---|---|---|
| `0x01` | HELLO | C → G | `{"version":1}` |
| `0x02` | HELLO_OK | G → C | `{"serverNow":<ms>,"connId":<id>,"backend":true/false}` |
| `0x03` | PING | C → G | `{}` |
| `0x04` | PONG | G → C | `{"serverNow":<ms>}` |
| `0x05` | ECHO | C → B | bất kỳ (thông điệp thử, đi qua backend) |
| `0x06` | ECHO_OK | B → C | đúng payload đã gửi |
| `0x07` | BYE | C → G | `{}` |
| `0x08` | BYE_OK | G → C | `{}`, gửi xong thì gateway đóng |
| `0x09` | NOTICE | B → C | thông báo đẩy xuống, `corrId = 0`. `{"kind":"SESSION_REVOKED","reason":"NEW_LOGIN"}`; `reason` còn có thể là `PASSWORD_CHANGED`, `ACCOUNT_LOCKED`, `ROLE_CHANGED`, `EXPIRED`. `{"kind":"ROOM_PREPARE_FAILED","roomId","title"}`: chỉ gửi chủ phòng khi tới giờ sinh đề mà thiếu câu hỏi |
| `0x10` | AUTH_LOGIN | C → B | `{"login":"...","password":"..."}`, `login` là tên đăng nhập hoặc email |
| `0x11` | AUTH_LOGIN_OK | B → C | `{"token","user":{"id","loginName","displayName","studentNo","email","role"},"mustChangePassword","expiresAt"}` |
| `0x12` | AUTH_LOGOUT | C → B | `{}` |
| `0x13` | AUTH_LOGOUT_OK | B → C | `{}` |
| `0x14` | AUTH_CHANGE_PW | C → B | `{"currentPassword","newPassword"}` |
| `0x15` | AUTH_CHANGE_PW_OK | B → C | `{}`, mọi phiên đã bị thu hồi, phải đăng nhập lại |
| `0x16` | AUTH_RESUME | C → B | `{"token":"..."}`, vào lại phiên cũ sau khi nối lại |
| `0x17` | AUTH_RESUME_OK | B → C | như AUTH_LOGIN_OK nhưng không có `token` |
| `0x20` / `0x21` | ACCOUNT_LIST | C ↔ B | `{"q?","role?","status?","page"}` → `{"items":[...],"total"}`, 20 dòng mỗi trang, `page` từ 1 |
| `0x22` / `0x23` | ACCOUNT_CREATE_TEACHER | C ↔ B | `{"loginName","displayName","email?"}` → `{"user","tempPassword"}` |
| `0x24` / `0x25` | ACCOUNT_IMPORT_STUDENTS | C ↔ B | `{"csv","dryRun"}` → `{"created","skipped","errors"}`, xem dưới |
| `0x26` / `0x27` | ACCOUNT_UPDATE | C ↔ B | `{"userId","op":"setRole"\|"lock"\|"unlock"\|"delete","role?"}` → `{"user"}`; `unlock` cũng là lệnh duyệt tài khoản `PENDING` |
| `0x28` / `0x29` | ACCOUNT_RESET_PW | C ↔ B | `{"userId"}` → `{"tempPassword"}` |
| `0x2A` / `0x2B` | LOG_QUERY | C ↔ B | `{"userId?","from?","to?","action?","result?","cursor?"}` → `{"items","nextCursor"}`, 50 dòng; `from`, `to` dạng `YYYY-MM-DD` theo giờ Việt Nam, tính cả hai ngày |
| `0x2C` / `0x2D` | CONFIG_GET | C ↔ B | `{}` → `{"settings":{"<khóa>":{"value","min","max","updatedBy","updatedAt"}}}`; khóa bật/tắt (`practice_enabled`) không có `min`, `max` |
| `0x2E` / `0x2F` | CONFIG_SET | C ↔ B | `{"key","value"}` → `{"setting"}` |
| `0x70` / `0x71` | PRACTICE_OVERVIEW | C ↔ B | `{}` → `{"enabled","subjects","current","history"}`: cây môn kèm số câu theo mức độ, lượt đang dở, 200 lượt nộp gần nhất |
| `0x72` / `0x73` | PRACTICE_START | C ↔ B | `{"topicIds","difficulty","count"}` → `{"attempt"}`; các chủ đề cùng một môn, `difficulty` là `EASY`, `MEDIUM`, `HARD` hoặc `null` (mọi mức), `count` 5–50 |
| `0x74` / `0x75` | PRACTICE_GET | C ↔ B | `{"attemptId"}` → `{"attempt"}`, có `savedAnswers`; `answerKeys` (đáp án, giải thích) chỉ có sau khi nộp |
| `0x76` / `0x77` | PRACTICE_SAVE_ANSWER | C ↔ B | `{"attemptId","questionId","answerValue":{"optionIds"},"flagged","seq"}` → `{"questionId","seq","ignored"}`; `seq` không lớn hơn bản đã lưu thì bỏ qua |
| `0x78` / `0x79` | PRACTICE_SUBMIT | C ↔ B | `{"attemptId"}` → `{"attempt"}` đã chấm; gửi lại vẫn nhận cùng kết quả |
| `0x7F` | ERROR | G/B → C | `{"code":"..."}` |
| `0x50` | IPC_SEND | B → G | `connId` (8 byte) + `type` (1 byte) + body: đẩy frame tới một client |
| `0x51` | IPC_CONN_OPEN | G → B | `{"connId":N,"ip":"..."}` |
| `0x52` | IPC_CONN_CLOSE | G → B | `{"connId":N,"reason":"..."}` |

C = client, G = gateway, B = backend.

**ACCOUNT_IMPORT_STUDENTS** trả ba danh sách, `line` là số dòng trong file (tiêu đề là dòng 1):

- `created`: `{"line","loginName","displayName","studentNo","email","tempPassword"}`. Với `dryRun: true` đây là các dòng *sẽ* được tạo, không có `tempPassword`.
- `skipped`: `{"line","loginName","studentNo"}`, tài khoản đã có.
- `errors`: `{"line","loginName","errors":[{"field","code"}]}`, `code` là `REQUIRED`, `INVALID`, `DUPLICATE` (trùng tài khoản đã có), `DUPLICATE_IN_FILE` (kèm `line` của dòng đầu tiên) hoặc `TOO_MANY_COLUMNS`.

`tempPassword` chỉ có trong đúng câu trả lời này, server không lưu lại. Client phải chờ lệnh này tới 60 giây.

Dải mã (`MSG_*_FIRST/LAST` trong `frame.h`, `RANGE` trong `backend/frame.js`). Gateway chỉ xét dải, nên thêm loại nghiệp vụ không phải sửa gateway (ngoại lệ duy nhất: `0x24` được chờ lâu hơn):

| Dải | Dùng cho |
|---|---|
| `0x01`–`0x0F` | Lõi: gateway tự xử lý HELLO, PING, BYE; ECHO và NOTICE đi qua backend |
| `0x10`–`0x4F` | Yêu cầu nghiệp vụ, chuyển sang backend: `0x10` đăng nhập/phiên, `0x20` tài khoản/cấu hình/log, `0x30` câu hỏi/danh mục, `0x40` phòng thi. Thành công trả mã `*_OK` liền kề, lỗi trả `ERROR` |
| `0x50`–`0x5F` | IPC. Client gửi bất kỳ mã nào trong dải này đều bị từ chối bằng `FORBIDDEN_TYPE` |
| `0x60`–`0x7E` | Yêu cầu nghiệp vụ (tiếp): `0x60` bài thi/đáp án/kết quả, `0x70` luyện tập/thống kê/xuất file |
| `0x7F` | `ERROR` |

Tin backend chủ động đẩy xuống dùng `NOTICE` với `corrId = 0`, phân biệt bằng trường `kind`. Ai phụ trách dải nào và cách thêm lệnh: [backend/README.md](../backend/README.md).

Các mã lỗi gateway trả về:

| `code` | Khi nào |
|---|---|
| `SERVICE_UNAVAILABLE` | Backend chưa chạy, vừa sập, hoặc gửi sang backend thất bại |
| `TIMEOUT` | Backend không trả lời trong 5 giây (`ACCOUNT_IMPORT_STUDENTS`: 60 giây) |
| `BUSY` | Cả 4096 ô chờ của gateway đã đầy |
| `FORBIDDEN_TYPE` | Client gửi loại trong dải IPC `0x50`–`0x5F` |

Backend có thể trả thêm:

| `code` | Khi nào |
|---|---|
| `BAD_REQUEST`, `UNKNOWN_TYPE` | Payload không phải JSON hoặc thiếu trường; loại chưa có xử lý |
| `UNAUTHENTICATED` | Chưa đăng nhập mà gửi loại khác `HELLO`, `PING`, `BYE`, `AUTH_LOGIN`, `AUTH_RESUME` |
| `SESSION_EXPIRED` | Phiên quá `session_idle_minutes` (mặc định 30) không thao tác, hoặc token lạ |
| `SESSION_REVOKED` | `AUTH_RESUME` với phiên đã bị thu hồi; kèm `reason` |
| `PASSWORD_CHANGE_REQUIRED` | Còn mật khẩu ban đầu: chỉ được `AUTH_CHANGE_PW`, `AUTH_LOGOUT` |
| `INVALID_CREDENTIALS` | Sai tên hoặc sai mật khẩu (không phân biệt) |
| `TEMP_LOCKED` | Sai `max_failed_logins` lần (mặc định 5) trong 15 phút; kèm `retryAfterSeconds` |
| `ACCOUNT_LOCKED` | Đúng mật khẩu nhưng tài khoản không ở trạng thái `ACTIVE`: bị khóa, ngừng dùng hoặc đang chờ duyệt |
| `WRONG_CURRENT_PASSWORD`, `WEAK_PASSWORD`, `SAME_PASSWORD`, `IN_EXAM` | Đổi mật khẩu bị từ chối |
| `PRACTICE_DISABLED` | Admin đang tắt luyện tập (`practice_enabled`) |
| `PRACTICE_IN_PROGRESS` | Còn một lượt luyện tập chưa nộp; kèm `attemptId` để làm tiếp |
| `PRACTICE_SUBMITTED` | Lưu đáp án vào lượt đã nộp |
| `INSUFFICIENT_QUESTIONS` | Không đủ câu để tạo đề; kèm `needed`, `available`, `missing` |
| `STUDENT_REMOVED_AFTER_DRAW` | Thêm lại thí sinh đã bị xóa khỏi phòng sau khi sinh đề; kèm `studentCodes` |
| `INVALID_STUDENTS` | MSSV không khớp tài khoản sinh viên đang hoạt động (khi tạo phòng, thêm thí sinh); kèm `studentCodes`. `ROOM_ROSTER_CHECK` (`0x6a`, gửi `studentCodes`, nhận `invalidCodes`) kiểm tra trước lúc nhập |
| `STUDENT_SCHEDULE_CONFLICT` | Thí sinh đã ở trong phòng thi khác trùng giờ (khi tạo phòng, thêm thí sinh, đổi lịch); kèm `studentCodes` |
| `FORBIDDEN` | Sai vai trò, hoặc đối tượng ngoài phạm vi; kèm `reason: "IN_USE"` nếu mục cần xóa đang được dùng |
| `NOT_FOUND` | Đối tượng không tồn tại |
| `DUPLICATE` | Tạo giảng viên trùng; kèm `field`: `loginName` hoặc `email` |
| `LAST_ADMIN` | Thao tác làm hệ thống không còn admin nào hoạt động |
| `SELF_ACTION` | Admin tự khóa, tự hạ quyền hoặc tự xóa mình |
| `HAS_HISTORY` | Tài khoản đã có dữ liệu nên không xóa được, chỉ khóa được |
| `IMPORT_TOO_LARGE` | File nhập quá 1000 dòng |
| `RESULT_UNREADABLE` | Không giải mã được kết quả thi: sai `RESULT_KEY` hoặc dữ liệu bị sửa |
| `OUT_OF_RANGE` | Giá trị cấu hình ngoài giới hạn; kèm `min`, `max` |
| `SERVICE_UNAVAILABLE` | Không nối được CSDL |

**Client nối lại như thế nào** (cho CV-16):

- Giữ `token` trong bộ nhớ của Electron main. TCP nối lại xong thì gửi `HELLO` rồi `AUTH_RESUME`.
- Backend khởi động lại thì TCP tới gateway **vẫn mở**, nhưng backend không còn biết kết nối này là ai. Dấu hiệu: đang có token mà nhận `UNAUTHENTICATED`. Khi đó gửi `AUTH_RESUME` trên chính kết nối đó rồi gửi lại lệnh.
- Nhận `SESSION_EXPIRED`, `SESSION_REVOKED` hoặc `NOTICE SESSION_REVOKED`: xóa token, dừng tự nối lại, về màn đăng nhập.
- `SERVICE_UNAVAILABLE` hoặc `TIMEOUT` khi `AUTH_RESUME`: giữ token, chờ rồi thử lại.
- `PING` và `AUTH_RESUME` không gia hạn phiên; mọi lệnh khác thì có.

## 5. Gateway làm như thế nào

### 5.1 Vòng lặp sự kiện (`server.c`)

Gateway chạy **một luồng**, dùng `poll()` để chờ cùng lúc trên socket nghe, `signalfd`, socket IPC và mọi client:

```
khởi động: parseArgs → signalfd → socket/bind/listen(512) → poller → backendConnect
lặp:
  1. pollerWait(tối đa tới lần quét kế tiếp)
  2. với mỗi sự kiện:
       socket nghe  → clientsAccept
       signalfd     → dừng vòng lặp
       socket IPC   → backendOnEvent   (gửi tiếp, đọc trả lời)
       client       → clientOnEvent    (gửi tiếp, đọc frame)
  3. mỗi 1 giây:  clientsSweep (idle, frame dở) + backendSweep (TIMEOUT, nối lại backend)
  4. cuối vòng:   backendEndOfLoop → clientsEndOfLoop → backendWatch
dừng: clientsCloseAll → backendShutdown → "server stopped", mã thoát 0
```

Thời gian chờ của `poll` chính là khoảng tới lần quét kế tiếp, nên không cần `timerfd`.

Hai quyết định thiết kế quan trọng:

- **Đánh dấu rồi mới đóng ở cuối vòng.** Giữa vòng, mọi hàm chỉ gọi `connMarkClose`. Việc `close`/`free` làm ở `clientsEndOfLoop`. Nhờ vậy không chỗ nào còn cầm con trỏ `Conn` đã giải phóng, và `fd` được đóng đúng một lần.
- **Chỉ đăng ký sự kiện ghi khi có dữ liệu chờ gửi** (`connWatch`). Socket gần như luôn ghi được, nên đăng ký thường trực sẽ làm `poll` trả về liên tục và CPU chạy 100%.

### 5.2 Đọc và cắt frame (`clients.c`)

```
readFrames:
  lặp:
    nếu đang tạm dừng (backpressure) hoặc đã nhận BYE → thôi đọc
    recv vào bộ đệm (stream tự nhân đôi khi đầy)
      0       → client đóng (FIN)        → đánh dấu đóng
      EAGAIN  → hết dữ liệu              → chờ poll
      lỗi     → RST / ETIMEDOUT...       → đánh dấu đóng
    processBuffer:
      lặp frameParse:
        NEED_MORE → giữ phần dở, chờ lần đọc sau        (gói bị tách)
        BAD       → đóng: không còn biết frame sau bắt đầu ở đâu
        BAD_HASH  → đóng: gói bị thay đổi trên đường
        OK        → handleFrame, cắt tiếp frame sau     (gói bị dính)
      streamConsume một lần sau khi cắt hết
```

`frameParse` kiểm tra `length` **ngay khi có 4 byte đầu**, không chờ đủ thân. Vì vậy kẻ gửi `length = 0x7FFFFFFF` bị đóng ngay thay vì làm gateway chờ và giữ RAM.

### 5.3 Xử lý một frame (`handleFrame`)

| Nhận | Gateway làm |
|---|---|
| `HELLO` | Trả `HELLO_OK` kèm giờ server, `connId`, backend có đang nối không |
| `PING` | Trả `PONG` kèm giờ server |
| `BYE` | Ngừng đọc. Chờ các yêu cầu gửi trước đó được trả lời hết, rồi gửi `BYE_OK` và đóng sau khi gửi xong |
| `IPC_*` | Trả `ERROR FORBIDDEN_TYPE`, giữ kết nối |
| loại khác | `backendForward`: chuyển sang backend |

### 5.4 Gửi dữ liệu (`conn.c`)

```
connSendFrame → dựng header → enqueue(header + payload)
enqueue: vượt giới hạn hàng đợi (≈1 MB client, 64 MB IPC) → đánh dấu đóng
         nối vào hàng đợi ghi rồi connFlush ngay
connFlush: send lặp tới khi hết hoặc EAGAIN; phần dư chờ sự kiện ghi
```

Trường hợp thường gặp gửi được ngay, không cần chờ vòng sau. `MSG_NOSIGNAL` giúp client đóng ngang không làm gateway chết vì `SIGPIPE`.

### 5.5 Backpressure

Mỗi client có tối đa **8 yêu cầu** đang chờ backend. Đủ 8 thì gateway **ngừng đọc socket** của client đó. Các frame còn lại nằm trong bộ đệm, kernel ngừng nhận thêm, và TCP của client tự chậm lại. Khi backend trả lời bớt, `clientsEndOfLoop` xử lý tiếp ngay các frame đang nằm trong bộ đệm. Một client gửi dồn dập vì vậy không chiếm hết bảng chờ của mọi người.

### 5.6 Vòng đời một kết nối

```
accept ──► CONN_OPEN ──BYE──► (chờ trả lời xong) ──► BYE_OK ──► CONN_CLOSE_AFTER_FLUSH ──gửi hết──► đóng
              │
              └── FIN / RST / lỗi gửi / frame sai / bộ đệm đầy / hàng đợi ghi đầy
                  / im lặng quá -t / frame dở quá -f / lỗi khi đang chờ backend
                                  ──► CONN_CLOSE_NOW ──cuối vòng──► đóng
đóng = log lý do + IPC_CONN_CLOSE cho backend + pollerDel + close(fd) + free
```

## 6. Đường IPC tới backend

### 6.1 Kết nối

- Gateway là bên **connect**, backend là bên listen trên Unix socket (`-b`, mặc định `/tmp/exam-backend.sock`).
- Sau khi connect, gateway đọc `SO_PEERCRED` để biết pid/uid thật của tiến trình bên kia, và chỉ chấp nhận khi uid trùng với chính nó. Backend thì `chmod 600` file socket.
- Backend chưa chạy cũng không sao: gateway vẫn phục vụ `HELLO`/`PING` và thử nối lại mỗi giây.
- Nối được (lần đầu hoặc sau khi backend khởi động lại) thì gateway gửi lại `IPC_CONN_OPEN` cho mọi client đang online.

### 6.2 Một yêu cầu đi và về

```
client ── ECHO corrId=7 {"text":"hi"} ──► gateway
                                           pendingAlloc → ipcId=0x00001003 (ô 3, thế hệ 1)
                                           lưu {fd, connId, corrId=7, giờ gửi}
gateway ── ECHO corrId=0x00001003 {"connId":12,"body":{"text":"hi"}} ──► backend
backend ── ECHO_OK corrId=0x00001003 {"text":"hi"} ──► gateway
                                           pendingFind(0x00001003) → client #12, corrId 7
client ◄── ECHO_OK corrId=7 {"text":"hi"} ── gateway
```

Payload gốc **không bị copy** ra bộ đệm tạm. `connSendFrame3` ghép trực tiếp ba mảnh `{"connId":N,"body":` + payload + `}` vào hàng đợi ghi.

### 6.3 Các tình huống lỗi

| Tình huống | Kết quả |
|---|---|
| Backend trả lời sau 5 s | Client nhận `ERROR TIMEOUT` (`corrId` gốc). Câu trả lời đến muộn bị bỏ và ghi log `late or unknown reply`. |
| Client đóng khi đang chờ | Trả lời đến sau thấy `connId` không khớp nên bị bỏ, không gửi nhầm cho client mới dùng lại `fd` đó. |
| Backend sập | Mọi yêu cầu đang chờ nhận `SERVICE_UNAVAILABLE`, client giữ nguyên kết nối, gateway thử nối lại mỗi giây. |
| `IPC_SEND` tới client đã đi | Bỏ và ghi log `push ... dropped`. |

## 7. Giới hạn và bảo vệ

| Thứ | Giới hạn | Khi vượt |
|---|---|---|
| Tổng số client | 300 (`MAX_CLIENT`) | Từ chối kết nối mới |
| Kết nối từ một IP | 10 (`-i`) | Từ chối kết nối mới |
| Payload một frame | 1 MB (`FRAME_MAX_PAYLOAD`) | `FRAME_BAD` → đóng |
| Bộ đệm đọc | 4 KB, nhân đôi tới vừa 1 frame | Không vượt được nhờ kiểm tra `length` |
| Hàng đợi ghi mỗi client | ≈1 MB (`OUT_HIGH`) | Đóng (client không đọc) |
| Im lặng | 30 s (`-t`) | Đóng (client phải `PING` mỗi 10 s) |
| Một frame gửi dở | 10 s (`-f`) | Đóng (chống gửi nhỏ giọt, kiểu Slowloris) |
| Yêu cầu chờ mỗi client | 8 | Tạm ngừng đọc (backpressure) |
| Yêu cầu chờ toàn gateway | 4096 | `ERROR BUSY` |
| Backend trả lời | 5 s; nhập danh sách sinh viên 60 s | `ERROR TIMEOUT` |
| fd | < 1024 (`POLLER_MAX_FDS`) | Từ chối kết nối mới |

Tùy chọn TCP cho mỗi kết nối (`tcpopt.c`): `TCP_NODELAY` để frame nhỏ đi ngay; keepalive dò sau 10 s im lặng, mỗi 5 s; `TCP_USER_TIMEOUT` 30 s, tức 30 s không được ACK thì báo `ETIMEDOUT` thay vì chờ ~15 phút như mặc định của Linux. Khi có `TCP_USER_TIMEOUT`, Linux dùng nó thay cho số lần dò (`TCP_KEEPCNT`), nên client mất mạng bị phát hiện sau 30 s chứ không phải 10 + 3×5 = 25 s.

Bộ đệm đọc và hàng đợi ghi được **trả RAM khi rỗng**, nên sau một frame 1 MB, 300 kết nối không giữ 300 MB.

## 8. Kiểm thử

`make test` chạy bốn bước:

1. **`./test_frame`**: unit test `frame.c` với gói tách từng byte, hai frame dính nhau, `length` giả (quá lớn, quá nhỏ), payload rỗng, big-endian, biên 1 MB, sửa từng byte thì bị SHA-256 phát hiện.
2. **`node --test ../backend/test/*.test.js`**: unit test của backend. Nếu có biến `DATABASE_URL` thì chạy thêm kiểm thử đăng nhập qua gateway thật, trên một CSDL tạm tự tạo và tự xóa; không có thì bỏ qua phần này:
   `node --env-file=../.env.demo --test ../backend/test/*.test.js`
3. **`python3 test/test_server.py ./server 5700`**: tự bật backend (`EXAM_TEST=1`) và gateway, chạy 44 kịch bản:
   - giao thức: HELLO/PING, gói dính, gói tách, loại lạ, payload 512 KB, BYE, `length` giả, gói bị sửa giữa đường;
   - tải và giới hạn: 300 client, client 301 bị từ chối, giới hạn theo IP, client đọc chậm (20.000 frame), client không đọc;
   - IPC: `SO_PEERCRED`, `IPC_CONN_OPEN`, đẩy `NOTICE`, `FORBIDDEN_TYPE`, `TIMEOUT`, trả lời muộn bị bỏ, backpressure, BYE chờ trả lời xong, kill backend, nối lại, gửi lại danh sách online;
   - hết giờ: idle, frame dở, PING giữ kết nối;
   - tắt máy: `SIGTERM`/`SIGINT` thoát mã 0, không lỗi ASan/UBSan, không rò bộ nhớ.

### Đo hiệu năng `poll`

`python3 test/bench_poll.py` (khoảng 25 giây) chỉ dùng PING, nên đo riêng gateway. Kết quả ngày 29/12/2026, i5-12500H, WSL2, client và gateway cùng máy:

| Kết nối đang mở | Kết nối gửi PING | p50 | p99 | PING/giây | CPU gateway cho một PING |
|---|---|---|---|---|---|
| 10 | 1 | 37 µs | 180 µs | 20.303 | 23,4 µs |
| 10 | cả 10 | 46 µs | 366 µs | 101.283 | 7,1 µs |
| 300 | 1 | 48 µs | 252 µs | 15.637 | 57,8 µs |
| 300 | cả 300 | 0,9 ms | 2,4 ms | 200.607 | 4,8 µs |

`poll` phải duyệt mọi fd, nên khi chỉ một client gửi thì giữ 300 kết nối tốn thêm khoảng 34 µs CPU mỗi lần thức. Khi mọi client cùng gửi, một lần duyệt phục vụ được nhiều client nên giá cho mỗi PING còn thấp hơn. 300 kết nối im lặng gần như không tốn CPU. Với giới hạn 300 client, `poll` là đủ.

### Thử mất mạng thật

Gateway và client ở hai network namespace nối bằng `veth`. Giữa chừng client chặn mọi gói đến (`iptables -A INPUT -j DROP`), nên gateway không nhận được FIN hay RST, giống rút dây mạng:

| Gateway | Sau khi cắt mạng | Log |
|---|---|---|
| Mặc định (`-t 30`) | 30 s | `closed: idle timeout` |
| `-t 120` | 30 s | `closed: Connection timed out` (`ETIMEDOUT`) |

Hai lớp bảo vệ độc lập cùng ở mức 30 s. Với cấu hình mặc định, giới hạn im lặng thường đóng trước, nên muốn thấy `ETIMEDOUT` phải tăng `-t`. Kết quả giống nhau dù kết nối đang im lặng hay còn PONG chưa được ACK.

Log của lần chạy nằm ở `server_test.log`, `server_timeout.log`, `backend_test.log` (đã có trong `.gitignore`).

## 9. Quy ước code

| Loại | Quy ước | Ví dụ |
|---|---|---|
| Hàm, biến | `camelCase`; hàm public có tiền tố module | `frameParse`, `connSendFrame`, `clientsAccept`, `backendForward` |
| Hàm nội bộ | `static`, không cần tiền tố | `enqueue`, `readFrames`, `finish` |
| Struct | `PascalCase`, dùng kèm `struct` | `struct Conn`, `struct Pending` |
| Macro, hằng, enum | `UPPER_SNAKE_CASE` | `FRAME_MAX_PAYLOAD`, `CONN_CLOSE_NOW`, `MSG_PING` |

- Tài liệu của hàm public nằm ở file `.h`. Comment trong `.c` giải thích **vì sao**, không kể lại code.
- Hàm có thể lỗi trả `-1` (hoặc `NULL`). Kết quả nhiều nghĩa thì dùng macro có tên (`FRAME_OK` / `FRAME_NEED_MORE` / `FRAME_BAD`).
- Socket non-blocking: `EINTR` thì thử lại, `EAGAIN` thì chờ poller, lỗi khác thì đánh dấu đóng.
- Ai cấp phát thì có hàm giải phóng tương ứng (`connNew`/`connFree`, `streamInit`/`streamFree`). Con trỏ mượn như `Frame.payload` chỉ dùng được tới khi bộ đệm bị `streamConsume`.
- Số nguyên trên đường truyền luôn đọc/ghi từng byte, không ép kiểu con trỏ.

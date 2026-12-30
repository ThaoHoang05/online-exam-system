# Tài liệu nguồn để viết báo cáo: Hệ thống thi trắc nghiệm trực tuyến (ChiiExam)

Nhóm 12, môn Lập trình mạng. Viết theo code ngày 30/12/2026: commit `b64c00b` cộng phần mã hóa kết quả thi (mục 7.12).

**Cách dùng.** Mỗi mục ứng với một phần của báo cáo (xem dàn ý ở [mục 14](#14-dàn-ý-báo-cáo-gợi-ý)). Vị trí code ghi dạng `file:dòng` tính từ gốc repo. Sơ đồ viết bằng Mermaid, dán vào <https://mermaid.live> để xuất ảnh.

**Quy tắc khi dùng tài liệu này để sinh báo cáo:**

- Chỉ dùng số liệu có trong tài liệu. Chỗ ghi *chưa đo* hoặc *chưa làm* thì báo cáo cũng phải ghi như vậy.
- Khi tài liệu cũ trong repo khác với tài liệu này, xem [mục 12](#12-chỗ-tài-liệu-cũ-lệch-với-code). Tài liệu này theo code.
- Chỗ có dấu `[ĐIỀN]` là thông tin không có trong repo, nhóm phải tự điền.

## Mục lục

1. [Tóm tắt](#1-tóm-tắt)
2. [Bài toán và phạm vi](#2-bài-toán-và-phạm-vi)
3. [Kiến trúc](#3-kiến-trúc)
4. [Giao thức tầng ứng dụng](#4-giao-thức-tầng-ứng-dụng)
5. [Gateway: các kỹ thuật lập trình mạng](#5-gateway-các-kỹ-thuật-lập-trình-mạng)
6. [Chức năng: mô tả, vị trí code, người làm](#6-chức-năng-mô-tả-vị-trí-code-người-làm)
7. [Luồng xử lý](#7-luồng-xử-lý)
8. [Cơ sở dữ liệu](#8-cơ-sở-dữ-liệu)
9. [Bảo mật và toàn vẹn](#9-bảo-mật-và-toàn-vẹn)
10. [Kiểm thử và số đo](#10-kiểm-thử-và-số-đo)
11. [Hạn chế và việc chưa làm](#11-hạn-chế-và-việc-chưa-làm)
12. [Chỗ tài liệu cũ lệch với code](#12-chỗ-tài-liệu-cũ-lệch-với-code)
13. [Phân công và đóng góp](#13-phân-công-và-đóng-góp)
14. [Dàn ý báo cáo gợi ý](#14-dàn-ý-báo-cáo-gợi-ý)
15. [Câu hỏi bảo vệ thường gặp](#15-câu-hỏi-bảo-vệ-thường-gặp)

---

## 1. Tóm tắt

Hệ thống cho phép giảng viên tổ chức thi trắc nghiệm trên mạng. Mỗi thí sinh nhận một đề riêng rút ngẫu nhiên từ ngân hàng câu hỏi, làm bài trong app desktop, máy chủ giữ đồng hồ và tự chấm. Thiết kế cho tối đa 5 phòng × 50 thí sinh cùng lúc.

Hệ thống có bốn thành phần: app Electron, gateway viết bằng C, backend Node.js và PostgreSQL. App nói chuyện với gateway qua **TCP socket với giao thức nhị phân tự thiết kế**, không dùng HTTP hay WebSocket. Phần trọng tâm của môn học nằm ở gateway: một luồng, socket không chặn, `poll()`, tự cắt frame trên luồng byte TCP, có backpressure, timeout nhiều lớp và chịu được backend khởi động lại. Mỗi gói tin có mã băm SHA-256 để kiểm tra toàn vẹn, và kết quả thi được mã hóa AES-256-GCM khi lưu.

| Thông tin | Giá trị |
|---|---|
| Tên đề tài | Hệ thống thi trắc nghiệm trực tuyến |
| Tên app | ChiiExam |
| Lớp, giảng viên hướng dẫn, học kỳ | `[ĐIỀN]` |
| Thành viên | Thảo, Nhi, Ngân; họ tên đầy đủ và MSSV: `[ĐIỀN]` |
| Thời gian làm theo git | 11/11/2026 → 30/12/2026 |
| Tổng commit | 121, trong đó 75 commit thường và 46 commit merge (tính tới `b64c00b`) |

## 2. Bài toán và phạm vi

### 2.1 Vấn đề cần giải quyết

| Vấn đề khi thi qua mạng | Cách hệ thống xử lý |
|---|---|
| Mất mạng giữa giờ làm mất bài | Đáp án lưu từng câu trên máy chủ. App giữ lần lưu chưa gửi được và gửi lại mỗi 3 giây. Nối lại thì vào đúng bài |
| Thí sinh chỉnh giờ máy để có thêm thời gian | Giờ kết thúc do máy chủ quyết định, app chỉ hiển thị |
| Thí sinh chép bài nhau | Đề riêng từng người: rút câu ngẫu nhiên, xáo câu và xáo lựa chọn |
| Xem trộm đáp án qua gói tin | Đề gửi xuống không chứa đáp án đúng |
| Lộ điểm khi CSDL bị sao chép | Kết quả thi mã hóa trong CSDL, chỉ thí sinh đó, giảng viên chủ phòng và admin xem được qua app |
| Đăng nhập hộ trên hai máy | Mỗi tài khoản một phiên, đăng nhập mới đẩy máy cũ ra |
| Nhiều người gửi cùng lúc | `poll()` phục vụ mọi kết nối, mỗi client tối đa 8 yêu cầu đang chờ |

### 2.2 Ba vai trò

| Vai trò | Làm được gì |
|---|---|
| **Thí sinh** (STUDENT) | Xem phòng mình được thêm vào, thi, xem kết quả, luyện tập, xem thống kê cá nhân |
| **Giảng viên** (TEACHER) | Quản lý câu hỏi của mình, tạo và giám sát phòng của mình, xem điểm và thống kê phòng, xuất CSV |
| **Quản trị viên** (ADMIN) | Quản lý tài khoản, danh mục môn học, kiểm duyệt câu hỏi, mọi phòng thi, log, cấu hình |

### 2.3 Quy tắc nghiệp vụ nhóm đã chốt

1. Không có tự đăng ký. Admin cấp tài khoản: nhập CSV cho thí sinh, tạo từng giảng viên.
2. Thí sinh không vào phòng bằng mã. Giảng viên thêm theo MSSV, gõ tay hoặc từ file Excel.
3. Một thí sinh chỉ ở một phòng thi tại một thời điểm.
4. Toàn hệ thống tối đa 5 phòng giao giờ nhau, tính cả 30 phút đệm sau mỗi ca. Mỗi phòng tối đa 50 thí sinh, mỗi đợt tối đa 250.
5. Đáp án chỉ gửi lên máy chủ khi bấm **Lưu đáp án**, không tự lưu khi chọn.
6. Phòng tự mở theo lịch. Đề được sinh trước giờ thi 5–15 phút.
7. Thí sinh bị bớt sau khi sinh đề thì không thêm lại được vào phòng đó.
8. Phòng đang tạm dừng mà tới giờ đóng thì tự kết thúc và chấm phần đã lưu.
9. Câu nhiều đáp án chỉ đúng khi chọn đúng và đủ, không có điểm từng phần.
10. Admin được tạo và sửa phòng thi.
11. Kết quả thi chỉ chính thí sinh, giảng viên chủ phòng và admin xem được, và phải mã hóa khi lưu.

## 3. Kiến trúc

### 3.1 Sơ đồ tổng thể

```mermaid
flowchart LR
  subgraph PC["Máy người dùng"]
    UI["Giao diện Next.js / React<br/>(renderer)"]
    MAIN["Electron main<br/>GatewayClient, giữ token"]
    UI <-->|"IPC nội bộ<br/>window.examAPI"| MAIN
  end
  subgraph SV["Máy chủ Linux"]
    GW["Gateway C<br/>1 luồng, poll, cổng 5500"]
    BE["Backend Node.js<br/>nghiệp vụ, phân quyền, lịch phòng"]
    DB[("PostgreSQL")]
    GW <-->|"Unix socket<br/>/tmp/exam-backend.sock"| BE
    BE <-->|"SQL, thư viện pg"| DB
  end
  MAIN <-->|"TCP, frame nhị phân<br/>+ SHA-256"| GW
```

### 3.2 Vì sao chia như vậy

| Quyết định | Lý do |
|---|---|
| Tách gateway khỏi backend | Gateway chỉ lo kết nối, không biết nghiệp vụ. Backend sập hay khởi động lại thì client vẫn giữ được kết nối TCP |
| Gateway viết bằng C | Dùng trực tiếp socket API, `poll`, tùy chọn TCP: đúng trọng tâm môn học |
| Backend viết bằng Node.js | Nghiệp vụ nhiều SQL và JSON, viết nhanh hơn C |
| Unix socket giữa gateway và backend | Cùng máy nên không cần TCP. Lấy được UID của tiến trình bên kia (`SO_PEERCRED`) để từ chối tiến trình lạ |
| `poll` thay vì mỗi client một luồng | Trạng thái nằm trong một luồng nên không cần khóa. Với 300 kết nối thì chi phí duyệt fd nhỏ (số đo ở mục 10.3) |
| `poll` thay vì `epoll` | `epoll` chỉ hơn rõ khi có hàng chục nghìn fd. `poll` đơn giản hơn và chạy trên mọi hệ POSIX |
| App desktop Electron | Trình duyệt không mở được TCP socket thô |

### 3.3 Công nghệ

| Phần | Công nghệ | Phiên bản |
|---|---|---|
| Giao diện | Next.js, React, TypeScript, Tailwind CSS | 16.4.6, 19.3.0, 5.x, 4.3.3 |
| Vỏ desktop | Electron | 45.x |
| Gateway | C, socket POSIX, OpenSSL (`EVP_sha256`) | GCC 15.2 trên máy phát triển |
| Backend | Node.js, chỉ hai thư viện: `pg`, `bcrypt` | Node ≥ 20.12, đã chạy với 22.22 |
| CSDL | PostgreSQL trên máy, Docker hoặc Supabase | Docker dùng `postgres:17-alpine` |
| Kiểm thử | `node:test`, Python 3, ASan/UBSan | |

### 3.4 Quy mô mã nguồn

Số dòng của file mã, không tính thư viện, tài liệu và dữ liệu câu hỏi.

| Phần | Số dòng |
|---|---:|
| `gateway/src` | 1.902 |
| `gateway/test` | 1.047 |
| `backend` (không tính test) | 6.368 |
| `backend/test` | 2.378 |
| `frontend/electron` | 985 |
| `frontend/src` | 16.671 |

### 3.5 Bản đồ thư mục

| Đường dẫn | Nội dung |
|---|---|
| `gateway/src/server.c` | `main`, vòng lặp sự kiện |
| `gateway/src/clients.c` | Nhận kết nối, đọc và cắt frame, giới hạn, timeout phía client |
| `gateway/src/backend.c`, `pending.c` | Đường nối sang backend, bảng yêu cầu đang chờ |
| `gateway/src/conn.c`, `stream.c` | Hàng đợi ghi, bộ đệm đọc |
| `gateway/src/frame.c` | Đóng và mở frame, SHA-256 |
| `gateway/src/poller.c`, `tcpopt.c`, `log.c`, `clock.c` | Bọc `poll`, tùy chọn TCP, log, đồng hồ |
| `backend/backend.js` | Nghe Unix socket, xếp hàng yêu cầu theo kết nối |
| `backend/auth/` | Đăng nhập, phiên, ma trận quyền, kiểm tra phạm vi |
| `backend/rooms.js`, `room-scheduler.js`, `attempt-expiry-worker.js` | Phòng thi, tự mở phòng, tự nộp |
| `backend/attempts.js`, `practice.js`, `grading.js` | Bài thi, luyện tập, chấm |
| `backend/result-crypto.js` | Mã hóa và giải mã kết quả thi |
| `backend/catalog.js`, `questions.js`, `question-selector.js` | Danh mục, câu hỏi, rút đề |
| `backend/accounts.js`, `logs.js`, `settings.js`, `stats.js` | Tài khoản, log, cấu hình, thống kê |
| `frontend/electron/gatewayClient.cjs` | Client TCP: nối lại, resume, PING, đồng bộ giờ |
| `frontend/src/lib/` | Hàm gọi máy chủ cho giao diện |
| `frontend/src/features/{student,teacher,admin}/` | Màn hình theo vai trò |
| `database/new_migrations/`, `database/seed/` | Tạo bảng, dữ liệu mẫu |

## 4. Giao thức tầng ứng dụng

### 4.1 Vì sao phải có frame

TCP là luồng byte, không giữ ranh giới thông điệp. Một lần `recv()` có thể trả nửa thông điệp (gói tách) hoặc ba thông điệp liền nhau (gói dính). Vì vậy mỗi thông điệp có phần đầu ghi độ dài để bên nhận biết cắt ở đâu.

### 4.2 Khung

```
 0         4      5          9           41
 +---------+------+----------+-----------+----------------------+
 | length  | type | corrId   | SHA-256   | payload (JSON UTF-8) |
 | 4 byte  | 1    | 4 byte   | 32 byte   | length - 37 byte     |
 +---------+------+----------+-----------+----------------------+
```

| Trường | Ý nghĩa |
|---|---|
| `length` | Số byte đứng sau trường này: 37 + độ dài payload. Big-endian |
| `type` | Loại thông điệp. Yêu cầu nghiệp vụ là số chẵn, trả lời thành công là số đó + 1 |
| `corrId` | Client tự đánh số, câu trả lời mang lại đúng số này. Nhờ vậy một kết nối gửi được nhiều yêu cầu mà không nhầm. Tin đẩy từ máy chủ có `corrId = 0` |
| `SHA-256` | Băm của 9 byte đầu nối với payload. Lệch thì đóng kết nối |
| `payload` | JSON, tối đa 1 MB phía client, 16 MB trên đường gateway ↔ backend |

Vị trí code: C ở `gateway/src/frame.c:39` (`frameParseLimit`), JavaScript ở `backend/frame.js:89` (`encodeFrame`). Electron và backend dùng chung file JavaScript, nên hai đầu không thể lệch định dạng.

**Ví dụ PING:** payload `{}` dài 2 byte, `length` = 39, cả frame dài 43 byte: `00 00 00 27 | 03 | 00 00 00 01 | <32 byte băm> | 7B 7D`.

`frameParse` trả một trong bốn kết quả:

| Kết quả | Gateway làm gì |
|---|---|
| `FRAME_OK` | Xử lý, rồi thử cắt frame kế tiếp trong bộ đệm |
| `FRAME_NEED_MORE` | Chờ thêm byte |
| `FRAME_BAD` | Độ dài vô lý, đóng kết nối vì không còn biết ranh giới ở đâu |
| `FRAME_BAD_HASH` | Gói bị sửa hoặc hỏng, ghi log `SECURITY` rồi đóng |

### 4.3 Bảng thông điệp

| Mã yêu cầu | Tên | Ai xử lý | Dùng để |
|---|---|---|---|
| `0x01` | HELLO | Gateway | Bắt tay, nhận giờ máy chủ và `connId` |
| `0x03` | PING | Gateway | Heartbeat, đồng bộ giờ |
| `0x05` | ECHO | Backend | Thông điệp thử |
| `0x07` | BYE | Gateway | Đóng êm sau khi trả lời hết yêu cầu trước đó |
| `0x09` | NOTICE | Backend đẩy xuống | Thông báo không cần client hỏi |
| `0x10` `0x12` `0x14` `0x16` | AUTH_LOGIN, LOGOUT, CHANGE_PW, RESUME | Backend | Đăng nhập, đăng xuất, đổi mật khẩu, vào lại phiên cũ |
| `0x20`–`0x28` | ACCOUNT_LIST, CREATE_TEACHER, IMPORT_STUDENTS, UPDATE, RESET_PW | Backend | Quản lý tài khoản |
| `0x2A` | LOG_QUERY | Backend | Xem log |
| `0x2C` `0x2E` | CONFIG_GET, CONFIG_SET | Backend | Cấu hình |
| `0x30` `0x32` | CATALOG_LIST, CATALOG_MANAGE | Backend | Cây môn, chương, chủ đề |
| `0x34`–`0x3C` | QUESTION_LIST, CREATE, UPDATE, VISIBILITY, DELETE | Backend | Ngân hàng câu hỏi |
| `0x3E` | MATRIX_CHECK | Backend | Kiểm tra đủ câu theo ma trận |
| `0x40`–`0x48` | ROOM_LIST, DETAIL, CREATE, UPDATE, DELETE | Backend | Phòng thi |
| `0x4A` `0x4C` | ROOM_ROSTER_ADD, ROSTER_REMOVE | Backend | Thêm, bớt thí sinh |
| `0x4E` | ROOM_STATUS_CHANGE | Backend | Tạm dừng, tiếp tục, kết thúc, đóng khẩn cấp |
| `0x50`–`0x52` | IPC_SEND, IPC_CONN_OPEN, IPC_CONN_CLOSE | Gateway ↔ backend | Client gửi mã dải `0x50`–`0x5F` bị từ chối `FORBIDDEN_TYPE` |
| `0x60`–`0x68` | ATTEMPT_START, STATE, SAVE_ANSWER, SUBMIT, RESULT | Backend | Làm bài thi |
| `0x6A` | ROOM_ROSTER_CHECK | Backend | Kiểm tra MSSV ngay lúc nhập |
| `0x70`–`0x78` | PRACTICE_OVERVIEW, START, GET, SAVE_ANSWER, SUBMIT | Backend | Luyện tập |
| `0x7A` `0x7C` | STATS_STUDENT, STATS_ROOM | Backend | Thống kê |
| `0x7F` | ERROR | Cả hai | `{"code":"...", ...}` |

Payload từng lệnh: `gateway/README.md` mục 4. Thêm lệnh nghiệp vụ mới **không phải sửa gateway**, vì gateway chỉ xét dải mã.

### 4.4 Tin đẩy NOTICE

| `kind` | Khi nào | App làm gì |
|---|---|---|
| `SESSION_REVOKED` | Đăng nhập nơi khác, đổi mật khẩu, bị khóa, đổi vai trò, hết hạn | Xóa token, về màn đăng nhập |
| `ROOM_CREATED`, `ROOM_UPDATED`, `ROOM_DELETED` | Phòng thay đổi | Tải lại danh sách |
| `ROOM_ROSTER_CHANGED` | Thêm, bớt thí sinh | Tải lại phòng |
| `ROOM_STATUS_CHANGED` | Phòng mở, dừng, tiếp tục, kết thúc | Màn thi khóa, mở lại hoặc chuyển sang kết quả |
| `ROOM_PREPARE_FAILED` | Tới giờ sinh đề mà ngân hàng thiếu câu | Chỉ báo cho chủ phòng, một lần |

### 4.5 Mã lỗi chính

| Nhóm | Mã |
|---|---|
| Gateway trả | `SERVICE_UNAVAILABLE`, `TIMEOUT`, `BUSY`, `FORBIDDEN_TYPE` |
| Phiên | `UNAUTHENTICATED`, `SESSION_EXPIRED`, `SESSION_REVOKED`, `PASSWORD_CHANGE_REQUIRED`, `INVALID_CREDENTIALS`, `TEMP_LOCKED`, `ACCOUNT_LOCKED` |
| Quyền và dữ liệu | `FORBIDDEN`, `NOT_FOUND`, `BAD_REQUEST`, `DUPLICATE`, `OUT_OF_RANGE`, `INSUFFICIENT_QUESTIONS` |
| Phòng thi | `ROOM_CAPACITY_EXCEEDED`, `STUDENT_SCHEDULE_CONFLICT`, `INVALID_STUDENTS`, `STUDENT_REMOVED_AFTER_DRAW`, `ROOM_NOT_WAITING`, `ROOM_NOT_RUNNING`, `MATRIX_ALREADY_DRAWN` |
| Bài thi | `ATTEMPT_NOT_IN_PROGRESS`, `ATTEMPT_TIME_EXPIRED`, `RESULT_NOT_AVAILABLE`, `RESULT_UNREADABLE` (sai khóa hoặc dữ liệu bị sửa) |

## 5. Gateway: các kỹ thuật lập trình mạng

Người làm: **Thảo** (toàn bộ `gateway/src`).

### 5.1 Vòng lặp sự kiện

`gateway/src/server.c:111`

```mermaid
flowchart TD
  A["poll chờ sự kiện, tối đa tới mốc quét kế tiếp (1 s)"] --> B{"fd nào sẵn sàng?"}
  B -->|"socket lắng nghe"| C["clientsAccept: nhận hết kết nối đang chờ"]
  B -->|"signalfd"| D["SIGINT / SIGTERM: dừng vòng lặp"]
  B -->|"socket backend"| E["backendOnEvent: đọc trả lời, trả về đúng client"]
  B -->|"socket client"| F["clientOnEvent: đọc, cắt frame, chuyển tiếp"]
  C --> G
  E --> G
  F --> G{"đã tới mốc quét?"}
  G -->|"có"| H["Đóng client im lặng, hủy yêu cầu quá giờ, thử nối lại backend"]
  G -->|"chưa"| I
  H --> I["Cuối vòng: ghi nốt hàng đợi, giải phóng kết nối đã đánh dấu đóng"]
  I --> A
```

### 5.2 Các kỹ thuật và hằng số

| Kỹ thuật | Vấn đề giải quyết | Cách làm | Vị trí |
|---|---|---|---|
| **Ghép kênh bằng `poll`** | Một luồng phục vụ nhiều kết nối | Mảng `pollfd` dày đặc, gỡ fd bằng cách đổi chỗ với phần tử cuối | `poller.c:62` |
| **Socket không chặn** | Một client chậm làm treo cả server | `accept4` với `SOCK_NONBLOCK`, đọc và ghi lặp tới `EAGAIN` | `clients.c:79`, `clients.c:200` |
| **Cắt frame trên luồng** | Gói dính, gói tách | Bộ đệm riêng cho từng client, 4 KB rồi gấp đôi khi cần | `clients.c:173`, `stream.c:21` |
| **Hàng đợi ghi** | `send()` chỉ ghi được một phần | Gửi thử ngay, phần còn lại vào hàng đợi. Chỉ đăng ký `POLLOUT` khi hàng đợi còn dữ liệu, nếu không CPU chạy 100% | `conn.c:42`, `conn.c:92`, `conn.c:111` |
| **Backpressure** | Client gửi nhanh hơn backend xử lý | Tối đa 8 yêu cầu chưa trả lời mỗi client. Đủ 8 thì ngừng đọc socket, TCP tự làm chậm bên gửi | `clients.c:173`, `gateway.h:17` |
| **Chặn client không đọc** | Hàng đợi ghi phình bộ nhớ | Vượt khoảng 1 MB thì đóng | `conn.h:12` |
| **Heartbeat** | Kết nối chết mà không có FIN | App PING mỗi 10 s. Im lặng quá 30 s thì gateway đóng | `clients.c:248` |
| **Chống gửi nhỏ giọt** | Client gửi nửa frame rồi giữ chỗ | Frame dở quá 10 s thì đóng | `clients.c:248` |
| **TCP keepalive, `TCP_USER_TIMEOUT`** | Rút dây mạng | Dò sau 10 s im lặng, mỗi 5 s, 3 lần; dữ liệu không được ACK trong 30 s thì `ETIMEDOUT` | `tcpopt.c:16` |
| **`TCP_NODELAY`** | Thuật toán Nagle làm trễ gói nhỏ | Tắt Nagle | `tcpopt.c:16` |
| **Giới hạn kết nối** | Quá tải, một máy chiếm hết chỗ | 300 kết nối, 10 mỗi IP (đổi bằng `-i`) | `clients.c:63`, `gateway.h:16` |
| **Danh tính `connId`** | fd được hệ điều hành cấp lại cho client khác | `connId` tăng dần, không dùng lại. Trả lời trễ không thể tới nhầm người | `clients.c:29` |
| **Ghép trả lời bằng `ipcId`** | Mọi client dùng chung một đường sang backend | `ipcId = (thế hệ << 12) \| ô`, 4096 ô. Ô dùng lại thì thế hệ khác, trả lời muộn bị bỏ | `pending.c:16`, `pending.c:29` |
| **Timeout yêu cầu** | Backend treo | 5 s, riêng nhập tài khoản 60 s vì phải băm tới 1000 mật khẩu | `gateway.h:18`, `backend.c:254` |
| **Tự nối lại backend** | Backend khởi động lại | Thử mỗi 1 s. Nối xong gửi lại `IPC_CONN_OPEN` cho mọi client đang mở | `backend.c:75` |
| **Kiểm tra bên kia Unix socket** | Tiến trình khác giả làm backend | `SO_PEERCRED`, so UID | `backend.c:75` |
| **Đóng ở cuối vòng** | Dùng con trỏ đã giải phóng, đóng fd hai lần | Chỉ đánh dấu, cuối vòng mới `close` và `free` | `conn.c:26`, `clients.c:263` |
| **Tín hiệu qua `signalfd`** | Tín hiệu chen giữa chừng làm hỏng trạng thái | Đọc tín hiệu như một fd thường | `server.c:70` |
| **Gửi 3 mảnh không copy** | Sao chép payload tới 1 MB chỉ để bọc thêm `connId` | `connSendFrame3` ghép `{"connId":N,"body":` + payload + `}` | `backend.c:225` |

### 5.3 Đường đi của một yêu cầu

```mermaid
sequenceDiagram
  participant C as App
  participant G as Gateway
  participant P as Bảng pending
  participant B as Backend
  C->>G: frame(type=0x64, corrId=17, payload)
  G->>G: đủ byte? SHA-256 đúng? còn dưới 8 yêu cầu chờ?
  G->>P: cấp ô, ghi connId, corrId=17, hạn 5 s
  P-->>G: ipcId
  G->>B: frame(0x64, corrId=ipcId, connId + body)
  B->>B: kiểm tra phiên, quyền, xử lý, COMMIT
  B-->>G: frame(0x65, corrId=ipcId, kết quả)
  G->>P: tra ipcId, giải phóng ô
  G-->>C: frame(0x65, corrId=17, kết quả)
```

Code: `clients.c:200` → `clients.c:173` → `clients.c:134` → `backend.c:225`, chiều về `backend.c:185` → `backend.c:171` → `conn.c:84`.

## 6. Chức năng: mô tả, vị trí code, người làm

Ký hiệu: ✅ xong · 🟡 xong một phần · ❌ chưa làm. Cột FR là mã trong đặc tả yêu cầu. Cột người làm theo git, tên đứng trước viết phần lớn.

### 6.1 Tài khoản và phiên

| FR | Chức năng | TT | Backend | Giao diện | Người làm |
|---|---|---|---|---|---|
| FR-01 | Phân quyền theo vai trò và phạm vi sở hữu, kiểm tra ở máy chủ | ✅ | `auth/permissions.js`, `auth/registry.js:49`, `auth/scope.js` | | Thảo |
| FR-02 | Cấp tài khoản, nhập thí sinh từ CSV tối đa 1000 dòng, có xem trước | ✅ | `accounts.js:258` | `AdminUsersView.tsx` | Thảo (BE), Nhi (FE) |
| FR-03 | Đăng nhập bằng tên hoặc email, sai 5 lần trong 15 phút thì khóa 15 phút | ✅ | `auth/index.js:222` | `AuthView.tsx` | Thảo (BE), Nhi (FE) |
| FR-04 | Mỗi tài khoản một phiên | ✅ | `auth/index.js:261` | `AuthExpiredWatcher.tsx` | Thảo |
| FR-05 | Phiên hết hạn sau 30 phút, không hết khi đang thi, tự vào lại khi nối mạng | 🟡 | `auth/index.js:168`, `auth/index.js:314` | `gatewayClient.cjs` | Thảo (BE), Ngân (Electron) |
| FR-06, 07 | Đăng xuất, đổi mật khẩu | ✅ | `auth/index.js:344`, `auth/index.js:356` | `AppHeader.tsx`, `ProfileView.tsx` | Thảo (BE), Nhi (FE) |
| FR-08 | Tìm, lọc, khóa, đổi vai trò, đặt lại mật khẩu, xóa | ✅ | `accounts.js:72`, `accounts.js:172` | `AdminUsersView.tsx` | Thảo (BE), Nhi (FE) |

FR-05 là 🟡 vì các màn phòng thi hỏi máy chủ mỗi 2 giây, và mỗi lần hỏi đều gia hạn phiên. Mở sẵn những màn này thì phiên không tự hết.

### 6.2 Ngân hàng câu hỏi và luyện tập

| FR | Chức năng | TT | Backend | Giao diện | Người làm |
|---|---|---|---|---|---|
| FR-09 | Cây Môn → Chương → Chủ đề, không cho trùng tên, không xóa mục đang dùng | ✅ | `catalog.js:42`, `catalog.js:271` | `AdminCatalogView.tsx`, `SubjectEditModal.tsx` | Nhi |
| FR-10 | Thêm câu hỏi: một hoặc nhiều đáp án, 2–6 lựa chọn, có khối code | ✅ | `questions.js:226` | `TeacherTopicQuestionsView.tsx` | Nhi |
| | Nhập câu hỏi từ Word, PDF, text; tự nhận đáp án in đậm, gạch chân, tô màu | ✅ | `questions.js:226` | `questionDocParser.ts`, `QuestionImportModal.tsx` | Nhi, Thảo sửa lỗi |
| FR-11 | Sửa câu đã thi thì tạo phiên bản mới, xóa câu đã thi bị từ chối | ✅ | `questions.js:270`, `questions.js:350` | `TeacherTopicQuestionsView.tsx` | Nhi |
| FR-12 | Tìm, lọc, phân trang 20 dòng | ✅ | `questions.js:178` | như trên | Nhi |
| FR-13 | Kiểm tra đủ câu theo ô chủ đề × mức độ | ✅ | `question-selector.js:62` | `TeacherRoomForm.tsx` | Nhi |
| FR-14, 15, 16 | Luyện tập: chọn chủ đề, làm không tính giờ, xem đáp án và giải thích, lịch sử | ✅ | `practice.js:82`, `practice.js:149`, `practice.js:176` | `PracticeWorkspace.tsx`, `PracticeResultView.tsx`, `SubjectDetailView.tsx` | Thảo (BE, nối FE), Nhi (giao diện gốc) |

### 6.3 Phòng thi

| FR | Chức năng | TT | Backend | Giao diện | Người làm |
|---|---|---|---|---|---|
| FR-17 | Tạo phòng, tự chia thí sinh thành nhiều phòng nếu vượt sức chứa | ✅ | `rooms.js:579` | `TeacherRoomForm.tsx` | Ngân (BE), Nhi (FE) |
| | Chống trùng lịch: tối đa 5 phòng giao nhau | ✅ | `rooms.js:474` | | Ngân, Nhi |
| | Chống một thí sinh ở hai phòng trùng giờ | ✅ | `rooms.js:531` | | Thảo |
| FR-18 | Sửa, xóa phòng chờ (áp dụng cho cả đợt) | ✅ | `rooms.js:726`, `rooms.js:919` | `TeacherRoomDetailView.tsx` | Ngân (BE), Nhi (FE) |
| FR-19 | Danh sách phòng tự cập nhật | ✅ | `rooms.js:110` | `RoomsGrid.tsx`, `TeacherRoomsGrid.tsx` | Ngân (BE), Nhi (FE) |
| FR-20 | Thêm thí sinh bằng MSSV hoặc Excel, báo ngay MSSV sai | ✅ | `rooms.js:1017`, `rooms.js:570` | `excelParser.ts`, `UnknownStudentsAlert.tsx` | Ngân (BE), Nhi (FE), Thảo (báo MSSV sai) |
| FR-21 | Bớt thí sinh trước giờ thi | ✅ | `rooms.js:1378` | `TeacherRoomDetailView.tsx` | Ngân (BE), Nhi (FE) |
| FR-22 | Mở phòng tự động đúng giờ | ✅ | `room-scheduler.js:262` | | Ngân |
| FR-23 | Sinh đề riêng từng thí sinh | ✅ | `room-scheduler.js:12`, `question-selector.js:115` | | Ngân (lịch), Nhi (rút câu) |
| FR-24 | Giám sát: trực tuyến, số câu đã lưu, đã nộp | ✅ | `rooms.js:192` | `TeacherRoomDetailView.tsx` | Ngân (BE), Nhi (FE) |
| FR-25 | Tạm dừng, tiếp tục | ✅ | `rooms.js:1593` | như trên | Ngân (BE), Nhi (FE) |
| | Gia hạn giờ, tự tạm dừng khi ≥ 30% mất kết nối | ❌ | | | |
| FR-26 | Kết thúc, đóng khẩn cấp bắt buộc có lý do | ✅ | `rooms.js:1593`, `rooms.js:1464` | như trên | Ngân (BE), Nhi (FE) |

### 6.4 Làm bài và chấm

| FR | Chức năng | TT | Backend | Giao diện | Người làm |
|---|---|---|---|---|---|
| FR-27 | Nhận đề, mỗi màn một câu, bảng số câu | ✅ | `attempts.js:140` | `ExamWorkspace.tsx` | Ngân (BE), Nhi (FE) |
| FR-28 | Lưu đáp án khi bấm nút, có trạng thái từng câu | ✅ | `attempts.js:253` | `ExamWorkspace.tsx` | Ngân (BE), Nhi và Thảo (FE) |
| FR-29 | Gắn cờ xem lại | ✅ | `attempts.js:253` | `ExamWorkspace.tsx` | Ngân (BE), Nhi (FE) |
| FR-30 | Đồng hồ theo giờ máy chủ | 🟡 | `attempts.js:70` | `ExamWorkspace.tsx`, `gatewayClient.cjs` | Ngân, Nhi |
| FR-31 | Mất mạng, đổi máy vẫn giữ bài | 🟡 | `attempts.js:123`, `attempts.js:218` | `ExamWorkspace.tsx`, `gatewayClient.cjs` | Ngân, Nhi, Thảo |
| FR-32 | Nộp bài, bấm hai lần chỉ tính một | ✅ | `attempts.js:412` | `ExamWorkspace.tsx` | Ngân (BE), Nhi (FE) |
| FR-33 | Tự nộp khi hết giờ | ✅ | `attempt-expiry-worker.js:73` | | Ngân, Thảo |
| FR-34 | Chấm tự động | ✅ | `attempts.js:412`, `rooms.js:1464`, `grading.js:7` | | Ngân (thi), Thảo (luyện tập) |

FR-30 là 🟡 vì đặc tả đòi cảnh báo ở 5 phút và 1 phút, giao diện hiện đổi màu một lần khi còn 2 phút. FR-31 là 🟡 vì chưa ghi log khi thí sinh đổi máy.

### 6.5 Kết quả, thống kê, quản trị

| FR | Chức năng | TT | Backend | Giao diện | Người làm |
|---|---|---|---|---|---|
| FR-35 | Thí sinh xem điểm và bài làm | 🟡 | `attempts.js:639` | `ResultView.tsx` | Ngân (BE), Nhi (FE) |
| | Mã hóa kết quả thi trong CSDL (ngoài đặc tả) | ✅ | `result-crypto.js`, `scripts/encrypt-results.js` | | Thảo |
| FR-36 | Bảng điểm của phòng | 🟡 | `rooms.js:192`, `stats.js:274` | `TeacherRoomDetailView.tsx` | Ngân, Nhi |
| FR-37 | Xuất CSV | ✅ | | `TeacherRoomDetailView.tsx` | Nhi |
| FR-38 | Biểu đồ thí sinh và phòng | ✅ | `stats.js:120`, `stats.js:274` | `StudentStatsView.tsx`, `TeacherRoomDetailView.tsx` | Nhi |
| FR-39 | Giữ nguyên bài thi khi câu gốc bị sửa | ✅ | Bản chụp trong `attempts.paper_questions`, `grading_keys` | | Nhi (bảng), Ngân |
| FR-40, 41 | Ghi và xem log | 🟡 | `audit.js:13`, `logs.js:24` | `AdminLogsView.tsx` | Thảo (BE), Nhi (FE) |
| FR-42 | Cấu hình hệ thống | 🟡 | `settings.js:52` | `AdminDashboardView.tsx` | Thảo (BE), Nhi (FE) |
| FR-43 | Server Console | ❌ | | | |

- FR-35: với bài **thi**, máy chủ trả điểm và bài đã làm nhưng chưa trả đáp án đúng và giải thích. Luyện tập thì trả đủ.
- FR-36: chưa có số lần mất kết nối.
- FR-40: chưa ghi sự kiện đổi máy và gia hạn.
- FR-42: chỉ ba khóa có tác dụng thật là `session_idle_minutes`, `max_failed_logins`, `practice_enabled`. Các khóa về phòng thi lưu được nhưng `rooms.js` đang dùng hằng số viết cứng.

### 6.6 Ma trận phân quyền trong code

`backend/auth/permissions.js`

| Thao tác | Admin | Giảng viên | Thí sinh |
|---|---|---|---|
| Quản lý tài khoản, xem log, cấu hình | Có | Không | Không |
| Quản lý danh mục | Mục chưa dùng | Không | Không |
| Thêm câu hỏi | Không | Có | Không |
| Sửa câu hỏi | Không | Câu của mình | Không |
| Ẩn câu hỏi | Tất cả | Câu của mình | Không |
| Xóa câu hỏi | Câu chưa dùng | Câu của mình, chưa dùng | Không |
| Xem ngân hàng kèm đáp án | Có | Có | Không |
| Tạo, sửa, điều khiển phòng | Tất cả | Phòng của mình | Không |
| Danh sách phòng | Tất cả | Phòng của mình | Phòng được thêm vào |
| Làm bài thi | Không | Không | Bài của mình |
| Luyện tập | Không | Có | Có |
| Xem kết quả, thống kê | Tất cả | Phòng của mình | Của mình |

## 7. Luồng xử lý

### 7.1 Kết nối và đăng nhập

```mermaid
sequenceDiagram
  actor U as Người dùng
  participant E as Electron main
  participant G as Gateway
  participant B as Backend
  participant D as PostgreSQL
  E->>G: TCP connect
  G->>B: IPC_CONN_OPEN(connId, ip)
  E->>G: HELLO
  G-->>E: HELLO_OK(serverNow, connId)
  U->>E: tên đăng nhập, mật khẩu
  E->>G: AUTH_LOGIN
  G->>B: chuyển tiếp
  B->>D: đọc users
  B->>B: bcrypt.compare
  B->>D: khóa dòng users, thu hồi phiên cũ, tạo phiên mới (lưu SHA-256 của token)
  opt đang đăng nhập ở máy khác
    B-->>G: đẩy NOTICE SESSION_REVOKED tới máy cũ
  end
  B-->>G: AUTH_LOGIN_OK(token, user)
  G-->>E: AUTH_LOGIN_OK
  E->>E: giữ token, không đưa ra giao diện
  E-->>U: vào trang chủ theo vai trò
```

Điểm đáng nói:

- Sai tên và sai mật khẩu báo cùng một lỗi. Khi tên không tồn tại, máy chủ vẫn so với một hash giả để thời gian trả lời giống nhau.
- Khóa dòng `users` nên 20 lần thử sai song song không lọt qua giới hạn 5 lần. Có test cho trường hợp này.
- Mật khẩu tạm: `mustChangePassword = true`, mọi lệnh khác bị chặn tới khi đổi.

### 7.2 Mất mạng và nối lại

```mermaid
sequenceDiagram
  participant UI as Màn làm bài
  participant E as Electron main
  participant G as Gateway
  participant B as Backend
  Note over E,G: mất mạng
  E-->>UI: CONNECTION_DOWN, hiện dải báo mất kết nối
  UI->>UI: vẫn chọn đáp án được, giữ lần lưu chưa gửi
  loop chờ 0,5 s rồi gấp đôi, tối đa 5 s
    E->>G: TCP connect
  end
  E->>G: HELLO
  G-->>E: HELLO_OK
  E->>G: AUTH_RESUME(token)
  G->>B: chuyển tiếp
  B-->>E: AUTH_RESUME_OK
  E-->>UI: CONNECTION_UP
  UI->>B: ATTEMPT_STATE, lấy lại giờ còn lại
  UI->>B: gửi lại các lần lưu bị lỗi, giữ nguyên seq
```

Khi **chỉ backend** khởi động lại, TCP giữa app và gateway không đứt. App gửi lệnh sẽ nhận `UNAUTHENTICATED`, tự `AUTH_RESUME` trên chính kết nối đó rồi gửi lại lệnh (`gatewayClient.cjs`, `sendRequest`).

### 7.3 Tạo phòng thi

```mermaid
flowchart TD
  A["Giảng viên nhập cấu hình, ma trận đề, danh sách MSSV"] --> B{"ROOM_ROSTER_CHECK<br/>MSSV có thật?"}
  B -->|"sai"| B1["Hiện ngay các MSSV sai"]
  B -->|"đúng"| C["ROOM_CREATE"]
  C --> D["Kiểm tra dữ liệu: giờ mở ở tương lai, 5–180 phút,<br/>tối đa 50 mỗi phòng, 250 mỗi đợt"]
  D --> E["Lấy khóa lịch chung (advisory lock)"]
  E --> F{"Ngân hàng đủ câu?"}
  F -->|"thiếu"| X["Từ chối, báo ô nào thiếu bao nhiêu"]
  F -->|"đủ"| G{"Thí sinh trùng giờ ở phòng khác?"}
  G -->|"có"| Y["STUDENT_SCHEDULE_CONFLICT kèm MSSV"]
  G -->|"không"| H{"Quá 5 phòng giao nhau?"}
  H -->|"có"| Z["ROOM_CAPACITY_EXCEEDED"]
  H -->|"không"| I["Tạo 1–5 phòng, chia thí sinh, COMMIT"]
  I --> J["Ghi log, đẩy ROOM_CREATED"]
```

**Thuật toán kiểm tra lịch** (`rooms.js:474`): mỗi phòng là khoảng `[giờ mở, giờ đóng + 30 phút)`. Tạo sự kiện +1 ở đầu và −1 ở cuối, sắp theo thời gian, cộng dồn và lấy giá trị lớn nhất. Vượt 5 thì từ chối. Độ phức tạp O(n log n). Khi trùng thời điểm, sự kiện −1 xử lý trước nên hai ca nối đuôi nhau hợp lệ.

**Vì sao cần khóa lịch chung:** hai giảng viên tạo phòng cùng lúc có thể cùng thấy "còn chỗ" rồi cùng ghi. `pg_advisory_xact_lock` bắt người sau chờ người trước COMMIT.

### 7.4 Sinh đề và mở phòng

Bộ hẹn giờ chạy mỗi giây (`room-scheduler.js:262`).

```mermaid
sequenceDiagram
  participant S as Scheduler (mỗi 1 s)
  participant D as PostgreSQL
  participant T as Giảng viên
  participant H as Thí sinh
  S->>D: tìm phòng WAITING đã tới giờ sinh đề
  loop mỗi thí sinh chưa có đề
    S->>D: rút câu theo ma trận, xáo câu và lựa chọn
    S->>D: tạo attempt READY, chụp lại đề và đáp án
  end
  alt thiếu câu hỏi
    S-->>T: NOTICE ROOM_PREPARE_FAILED (một lần)
    Note over S: thử lại ở nhịp sau
  else đủ câu và đã tới giờ thi
    S->>D: phòng RUNNING, mọi bài IN_PROGRESS cùng lúc
    S-->>H: NOTICE ROOM_STATUS_CHANGED
  end
```

- Sinh trước 5–15 phút để lúc mở phòng máy chủ không phải rút 250 đề cùng lúc.
- Đề đã sinh không bao giờ rút lại. Sửa ma trận sau đó bị từ chối `MATRIX_ALREADY_DRAWN`.
- Giờ kết thúc của mỗi bài = min(giờ mở + thời lượng, giờ đóng phòng). Thí sinh vào muộn không được bù giờ.
- Câu hỏi được đánh dấu `used_in_exam` trong cùng transaction, nên không thể bị xóa đúng lúc đang đưa vào đề.

### 7.5 Làm bài và lưu đáp án

```mermaid
sequenceDiagram
  actor S as Thí sinh
  participant UI as ExamWorkspace
  participant B as Backend
  participant D as PostgreSQL
  S->>UI: mở phòng đang thi
  UI->>B: ATTEMPT_START(roomId)
  B-->>UI: đề không có đáp án, đáp án đã lưu, giờ kết thúc
  S->>UI: chọn A, đổi sang B
  Note over UI: chưa gửi gì, hiện "Chưa lưu đáp án"
  S->>UI: bấm Lưu đáp án
  UI->>B: ATTEMPT_SAVE_ANSWER(câu, lựa chọn, seq = 3)
  B->>D: khóa phòng, khóa bài, kiểm tra còn giờ
  B->>D: ghi nếu seq lớn hơn bản đã lưu
  D-->>B: COMMIT
  B-->>UI: saved
  Note over UI: chỉ lúc này mới hiện "Đã lưu"
```

**Vai trò của `seq`:** app tăng `seq` sau mỗi lần lưu một câu. Nếu gói cũ bị gửi lại và tới sau gói mới, máy chủ thấy `seq` nhỏ hơn hoặc bằng bản đã lưu thì bỏ qua. Nhờ vậy gửi lại bao nhiêu lần cũng an toàn.

Màn làm bài phân biệt hai loại lỗi: lỗi tạm thời (mất mạng, phòng đang dừng) thì tự gửi lại mỗi 3 giây; lỗi hẳn (hết giờ, bài đã nộp) thì báo và không gửi lại.

### 7.6 Nộp bài, tự nộp và chấm

```mermaid
flowchart TD
  A["Thí sinh bấm Nộp"] --> L["Khóa phòng rồi khóa bài"]
  B["Hết giờ: worker mỗi 1 s"] --> L
  C["Giảng viên kết thúc hoặc đóng khẩn cấp"] --> L
  L --> D{"Bài còn IN_PROGRESS?"}
  D -->|"không"| E["Không chấm lại, giữ kết quả cũ"]
  D -->|"có"| F["Chấm: so tập lựa chọn với đáp án trong bản chụp"]
  F --> K["Mã hóa điểm, số câu đúng, đạt hay không (mục 7.12)"]
  K --> G["SUBMITTED hoặc AUTO_SUBMITTED, lưu bản mã"]
  G --> H{"Mọi bài trong phòng đã nộp?"}
  H -->|"có"| I["Phòng FINISHED, đẩy NOTICE"]
  H -->|"chưa"| J["Phòng tiếp tục"]
```

**Công thức điểm:** điểm = (tổng điểm các câu đúng ÷ tổng điểm các câu trong đề) × 10, làm tròn 2 chữ số. Câu bỏ trống tính sai.

**Thứ tự khóa thống nhất là phòng trước, bài sau.** Mọi thao tác theo cùng thứ tự nên không khóa chéo nhau. Lỗi khóa chéo này từng xảy ra và đã có test riêng.

### 7.7 Tạm dừng và tiếp tục

1. Tạm dừng: ghi `remaining_seconds` của từng bài, phòng sang `PAUSED`, thêm một dòng vào `room_pause_history`, đẩy NOTICE. Màn thi khóa, đồng hồ đứng.
2. Tiếp tục: giờ kết thúc mới = min(bây giờ + `remaining_seconds`, giờ đóng phòng).
3. Phòng vẫn đang dừng khi tới giờ đóng: worker tự nộp, chấm và chuyển sang `FINISHED`.

### 7.8 Trạng thái phòng và bài

```mermaid
stateDiagram-v2
  [*] --> WAITING: tạo phòng
  WAITING --> RUNNING: tới giờ, mọi thí sinh có đề
  RUNNING --> PAUSED: tạm dừng
  PAUSED --> RUNNING: tiếp tục
  RUNNING --> FINISHED: mọi bài đã nộp hoặc bấm kết thúc
  PAUSED --> FINISHED: tới giờ đóng hoặc bấm kết thúc
  WAITING --> CLOSED: đóng khẩn cấp
  RUNNING --> CLOSED: đóng khẩn cấp
  PAUSED --> CLOSED: đóng khẩn cấp
  FINISHED --> CLOSED: đóng
```

```mermaid
stateDiagram-v2
  [*] --> READY: sinh đề
  READY --> IN_PROGRESS: phòng mở
  READY --> CANCELLED: bị bớt khỏi phòng
  IN_PROGRESS --> SUBMITTED: thí sinh nộp
  IN_PROGRESS --> AUTO_SUBMITTED: hết giờ hoặc phòng bị kết thúc
```

### 7.9 Đồng bộ đồng hồ

App không tin giờ máy thí sinh. Mỗi PING đo ba mốc: lúc gửi `t0`, giờ máy chủ `S`, lúc nhận `t1`. Độ lệch = `S − (t0 + t1) / 2`, tức coi gói đi và về mất thời gian bằng nhau (cùng ý tưởng với NTP). App giữ mẫu có thời gian khứ hồi nhỏ nhất vì mẫu đó sai số ít nhất (`gatewayClient.cjs`, `updateClockFromPing`). Màn thi đếm lùi bằng `performance.now()`, là đồng hồ chỉ chạy tới, nên thí sinh đổi giờ hệ thống không ảnh hưởng.

Quyết định hết giờ vẫn thuộc máy chủ: lưu sau `ends_at` bị từ chối `ATTEMPT_TIME_EXPIRED`.

### 7.10 Nhập tài khoản từ CSV

Admin chọn file → gửi với `dryRun: true` để xem trước dòng sẽ tạo, dòng bỏ qua, dòng lỗi kèm số dòng → xác nhận → máy chủ sinh mật khẩu tạm, băm bằng nhiều worker, ghi cả lô bằng một câu SQL → trả mật khẩu tạm **đúng một lần** → admin tải về CSV. Dòng lỗi không làm hỏng các dòng khác.

### 7.11 Nhập câu hỏi từ Word và PDF

File được đọc ngay trên app, không gửi lên máy chủ. `.docx` thực chất là file ZIP nên app tự giải nén và đọc `word/document.xml`; PDF dùng `pdfjs-dist`. Bộ phân tích tách câu và lựa chọn, đoán đáp án đúng qua chữ đậm, gạch chân, tô màu. Giảng viên xem lại rồi mới gửi `QUESTION_CREATE`, tối đa 200 câu một lần.

### 7.12 Mã hóa kết quả thi và quyền xem

```mermaid
sequenceDiagram
  participant S as Người xem
  participant B as Backend
  participant D as PostgreSQL
  Note over B: khóa RESULT_KEY 256 bit nằm trong .env, không nằm trong CSDL
  B->>B: chấm bài xong
  B->>B: AES-256-GCM với IV ngẫu nhiên, AAD là id bài thi
  B->>D: lưu result_enc, result_iv, result_tag
  S->>B: ATTEMPT_RESULT(attemptId)
  B->>D: đọc bài thi và chủ phòng
  alt thí sinh của bài, giảng viên chủ phòng hoặc admin
    B->>B: giải mã, kiểm tra tag
    B-->>S: điểm, số câu đúng, đạt hay không
  else người khác
    B-->>S: FORBIDDEN
  end
```

Phần được mã hóa: **điểm, số câu đúng, đạt hay không đạt** của bài thi. Các cột `score`, `correct_count`, `passed` để trống. Log nộp bài cũng không ghi các giá trị này. Code: `result-crypto.js`.

| Người xem | Bài của mình | Bài trong phòng mình | Bài khác |
|---|---|---|---|
| Thí sinh | Xem được | Không (chỉ thấy mình) | Không |
| Giảng viên | | Xem được | Không |
| Admin | | Xem được | Xem được |

- **Vì sao chọn GCM:** vừa giấu nội dung vừa phát hiện sửa đổi. Sửa một bit thì tag sai, máy chủ trả `RESULT_UNREADABLE`, không trả điểm sai.
- **Vì sao dùng id bài làm AAD:** chép bản mã của người điểm cao sang bài người khác sẽ không mở được.
- **Vì sao đệm lên 96 byte:** `true` và `false` dài khác nhau, không đệm thì độ dài bản mã làm lộ đạt hay không đạt.
- **Sai khóa:** backend thử mở vài kết quả lúc khởi động. Thiếu khóa hoặc khóa khác thì dừng ngay, tránh ghi lẫn hai khóa.
- **Dữ liệu cũ:** `backend/scripts/encrypt-results.js` mã hóa kết quả lưu rõ từ trước và xóa điểm trong log cũ. Phải chạy một lần cho mỗi CSDL có bài thi cũ.
- **Thống kê:** điểm trung bình không tính bằng `AVG` của SQL được nữa, backend giải mã từng bài rồi mới tính.

**Giới hạn, cần nói rõ:**

- Mã hóa bảo vệ dữ liệu **lưu trong CSDL**, không bảo vệ trên đường truyền. Kết quả gửi tới người được xem vẫn đi trong frame không mã hóa. Báo cáo nên gọi đúng tên là "mã hóa khi lưu trữ", không phải mã hóa đầu cuối.
- Đề, lựa chọn của thí sinh và đáp án đúng vẫn lưu rõ, nên người có toàn bộ CSDL có thể tự chấm lại.
- Backend vẫn đọc được điểm lưu rõ của dữ liệu cũ. Vì vậy người có quyền **ghi** vào CSDL có thể xóa bản mã rồi điền điểm rõ vào cột cũ. Mã hóa chặn được việc đọc trộm và việc sửa hay chép bản mã, chưa chặn được cách này.
- Mất `RESULT_KEY` thì không giải mã được điểm. Mọi backend dùng chung CSDL phải dùng cùng khóa.
- Điểm luyện tập không mã hóa.

## 8. Cơ sở dữ liệu

Người làm: **Nhi** (thiết kế bảng, migration, dữ liệu mẫu), **Thảo** (công cụ `migrate.js`, `seed.js`, Docker).

### 8.1 Quan hệ

```mermaid
erDiagram
  users ||--o{ user_sessions : "có phiên"
  users ||--o{ questions : "soạn"
  users ||--o{ exam_rooms : "sở hữu"
  users ||--o{ room_participants : "được thêm vào"
  users ||--o{ attempts : "làm bài"
  users ||--o{ audit_logs : "gây ra"
  topics ||--o{ topics : "cha con"
  topics ||--o{ questions : "phân loại"
  topics ||--o{ exam_rooms : "môn thi"
  exam_rooms ||--o{ room_participants : "danh sách"
  exam_rooms ||--o{ attempts : "bài thi"
  exam_rooms ||--o{ room_pause_history : "lần tạm dừng"
  attempts ||--o{ attempt_answers : "đáp án"
  questions |o--o{ questions : "phiên bản thay thế"
```

### 8.2 Các bảng

| Bảng | Vai trò | Điểm đáng chú ý |
|---|---|---|
| `users` | Tài khoản | Tên và email duy nhất không phân biệt hoa thường; bộ đếm đăng nhập sai |
| `user_sessions` | Phiên | Chỉ lưu SHA-256 của token; unique index bảo đảm mỗi người một phiên chưa thu hồi |
| `topics` | Cây Môn → Chương → Chủ đề | Tự tham chiếu `parent_id` |
| `questions` | Hai kho `EXAM` và `PRACTICE` | Nội dung, lựa chọn, đáp án dạng `jsonb`; `version`, `replaces_id` |
| `exam_rooms` | Phòng thi | `matrix_config`, `batch_id` gom các phòng cùng đợt |
| `room_participants` | Danh sách thí sinh | `REGISTERED`, `JOINED`, `KICKED` |
| `room_pause_history` | Lần tạm dừng | Unique index: mỗi phòng tối đa một lần dừng đang mở |
| `attempts` | Bài thi và luyện tập | Bản chụp đề (`paper_questions`) tách khỏi đáp án (`grading_keys`); điểm thi mã hóa ở `result_enc`, `result_iv`, `result_tag` |
| `attempt_answers` | Đáp án từng câu | Khóa chính (bài, câu); `last_seq`, `change_count` |
| `system_settings` | Cấu hình | Dạng khóa và giá trị |
| `audit_logs` | Nhật ký | Người, IP, hành động, đối tượng, kết quả |

Ngoài 11 bảng này có `schema_migrations` do `migrate.js` tạo để nhớ file nào đã chạy.

### 8.3 Quyết định thiết kế

- **Chụp đề vào bài thi** thay vì tham chiếu câu hỏi: sửa câu gốc không đổi bài đã thi, và đọc đề không cần JOIN.
- **Mã hóa kết quả ở backend**, không dùng hàm mã hóa của PostgreSQL: khóa không bao giờ đi vào câu SQL hay log của CSDL.
- **Bảng thiết kế lại từ 21 xuống 10**, sau thêm `room_pause_history` ở migration 007.
- **Một số cột chưa dùng** (`prev_hmac`, `row_hmac`, `param_spec`, loại câu `NUMERIC`): backend chưa dùng tới. Đừng mô tả là tính năng.

### 8.4 Dữ liệu mẫu

`database/seed/run_seed.js` tạo 210 người dùng (10 giảng viên `gv01`–`gv10`, trong đó `gv09` và `gv10` chờ duyệt; 200 thí sinh `sv001`–`sv200`), 2020 câu hỏi và 8 phòng. `backend/scripts/seed.js` tạo admin và 5 thí sinh `sv01`–`sv05`.

## 9. Bảo mật và toàn vẹn

| Nguy cơ | Biện pháp | Vị trí |
|---|---|---|
| Lộ CSDL | Mật khẩu băm bcrypt cost 10; token chỉ lưu SHA-256 | `auth/index.js:261` |
| Đọc trộm điểm trong CSDL; sửa hoặc chép bản mã sang bài khác | Kết quả thi mã hóa AES-256-GCM, khóa để ngoài CSDL, gắn với id bài (giới hạn ở mục 7.12) | `result-crypto.js` |
| Dò mật khẩu | Khóa tạm 15 phút sau 5 lần sai | `auth/index.js:34` |
| Dò tên tài khoản | Cùng một thông báo lỗi, cùng thời gian trả lời | `auth/index.js:222` |
| Giả vai trò trong payload | Danh tính chỉ lấy từ phiên | `auth/registry.js:49` |
| Chèn `connId` giả qua payload | Backend phân tích phần `connId` và `body` riêng | `backend.js:89` |
| Lộ đáp án khi thi | Đề và đáp án ở hai cột riêng, chỉ đề được gửi | `question-selector.js:115` |
| Giao diện bị chèn mã rồi lấy token | Token chỉ ở Electron main; `contextIsolation`, `sandbox` bật, `nodeIntegration` tắt | `frontend/electron/main.cjs` |
| Gói tin hỏng hoặc bị sửa | SHA-256 trong mỗi frame | `gateway/src/frame.c:39` |
| Client gửi lệnh nội bộ | Chặn cả dải `0x50`–`0x5F` | `clients.c:134` |
| Log lộ bí mật | Không ghi payload; che khóa tên có `password`, `token`, `answer`, `key`, `hash` | `audit.js:13` |
| SQL injection | Tham số hóa giá trị người dùng (`$1`, `$2`) | mọi file backend |

**Ba kỹ thuật mật mã, ba mục đích khác nhau.** Báo cáo đừng gộp chung là "mã hóa":

| Kỹ thuật | Dùng cho | Có khóa | Đọc ngược được |
|---|---|---|---|
| bcrypt | Mật khẩu | Không (có salt) | Không |
| SHA-256 | Toàn vẹn gói tin, băm token | Không | Không |
| AES-256-GCM | Kết quả thi trong CSDL | Có, `RESULT_KEY` | Có, nếu có khóa |

**Phải nói rõ trong báo cáo:** SHA-256 ở đây chỉ kiểm tra **toàn vẹn**, không mã hóa và không có khóa. Người nghe lén vẫn đọc được nội dung, kể cả mật khẩu lúc đăng nhập; người cố ý sửa gói có thể tính lại mã băm. Muốn chống nghe lén phải thêm TLS. Nhóm đã chọn không làm trong phạm vi môn học.

## 10. Kiểm thử và số đo

### 10.1 Kết quả lần chạy gần nhất (30/12/2026)

| Bộ kiểm thử | Kết quả | Kiểm tra gì |
|---|---|---|
| `backend/test` | 136/136 | Đăng nhập, phiên, quyền, tài khoản, log, câu hỏi, phòng, luyện tập, mã hóa kết quả, migration; chạy qua gateway thật và CSDL tạm |
| `gateway/test/test_server.py` | 44/44 | Giao thức, tải, IPC, timeout, tắt máy |
| `frontend/test` | 4/4 | Đọc Word và PDF |
| Kiểm tra kiểu TypeScript, build bản chạy thật | Đạt | |
| Checklist giao diện trên Electron | 326/333 đạt, 1 lỗi, 2 chưa kiểm tra, 4 không áp dụng | Luồng của ba vai trò |

Checklist giao diện chạy **trước** khi thêm mã hóa kết quả. Các màn xem điểm chưa bấm thử lại trên app; phần này mới được kiểm tra bằng test tự động qua gateway.

Lỗi duy nhất trong checklist: nhập sai mật khẩu cũ khi đổi mật khẩu thì hiện mã `WRONG_CURRENT_PASSWORD` thay cho câu tiếng Việt.

### 10.2 Các ca kiểm thử nên đưa vào báo cáo

| Tình huống | Kết quả mong đợi |
|---|---|
| Gửi từng byte một; gửi ba frame trong một lần | Ghép và cắt đúng |
| Độ dài giả `0x7FFFFFFF`; sửa một byte giữa đường | Kết nối bị đóng |
| 300 client cùng lúc, client thứ 301 | 300 được phục vụ, client 301 bị từ chối |
| Client gửi mà không đọc | Bị đóng khi hàng đợi vượt 1 MB, server vẫn chạy |
| Tắt backend rồi bật lại | Client không rớt TCP, gateway tự nối lại |
| Backend trả lời sau khi đã báo TIMEOUT | Trả lời muộn bị bỏ, không tới nhầm người |
| 250 client đăng nhập cùng lúc | ≤ 10 giây, PING vẫn được trả lời |
| 250 client cùng rớt rồi nối lại | ≤ 5 giây |
| Hai phòng tạo cùng lúc cho một thí sinh | Chỉ một phòng được tạo |
| Hai admin hạ quyền nhau cùng lúc | Đúng một người thành công |
| Xem điểm bằng tài khoản thí sinh khác, giảng viên khác | `FORBIDDEN` |
| Mở bảng `attempts` và `audit_logs` sau khi nộp bài | Không có điểm lưu rõ |
| Chép bản mã của bài 10 điểm sang bài khác | `RESULT_UNREADABLE`, không ra điểm giả |
| Bật backend khi thiếu khóa hoặc sai khóa | Báo lỗi rồi dừng |
| Mã hóa dữ liệu cũ, chạy hai lần | Lần đầu mã hóa hết, lần sau không đổi gì |

### 10.3 Hiệu năng `poll`

Đo ngày 29/12/2026 bằng `gateway/test/bench_poll.py`. Máy i5-12500H, WSL2, client và gateway cùng máy, chỉ dùng PING.

| Kết nối mở | Số kết nối gửi | p50 | p99 | PING/giây | CPU gateway mỗi PING |
|---:|---:|---:|---:|---:|---:|
| 10 | 1 | 37 µs | 180 µs | 20.303 | 23,4 µs |
| 10 | 10 | 46 µs | 366 µs | 101.283 | 7,1 µs |
| 300 | 1 | 48 µs | 252 µs | 15.637 | 57,8 µs |
| 300 | 300 | 0,9 ms | 2,4 ms | 200.607 | 4,8 µs |

**Nhận xét:** giữ 300 kết nối mà chỉ một client gửi thì mỗi lần thức tốn thêm khoảng 34 µs CPU để duyệt fd. Khi mọi client cùng gửi, một lần duyệt phục vụ được nhiều client nên chi phí mỗi PING thấp nhất. Đây là số của riêng gateway trên cùng một máy, **không phải** độ trễ lưu đáp án qua mạng thật.

### 10.4 Thử mất mạng thật

Client và gateway ở hai network namespace, chặn gói bằng `iptables` để không có FIN hay RST:

| Cấu hình gateway | Phát hiện sau | Lý do trong log |
|---|---:|---|
| Mặc định, idle 30 s | 30 s | `idle timeout` |
| Idle 120 s | 30 s | `Connection timed out` (`ETIMEDOUT`) |

Hai lớp bảo vệ hoạt động độc lập.

### 10.5 Yêu cầu phi chức năng

| Mã | Yêu cầu | Tình trạng |
|---|---|---|
| NFR-01 | 5 × 50 thí sinh cùng thi | Gateway đã thử 300 kết nối. **Chưa chạy** 250 bot làm bài trọn ca |
| NFR-02 | Lưu đáp án < 300 ms (95%) | **Chưa đo** ở tải 250 |
| NFR-03 | Phòng mở → thấy đề trong ≤ 2 s | Có NOTICE và hỏi lại mỗi 2 s. **Chưa đo** với 50 người |
| NFR-04 | 250 bài tự nộp trong ≤ 60 s | Worker chạy mỗi 1 s. **Chưa đo** với 250 bài |
| NFR-05 | Không mất, không ghi đè, không chấm hai lần | Có `seq` và khóa dòng. **Chưa đối soát** ở tải lớn |
| NFR-06 | Đồng hồ lệch < 1 s | Có đồng bộ giờ. **Chưa đo** trên nhiều máy thật |
| NFR-07 | Mất mạng, máy chủ khởi động lại không mất bài | Có test nối lại và vào lại phiên |
| NFR-08 | Phát hiện mất kết nối ≤ 35 s | Đo được 30 s |
| NFR-09, 10 | Băm mật khẩu, không lộ đáp án, log sạch | Có test tự động cho log và mật khẩu |
| NFR-11 | Cài bằng một file | **Chưa làm** |
| NFR-12 | Người mới dùng được trong 2 phút | **Chưa thử** với người ngoài nhóm |
| NFR-13 | Giữ log 90 ngày, sao lưu mỗi ngày | Script dọn log từ chối dưới 90 ngày. Sao lưu tự động **chưa có** |

Công cụ để đo phần còn thiếu đã có sẵn: `gateway/test/load_bot.py` (Nhi viết) tự đăng nhập, làm bài, nộp và in p50, p95, p99.

## 11. Hạn chế và việc chưa làm

| Hạn chế | Ảnh hưởng | Hướng làm tiếp |
|---|---|---|
| Không có TLS | Nghe lén được nội dung trên mạng | Thêm TLS ở gateway bằng OpenSSL |
| Đề, đáp án đúng và lựa chọn của thí sinh lưu rõ trong CSDL | Có toàn bộ CSDL thì tự chấm lại được điểm | Mã hóa thêm các cột này |
| Điểm lưu rõ của dữ liệu cũ vẫn được chấp nhận | Người ghi được vào CSDL có thể thay điểm mà không cần khóa | Sau khi mã hóa hết dữ liệu cũ thì từ chối bài thi không có bản mã |
| Chưa có cách đổi khóa `RESULT_KEY` | Lộ khóa thì phải tự viết script mã hóa lại | Dùng cột `key_version` đã có |
| Chưa chạy tải 250 thí sinh | Chưa chứng minh được NFR-01, 02, 04 | Chạy `load_bot.py` |
| Chưa gia hạn giờ, chưa tự tạm dừng khi nhiều người mất mạng | Giảng viên phải tự tạm dừng | Làm nốt FR-25 |
| Bài thi chưa trả đáp án đúng và giải thích | Thí sinh chỉ thấy điểm và bài mình làm | Bổ sung `ATTEMPT_RESULT` |
| Cấu hình về phòng thi chưa có tác dụng | Admin đổi mà không thấy thay đổi | Cho `rooms.js` đọc `getSettings()` |
| Màn phòng thi hỏi máy chủ mỗi 2 s | Phiên không tự hết; với 250 máy là khoảng 125 yêu cầu mỗi giây | Dựa vào NOTICE, giãn nhịp hỏi |
| Giới hạn 10 kết nối mỗi IP | Phòng máy đi chung một IP sẽ bị chặn | Chạy gateway với `-i` lớn hơn |
| Một gateway, một backend | Hỏng máy chủ thì cả hệ thống dừng | Ngoài phạm vi môn học |
| Một số mã lỗi hiện nguyên tiếng Anh | Khó hiểu với người dùng | Bổ sung vào `formatExamError` |
| Chưa có file cài đặt, Server Console | Phải chạy bằng lệnh | CV-40, CV-41 |

## 12. Chỗ tài liệu cũ lệch với code

| Tài liệu | Viết | Code hiện tại |
|---|---|---|
| Đặc tả FR-01 | Admin không tạo, sửa phòng | Admin được làm với mọi phòng (đã chốt 30/12) |
| Đặc tả FR-01 | Giảng viên xem danh sách tất cả phòng | Chỉ thấy phòng của mình |
| Đặc tả FR-17 | Tối đa 10 phòng chờ | Đã bỏ, thay bằng quy tắc 5 phòng giao giờ |
| Đặc tả FR-22 | Chủ phòng bấm bắt đầu | Phòng tự mở theo lịch, không có lệnh START |
| `README.md`, mục tình trạng | Chưa có ngân hàng câu hỏi, phòng thi, làm bài | Đã có |
| `CLAUDE.md` | Backend là bản khung, chỉ có ECHO | Backend đã đủ nghiệp vụ |
| `docs/PHAN_CONG_VIEC.md`, mục 3 và 8 | N2, N4–N12 chưa xong; 15/44 việc xong | Các mục N này đã có trong code. Bảng 44 việc là số liệu cũ, đừng trích |
| `database/new_migrations/README.md` | 10 bảng, tới file 005 | 11 bảng, tới file 007 |

## 13. Phân công và đóng góp

Nguồn: lịch sử git và `docs/PHAN_CONG_VIEC.md`. Số liệu git tính tới commit `b64c00b`, chưa gồm phần mã hóa kết quả.

### 13.1 Tóm tắt từng người

| Người | Phần chính | Mã công việc |
|---|---|---|
| **Thảo** | Gateway C; giao thức frame và SHA-256; đăng nhập, phiên, phân quyền; tài khoản, log, cấu hình (backend); luyện tập; mã hóa kết quả thi; Docker, migrate; phần lớn kiểm thử | CV-01 → 05, 09, 13, 14, 15, 19 (backend), 33, 34, 38 |
| **Nhi** | Giao diện ba vai trò; danh mục và câu hỏi (backend và giao diện); rút đề theo ma trận; thiết kế CSDL, dữ liệu mẫu; nhập Word, PDF, Excel; thống kê; bot tải | CV-19 (màn hình), 20, 21, 24, 35 |
| **Ngân** | Client TCP trong Electron; backend phòng thi; tự mở phòng, sinh đề; lưu, nộp, chấm, tự nộp; theo dõi trạng thái thí sinh | CV-16, 22 và phần backend của phòng thi, làm bài |

### 13.2 Chi tiết theo thành phần

| Thành phần | Thảo | Nhi | Ngân |
|---|---|---|---|
| Gateway C | Chính | | |
| Giao thức, `frame.js` | Chính | Thêm mã lệnh | Thêm mã lệnh |
| Kết nối Electron | Sửa nhỏ | Khung cửa sổ ban đầu | Chính |
| Đăng nhập, phiên, quyền | Chính | Màn hình | Kiểm tra online |
| Tài khoản, log, cấu hình | Backend | Màn hình | |
| Danh mục, câu hỏi, ma trận | Sửa lỗi | Chính | |
| Phòng thi (backend) | Chống trùng lịch thí sinh, báo MSSV sai | Quy tắc 5 phòng giao giờ | Chính |
| Làm bài, chấm (backend) | Sửa khóa chéo, tự kết thúc phòng tạm dừng | | Chính |
| Màn phòng thi, làm bài | Sửa lưu và gửi lại | Chính | |
| Luyện tập | Backend và nối giao diện | Giao diện gốc | |
| Mã hóa kết quả thi | Chính | | |
| Thống kê | | Chính | |
| CSDL | Công cụ chạy migration | Chính | |
| Kiểm thử | Phần lớn | Test câu hỏi, bot tải | Script thử kết nối |
| Tài liệu trong repo | Chính | CSDL, dữ liệu mẫu | Hướng dẫn chạy (một phần) |

### 13.3 Số liệu git

| Người | Commit thường | Commit merge | Ngày commit đầu và cuối |
|---|---:|---:|---|
| Thảo | 22 | 20 | 11/11 → 30/12/2026 |
| Nhi | 45 | 19 | 13/11 → 30/12/2026 |
| Ngân | 8 | 7 | 28/12 → 30/12/2026 |

Số dòng hiện còn trong repo theo `git blame -w`:

| Phần | Thảo | Nhi | Ngân |
|---|---:|---:|---:|
| `gateway/src` | 1.902 | 0 | 0 |
| `gateway/test` | 593 | 454 | 0 |
| `backend` (không test) | 2.082 | 1.318 | 2.865 |
| `backend/test` | 2.029 | 235 | 1 |
| `database/new_migrations` | 3 | 705 | 0 |
| `database/seed` (chỉ file `.js`) | 0 | 2.222 | 0 |
| `frontend/electron` | 7 | 116 | 903 |
| `frontend/src` | 1.287 | 15.373 | 11 |

**Đọc số này cẩn thận.** Số dòng không phải khối lượng công việc: giao diện gồm nhiều CSS và khoảng 1.900 dòng dữ liệu mẫu cũ (`data.ts`, `teacherData.ts`, `adminData.ts`), còn C ngắn nhưng tốn công hơn mỗi dòng. Git cũng không thấy việc phân tích, họp, làm chung máy hay viết báo cáo. Tỷ lệ phần trăm đóng góp do nhóm tự thống nhất: `[ĐIỀN]`.

### 13.4 Mốc thời gian

| Thời gian | Việc |
|---|---|
| 11–14/11 | Tạo repo, bản CSDL đầu tiên |
| 18–23/11 | Khung giao diện ba vai trò với dữ liệu mẫu |
| 24/11–09/12 | TCP server dùng `poll`, hoàn thiện và kiểm thử server |
| 28/11–16/12 | Giao diện thi, luyện tập, giảng viên, admin; thêm Electron |
| 18–19/12 | Màn câu hỏi, phòng thi; gateway bản dự án |
| 28/12 | CSDL rút gọn, đăng nhập, phiên, phân quyền, tài khoản, log, kết nối Electron ↔ gateway |
| 29/12 | Backend phòng thi, nối giao diện với máy chủ, SHA-256, luyện tập, đo `poll` |
| 30/12 | Nối màn thi, thống kê, nhập câu hỏi, bot tải, giám sát thí sinh, sửa lỗi, mã hóa kết quả thi |

## 14. Dàn ý báo cáo gợi ý

| Chương | Nội dung | Lấy từ mục |
|---|---|---|
| 1. Giới thiệu | Bài toán, mục tiêu, phạm vi, vai trò | 1, 2 |
| 2. Cơ sở lý thuyết | TCP là luồng byte, socket không chặn, `poll`, heartbeat, backpressure | 4.1, 5.2 |
| 3. Phân tích và thiết kế | Kiến trúc, giao thức, CSDL, phân quyền, trạng thái | 3, 4, 6.6, 7.8, 8 |
| 4. Cài đặt | Gateway, backend, app, các luồng chính | 5, 6, 7, 9 |
| 5. Kiểm thử và đánh giá | Kết quả, số đo, yêu cầu phi chức năng | 10 |
| 6. Kết luận | Đạt được, hạn chế, hướng phát triển | 11 |
| Phụ lục | Bảng thông điệp, hướng dẫn chạy, phân công | 4.3, 13, `README.md`, `docs/HUONG_DAN_DEMO_2_MAY.md` |

### Ảnh cần chụp

- [ ] Đăng nhập; bắt đổi mật khẩu lần đầu
- [ ] Thí sinh: danh sách phòng, màn làm bài (ba trạng thái Chưa lưu, Đang lưu, Đã lưu), hộp xác nhận nộp, kết quả
- [ ] Dải báo mất kết nối khi đang thi
- [ ] Giảng viên: tạo phòng với ma trận đề, báo MSSV sai, giám sát, thống kê phòng
- [ ] Nhập câu hỏi từ Word
- [ ] Admin: tài khoản, xem trước CSV, log
- [ ] Hai máy: máy cũ bị đẩy ra khi đăng nhập ở máy mới
- [ ] Terminal gateway và backend đang chạy
- [ ] Wireshark: một frame với năm trường
- [ ] Kết quả `make test`
- [ ] Bảng `attempts` trong CSDL: cột `score` trống, cột `result_enc` là bản mã, đặt cạnh màn kết quả của thí sinh

Ảnh chụp không được lộ mật khẩu, token hay nội dung `.env`. Gói `AUTH_LOGIN` trong Wireshark chứa mật khẩu dạng rõ, nên chụp gói PING hoặc HELLO.

## 15. Câu hỏi bảo vệ thường gặp

| Câu hỏi | Trả lời ngắn | Xem |
|---|---|---|
| Sao không dùng HTTP hoặc WebSocket? | Đề tài tập trung vào socket TCP. Giao thức riêng cho thấy cách xử lý ranh giới thông điệp, và máy chủ đẩy tin được | 4 |
| Một luồng có đủ không? | Gateway chỉ chuyển tiếp, không tính toán nặng. Đo được khoảng 200.000 PING/giây với 300 kết nối | 10.3 |
| Rút dây mạng thì sao? | Không có FIN nên dựa vào im lặng 30 s. App nối lại, vào lại phiên, gửi lại đáp án | 7.2, 10.4 |
| Làm sao trả lời không tới nhầm người? | `connId` không dùng lại, `ipcId` có số thế hệ | 5.2 |
| Gói lưu cũ tới sau gói mới thì sao? | So `seq`, bản cũ bị bỏ | 7.5 |
| Hết giờ do ai quyết định? | Máy chủ. App chỉ hiển thị | 7.9 |
| SHA-256 có chống nghe lén không? | Không. Chỉ phát hiện gói bị hỏng. Chống nghe lén cần TLS | 9 |
| Người quản trị CSDL có xem được điểm không? | Không đọc trực tiếp được, vì khóa nằm ở máy chạy backend. Có cả đáp án đúng và bài làm thì vẫn tự chấm lại được | 7.12 |
| Sao mật khẩu thì băm mà điểm thì mã hóa? | Mật khẩu chỉ cần so khớp nên băm một chiều. Điểm phải hiện lại cho người xem nên cần giải mã được | 9 |
| Hai thí sinh có trùng đề không? | Rút ngẫu nhiên và xáo riêng từng người. Ngân hàng ít câu thì vẫn có thể trùng một phần, hệ thống không ép khác hoàn toàn | 7.4 |
| Bấm nộp hai lần thì sao? | Khóa dòng bài. Lần sau thấy đã nộp thì trả kết quả cũ | 7.6 |

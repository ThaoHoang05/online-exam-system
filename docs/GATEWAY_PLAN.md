# Kế hoạch xây dựng gateway (Nhóm 12)

Căn cứ: [PROTOTYPE.md](PROTOTYPE.md) (HW7), [Đặc tả yêu cầu tính năng](<Đặc tả yêu cầu tính năng — Hệ thống thi trắc nghiệm (Nhóm 12).md>), mã hiện có trong `gateway/` và [gateway/README.md](../gateway/README.md).

**Tình trạng lúc viết (2026-12-19):** khung gateway đã chạy được. `make test` qua 40/40 kịch bản tích hợp với bản `poll`, không có lỗi ASan/UBSan hay rò bộ nhớ. Phần chưa làm nằm chủ yếu **ngoài gateway**: client trong app Electron, các loại thông điệp nghiệp vụ, công cụ giả lập 250 thí sinh. Kế hoạch này vì vậy gồm hai phần: phần 1–3 chốt lại thiết kế (vì sao làm như vậy), phần 4–5 liệt kê việc còn lại.

---

## 1. Lấy gì từ prototype, bỏ gì

| Quyết định trong HW7 | Gateway | Vì sao |
|---|---|---|
| `fork` mỗi client | **Bỏ.** Một luồng + `poll` | 250 tiến trình con không chia sẻ được trạng thái (ai online, phòng nào). Một luồng không cần khóa, RAM ~ vài KB mỗi kết nối. |
| Khung có độ dài, big-endian, ghi từng byte (`put32/get32`) | **Giữ.** Header 9 byte `length·type·corrId` (`gateway/src/frame.h:8-24`) | TCP là luồng byte, phải tự cắt tin. Ghi từng byte để không phụ thuộc endianness và căn lề struct. |
| Kiểm `len > MAX_PAYLOAD` trước khi đọc payload (`RF_PROTO`) | **Giữ.** `frameParse` kiểm `length` khi mới có 4 byte, sai → đóng | Chặn kẻ gửi `length` khổng lồ làm server giữ RAM. Giới hạn 1 MB (`FRAME_MAX_PAYLOAD`, `frame.h:22`). |
| CRC32 mỗi khung | **Bỏ** | HW7 cần CRC vì *tự giả lập* hỏng gói. Trên TCP thật, checksum TCP + Ethernet CRC đã lo; thêm CRC không bắt được thêm lỗi thực tế nào trên LAN. |
| Cửa sổ trượt, ACK, RTO, PROBE trên TCP | **Bỏ** | TCP đã làm đúng việc này. Thay bằng kiểm soát luồng ở mức ứng dụng: backpressure 8 yêu cầu/client (`gateway.h:17`) và hàng đợi ghi tối đa ~1 MB (`conn.h:11`). |
| Một `poll` với timeout = mốc gần nhất, không `sleep` | **Giữ.** `server.c:140-145` | Không busy-wait, không trễ thêm. |
| `send_all` + `MSG_NOSIGNAL`, thử lại `EINTR` | **Giữ, đổi sang non-blocking**: gửi tới `EAGAIN`, phần dư vào hàng đợi (`conn.c:97-104`) | Blocking `send` tới một client chậm sẽ treo cả 250 người khác. |
| Im lặng 30 s thì hủy (`IDLE_MS`) | **Giữ.** `-t 30` (`server.c:30`) + PING mỗi 10 s | Đáp ứng NFR-08 (thấy mất kết nối ≤ 35 s). |
| Bên gửi không cache, gửi lại thì đọc lại nguồn | **Chuyển sang client**: app giữ các đáp án *chưa được báo đã lưu*, gửi lại khi nối lại (FR-31) | Chỉ client biết thứ gì chưa được xác nhận. |
| Lỗi do client → gửi ERR, phục vụ tiếp | **Giữ.** `ERROR {"code":...}` không đóng kết nối (`clients.c:153`) | Một yêu cầu sai không làm thí sinh rớt khỏi bài thi. |
| `make asan`, kịch bản kiểm thử đánh số | **Giữ.** `make asan && make test` | |

## 2. Nghiên cứu `poll` và lý do chọn

### 2.1 So sánh

| | `fork`/thread mỗi client | `select` | **`poll`** | `epoll` |
|---|---|---|---|---|
| Giới hạn fd | RAM/tiến trình | `FD_SETSIZE` = 1024 | không giới hạn cứng | không |
| Chi phí mỗi lần chờ | — | O(fd lớn nhất), dựng lại bitmap mỗi lần | O(số fd theo dõi), mảng giữ nguyên | O(số fd sẵn sàng) |
| Chia sẻ trạng thái | cần IPC/khóa | dễ | dễ | dễ |
| Chạy được ở đâu | POSIX | POSIX | POSIX | chỉ Linux |

Với ~300 fd, một lần `poll` duyệt 300 phần tử: vài micro giây, không đáng kể so với ngân sách 300 ms (NFR-02). `epoll` chỉ hơn rõ khi có hàng chục nghìn fd mà ít fd hoạt động, và thêm độ phức tạp (edge-triggered). Vì vậy chọn `poll`. (Bản `select` từng có để so sánh nhưng đã bỏ cho gọn.)

### 2.2 Các quy tắc khi dùng `poll` và chỗ đã áp dụng

| Quy tắc | Nếu không làm | Vị trí |
|---|---|---|
| Mọi socket non-blocking, đọc/ghi lặp tới `EAGAIN` | Một `recv` chặn treo cả server | `clients.c:207`, `conn.c:104` |
| Chỉ đăng ký `POLLOUT` khi hàng đợi ghi còn dữ liệu | Socket gần như luôn ghi được → `poll` trả về liên tục, CPU 100% | `conn.c:114-117` |
| `POLLERR/POLLHUP/POLLNVAL` kernel luôn báo, không cần đăng ký | Bỏ sót client đã chết | `poller.c:21` |
| Chép `revents` ra mảng riêng trước khi xử lý | Thêm/gỡ fd giữa vòng làm hỏng chỉ số khi duyệt | `poller.c:63-80` |
| Mảng `pollfd` dày đặc, gỡ fd bằng đổi chỗ với phần tử cuối | Mảng thưa làm kernel duyệt cả ô trống | `poller.c:50-58` |
| Timeout của `poll` = khoảng tới mốc quét kế tiếp (1 s) | Hoặc trễ, hoặc busy-wait | `server.c:25`, `server.c:140-145` |
| Tín hiệu nhận qua `signalfd` như một fd thường | Xử lý tín hiệu bất đồng bộ giữa chừng làm hỏng trạng thái | `server.c:68-85` |
| Đánh dấu đóng, chỉ `close/free` ở cuối vòng | Dùng con trỏ đã giải phóng, đóng fd hai lần | `conn.h:20-22`, `clientsEndOfLoop` |
| Danh tính client là `connId` tự tăng, không phải `fd` | Trả lời muộn gửi nhầm sang client mới dùng lại fd | `gateway.h:30-33`, `pending.c` |
| Giới hạn fd < 1024 | Ghi ra ngoài bảng `connByFd` | `poller.h`, `clients.c:69` |

## 3. Đặc tả → gateway chịu phần nào

Gateway không hiểu nghiệp vụ. Nó chỉ chịu các yêu cầu về **kết nối, độ trễ, giới hạn, chịu lỗi**. Còn lại thuộc backend, gateway chỉ chuyển tiếp.

| Yêu cầu | Phần gateway | Hằng số | Trạng thái |
|---|---|---|---|
| NFR-01: 5 × 50 thí sinh + GV, admin | Tối đa 300 kết nối, 10/IP | `MAX_CLIENT 300` (`gateway.h:16`), `-i 10` | Xong; test 300 client + client 301 bị từ chối |
| NFR-02: lưu đáp án < 300 ms p95 | `TCP_NODELAY`, gửi thử ngay trong `connSendFrame`, không copy payload khi chuyển tiếp | `tcpopt.h:15` | Xong phần gateway; **chưa đo ở tải 250** (G5) |
| NFR-03, FR-22: 50 thí sinh thấy đề ≤ 2 s | Backend đẩy bằng `IPC_SEND` tới từng `connId` | — | Xong cơ chế; chưa đo |
| NFR-08, FR-24: thấy mất kết nối ≤ 35 s | Im lặng 30 s → đóng → `IPC_CONN_CLOSE` cho backend; keepalive 10/5/3 và `TCP_USER_TIMEOUT` 30 s | `server.c:30`, `tcpopt.h:15-18` | Xong. Trễ xấu nhất ≈ 30 s + 1 s quét |
| FR-25: tự tạm dừng khi ≥ 30% mất kết nối | Cung cấp `IPC_CONN_OPEN/CLOSE`; backend tự đếm | — | Xong phần gateway |
| FR-30, NFR-06: đồng hồ theo máy chủ, lệch < 1 s | `serverNow` trong `HELLO_OK` và mỗi `PONG` | `clock.c` | Xong phía gateway; client phải tính độ lệch (G2) |
| FR-31, NFR-07: mất mạng, backend khởi động lại | Backend sập: giữ kết nối, trả `SERVICE_UNAVAILABLE`, nối lại mỗi 1 s, gửi lại danh sách online | `IPC_RETRY_MS` (`gateway.h:19`) | Xong; có test kill backend |
| FR-46: “Hệ thống đang bận, đang thử lại” | `TIMEOUT` sau 5 s, `BUSY` khi 4096 ô chờ đầy | `BACKEND_TIMEOUT_MS` (`gateway.h:18`) | Xong |
| FR-01, NFR-09: không tin danh tính do app gửi | Gateway gắn `connId` vào mọi yêu cầu; client không gửi được `IPC_*` | `clients.c:153` | Xong. Backend phải gắn user vào `connId` sau khi đăng nhập, không đọc userId từ body |
| FR-02/03: giới hạn đăng ký, đăng nhập sai theo máy | IP thật của client có trong `IPC_CONN_OPEN` | — | Gateway xong; backend tự đếm |
| Chống client xấu (không có trong đặc tả nhưng cần cho 250 máy) | Frame dở quá 10 s, hàng đợi ghi đầy, `length` giả, backpressure | `-f 10`, `OUT_HIGH` | Xong |

## 4. Việc còn lại

Ưu tiên theo cách đặc tả dùng: **Must** thiếu thì không thi được, **Should** cần cho demo, **Could** nếu còn thời gian.

### G1 · Bảng mã loại thông điệp nghiệp vụ (Must) — ĐÃ XONG

Bảng dải mã nằm trong `frame.h` và `backend/frame.js`. Gateway **không cần sửa** cho từng loại mới, vì mọi loại không phải `HELLO/PING/BYE/IPC_*` đều được chuyển tiếp nguyên vẹn (`clients.c:151-157`). Việc cần làm là chốt **dải mã** để ba bên (C, `backend/frame.js`, client Electron) không đụng nhau:

| Dải | Dùng cho |
|---|---|
| `0x01–0x0F` | Gateway tự xử lý (đã có) |
| `0x10–0x4F` | Nghiệp vụ, chia theo nhóm: `0x10` tài khoản/phiên, `0x20` câu hỏi, `0x30` phòng, `0x40` bài làm. Thành công trả mã `*_OK` liền kề (như `ECHO/ECHO_OK`), lỗi dùng chung `ERROR 0x7F` |
| `0x50–0x5F` | IPC, client bị chặn. **Sửa `clients.c:153`** từ `<= IPC_CONN_CLOSE` thành `<= 0x5F` để mã IPC thêm sau tự động bị chặn |
| `0x60–0x7E` | Tin đẩy từ backend (`corrId = 0`), ví dụ phòng bắt đầu, phiên bị thu hồi |

Xong khi: bảng mã nằm ở `frame.h` và `backend/frame.js`, README §4 cập nhật, có test client gửi `0x5F` nhận `FORBIDDEN_TYPE`.

### G2 · Thư viện kết nối phía client trong Electron (Must, rủi ro lớn nhất)

`frontend/` hiện là Next.js chạy trong trình duyệt (`frontend/package.json` không có Electron). **Trang web không mở được socket TCP thô**, nên không nói chuyện thẳng với gateway được. Hai cách:

1. **(Đề xuất)** Đóng gói frontend trong Electron. Tiến trình main dùng `node:net` + tái dùng `backend/frame.js` để giữ kết nối TCP; renderer gọi qua `ipcRenderer.invoke`. Đúng với đặc tả (“app desktop Electron + React”), gateway giữ nguyên.
2. Thêm WebSocket vào gateway. Phải tự cài handshake HTTP, SHA-1, cắt frame WebSocket trong C, khoảng 400 dòng mới. Chỉ nên chọn nếu nhóm quyết định chạy bằng trình duyệt.

Module client (main process) cần làm:

- Kết nối, gửi `HELLO`, nhận `connId` và `serverNow`.
- Gán `corrId` tăng dần, bảng `corrId → promise`, tự hết hạn sau 6 s (dài hơn `TIMEOUT` 5 s của gateway để nhận lỗi rõ ràng từ gateway trước).
- `PING` mỗi 10 s. Độ lệch đồng hồ = `serverNow − (t_gửi + t_nhận)/2`, lấy mẫu có RTT nhỏ nhất (FR-30).
- Mất kết nối: hiện dải báo, nối lại với backoff 0,5 → 1 → 2 → 4 s (trần 5 s), `HELLO` lại rồi gửi lại token phiên (FR-05, NFR-07).
- Hộp đợi đáp án chưa được xác nhận. Mỗi lần lưu mang số thứ tự tăng dần theo câu để backend bỏ lần cũ đến sau (FR-28 “A → B → C ra C”, NFR-05).

Xong khi: app thật nối được gateway; rút cáp 60 s rồi cắm lại không mất đáp án; chỉnh giờ máy lệch 5 phút mà đồng hồ vẫn đúng.

### G3 · Đăng nhập gắn với kết nối, thu hồi phiên (Must, phần lớn ở backend)

Gateway chỉ biết `connId`. Backend giữ `connId → userId` sau khi đăng nhập thành công, xóa khi nhận `IPC_CONN_CLOSE`. Phiên bị thu hồi (FR-04, FR-08) thì backend đẩy tin `0x6x SESSION_REVOKED` qua `IPC_SEND` (đáp ứng ≤ 2 s) và bỏ qua mọi yêu cầu sau đó từ `connId` cũ. **Không cần thêm lệnh IPC để đóng kết nối**: app tự về màn hình đăng nhập khi nhận tin. Chỉ thêm `IPC_CLOSE (0x53)` nếu thử nghiệm cho thấy app cũ vẫn gửi đáp án.

### G4 · Gửi một tin cho cả phòng (Should, chỉ làm nếu G5 đo thấy chậm)

Bắt đầu phòng 50 người = 50 `IPC_SEND`, mỗi cái vài KB đề. Tổng < 1 MB, gateway xử lý trong một vòng lặp. Chưa làm `IPC_SEND_MANY` cho tới khi số đo NFR-03 vượt 2 s.

### G5 · Công cụ giả lập 250 thí sinh (Must cho kiểm thử tải, F22)

Script Python (đã có khung kết nối trong `test/test_server.py`) hoặc Node (dùng `backend/frame.js`), chạy N kết nối, mỗi kết nối: `HELLO`, `PING` 10 s, gửi lưu đáp án ngẫu nhiên 1–5 s/lần, ghi thời gian từng lượt đi-về.

Đo và đối chiếu: NFR-01 (250 kết nối trong 15 phút, không rớt), NFR-02 (p95 < 300 ms, p99 < 1 s), NFR-04 (250 lần nộp cùng lúc xong ≤ 60 s), NFR-08 (rút 1 kết nối giả lập bằng `iptables DROP`, đo thời gian tới `IPC_CONN_CLOSE`).

### G6 · Số liệu cho Server Console (Could, FR-43)

Gateway in một dòng thống kê mỗi 5 s (số kết nối, yêu cầu đang chờ, byte vào/ra, số lần `TIMEOUT`/`BUSY`) hoặc gửi cho backend bằng một tin IPC. Đặc tả cho lệch ≤ 5 s nên chu kỳ 5 s là đủ.

### G7 · Nhỏ, làm khi đụng tới

- `MAX_CLIENT 300` so với 250 thí sinh + giảng viên + admin + kết nối cũ chưa hết hạn khi thí sinh nối lại: còn dư khoảng 40. Ổn với 5 phòng; nếu FR-42 cho tăng giới hạn thì phải tăng theo.
- Giới hạn 10 kết nối/IP: đúng cho phòng lab mỗi máy một IP. Nếu lab đi qua NAT thì phải đặt `-i 0`. Cần hỏi trước buổi thi thử.

## 5. Thứ tự và tiêu chí xong

| Bước | Việc | Phụ thuộc | Xong khi |
|---|---|---|---|
| 1 | G1 bảng mã + sửa chặn `0x50–0x5F` | — | Đã xong: `make test` 41/41 |
| 2 | G2 client Electron (song song với backend làm đăng nhập) | 1 | Demo app nối gateway, rút cáp, lệch giờ |
| 3 | G3 phiên gắn `connId` | 1, backend đăng nhập | Đăng nhập máy 2 → máy 1 nhận thông báo ≤ 2 s |
| 4 | G5 giả lập 250 thí sinh | 1 | Bảng số đo NFR-01/02/04/08  |
| 5 | G4, G6 tùy số đo và thời gian | 4 | — |

## 6. Rủi ro cần nhóm biết

- **Mật khẩu đi dạng rõ trên LAN.** Không có TLS, nên bắt gói Wireshark (cách kiểm tra NFR-09) sẽ thấy mật khẩu lúc đăng nhập. NFR-09 chỉ đòi *đáp án đúng* không bị gửi xuống, nên đặc tả vẫn đạt; nhưng nếu giảng viên hỏi thì cần trả lời: TLS nằm ngoài phạm vi, hoặc thêm TLS ở client và gateway (OpenSSL, tốn công đáng kể với `poll` non-blocking).
- **Gateway là điểm sập duy nhất.** Gateway khởi động lại thì mọi client mất kết nối và phải nối lại, đăng nhập lại bằng token (G2). Đáp án đã báo “Đã lưu” không mất vì nằm ở backend/CSDL, phần chưa lưu nằm trong hộp đợi ở client.
- **G2 là việc lớn nhất và chưa ai bắt đầu**: frontend hiện chưa phải Electron.

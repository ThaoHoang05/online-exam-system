# Gateway – mã nguồn `src/`

Gateway là server TCP một luồng của hệ thống thi trực tuyến. Nó nhận kết nối từ client (thí sinh, giảng viên, admin), cắt luồng byte thành các **frame** có độ dài, xử lý từng frame và trả lời. Ở bước hiện tại server mới có các lệnh nền tảng: chào (`HELLO`), heartbeat (`PING`), thử đường truyền (`ECHO`) và đóng (`BYE`). Các lệnh nghiệp vụ (`ROOM_*`, `ANSWER_*`...) sẽ thêm sau trên cùng khung này.

```bash
cd gateway
make                 # build server, client, test_frame
./server 5500        # chạy server
./client 127.0.0.1 5500
make test            # unit test + kiểm thử tích hợp
make asan            # build lại server/client với AddressSanitizer + UBSan
```

## 1. Cấu trúc thư mục

| File | Vai trò |
|---|---|
| `frame.h` / `frame.c` | Giao thức: định dạng frame, mã loại thông điệp, cắt và dựng header. Hàm thuần, không đụng socket. |
| `stream.h` / `stream.c` | Bộ đệm đọc co giãn (4 KB → tối đa vừa 1 frame lớn nhất). |
| `conn.h` / `conn.c` | Một kết nối phía server: socket non-blocking, bộ đệm đọc, hàng đợi ghi, trạng thái đóng. |
| `server.c` | Vòng lặp `poll()`, accept, đọc, phân loại frame, đóng kết nối. |
| `client.c` | Client dòng lệnh để thử giao thức bằng tay. |
| `test/test_frame.c` | Unit test cho `frameParse` / `frameWriteHeader` (không cần mạng). |
| `test/test_server.py` | Kiểm thử tích hợp: tự bật server và chạy 13 kịch bản. |
| `server_iterative.c` | **Bản cũ** (bước 1): server lặp, một client. Không có trong Makefile. |
| `server_step3.c` | **Bản cũ** (bước 3): poll, tin tách bằng `\n`. Không có trong Makefile và **không còn biên dịch được** với `stream.h` hiện tại. |

Phụ thuộc giữa các module (mũi tên = "dùng"):

```
server.c ──► conn.c ──► stream.c ──► frame.h
   │                                    ▲
   └────────────────────► frame.c ──────┘
client.c ──► stream.c, frame.c          (client không dùng conn.c: socket blocking)
```

## 2. Giao thức frame

Mọi thông điệp hai chiều đều có cùng khung:

```
 0         4      5          9
 +---------+------+----------+----------------------+
 | length  | type | corrId   | payload (JSON)       |
 | 4 byte  | 1    | 4 byte   | length - 5 byte      |
 +---------+------+----------+----------------------+
```

- `length`, `corrId`: số nguyên không dấu **big-endian**.
- `length` = 1 + 4 + độ dài payload, **không** tính 4 byte của chính nó. Hợp lệ khi `5 ≤ length ≤ 5 + 1 MB`.
- `corrId`: client tự đánh số, server trả lời bằng **đúng corrId của yêu cầu**, nhờ đó client ghép được câu hỏi với câu trả lời.
- Payload là JSON, có thể rỗng.

| Mã | Tên | Chiều | Payload |
|---|---|---|---|
| `0x01` | HELLO | C → S | `{"version":1}` |
| `0x02` | HELLO_OK | S → C | `{"serverNow":<ms>,"connId":<id>}` |
| `0x03` | PING | C → S | `{}` |
| `0x04` | PONG | S → C | `{"serverNow":<ms>}` |
| `0x05` | ECHO | C → S | bất kỳ |
| `0x06` | ECHO_OK | S → C | đúng payload đã gửi |
| `0x07` | BYE | C → S | `{}` |
| `0x08` | BYE_OK | S → C | `{}`, gửi xong thì server đóng |
| `0x7F` | ERROR | S → C | `{"code":"UNKNOWN_TYPE"}` |

`serverNow` là giờ server tính bằng mili giây kể từ 1970, để client đồng bộ đồng hồ (cần cho đếm giờ làm bài).

## 3. Logic server

### 3.1 Dữ liệu chính

```c
struct pollfd fds[MAX_CLIENT + 1];        // fds[0] = socket nghe, fds[1..300] = client
struct Conn  *clientConn[MAX_CLIENT + 1]; // clientConn[i] đi cùng fds[i]; NULL = ô trống
```

`MAX_CLIENT = 300` (5 phòng × 50 thí sinh, cộng giảng viên, admin và dư cho kết nối lại). Mỗi kết nối có một `connId` **tự tăng**, không dùng `fd` làm danh tính, vì hệ điều hành dùng lại số `fd` sau khi đóng.

### 3.2 Vòng lặp chính (`main`)

```
khởi tạo: socket → SO_REUSEADDR → bind → listen(512) → non-blocking
lặp mãi:
  1. Với mỗi client: events = POLLIN, thêm POLLOUT nếu hàng đợi ghi còn dữ liệu
  2. poll(..., -1)                          chờ tới khi có sự kiện
  3. fds[0] có POLLIN → acceptClients()
  4. Với mỗi client có revents:
       POLLNVAL               → đánh dấu đóng ngay
       POLLOUT                → connFlush()       gửi tiếp phần còn lại
       POLLIN/POLLERR/POLLHUP → handleRead()      (nếu chưa bị đánh dấu đóng)
  5. Cuối vòng: đóng thật các kết nối có
       closing == CONN_CLOSE_NOW, hoặc
       closing == CONN_CLOSE_AFTER_FLUSH và hàng đợi ghi đã rỗng
```

Hai quyết định thiết kế quan trọng:

- **Chỉ bật `POLLOUT` khi có dữ liệu chờ gửi.** Socket gần như luôn ghi được, nên bật thường trực thì `poll` trả về liên tục và CPU chạy 100%.
- **Đánh dấu rồi mới đóng ở cuối vòng.** Mọi hàm giữa vòng chỉ đặt `conn->closing`, không `close`/`free`. Như vậy không có chỗ nào còn cầm con trỏ `Conn` đã giải phóng, và `fd` được đóng đúng một lần (trong `connFree`).

### 3.3 Nhận kết nối (`acceptClients`)

Socket nghe là non-blocking nên `accept` được gọi lặp đến `EAGAIN`, để nhận hết một loạt kết nối đến cùng lúc trong một lần `poll`. Mỗi kết nối vào ô trống đầu tiên. Hết ô thì in `SERVER is full` và đóng ngay kết nối mới.

### 3.4 Đọc và cắt frame (`handleRead`)

```
lặp:
  dst = streamWritePtr(&c->in)        lấy chỗ trống, tự nhân đôi bộ đệm khi đầy
  n = recv(dst)
    n == 0           → client ngắt       → đóng ngay
    EINTR            → đọc lại
    EAGAIN           → hết dữ liệu       → return, chờ poll
    lỗi khác         → đóng ngay
  c->in.len += n
  off = 0
  lặp: frameParse(c->in.data + off)
    NEED_MORE  → thoát, giữ phần dở
    BAD        → đóng ngay (không còn biết frame sau bắt đầu ở đâu)
    OK         → handleFrame(), off += used; nếu đã bị đánh dấu đóng → return
  streamConsume(&c->in, off)          dời bộ đệm MỘT lần sau khi cắt hết
```

Cách này xử lý được cả hai trường hợp đặc trưng của TCP:

- **Gói tách:** một frame đến thành nhiều lần `recv` → `NEED_MORE`, phần dở nằm lại trong bộ đệm.
- **Gói dính:** nhiều frame trong một lần `recv` → vòng trong cắt lần lượt.

`frameParse` kiểm tra `length` **ngay khi đọc được 4 byte đầu**, không chờ đủ thân. Nhờ vậy một kẻ gửi `length = 0x7FFFFFFF` bị đóng ngay thay vì làm server chờ và giữ RAM.

### 3.5 Xử lý frame (`handleFrame`)

| Nhận | Trả | Ghi chú |
|---|---|---|
| HELLO | HELLO_OK | kèm `serverNow`, `connId` |
| PING | PONG | kèm `serverNow` |
| ECHO | ECHO_OK | trả nguyên payload |
| BYE | BYE_OK | đánh dấu `CONN_CLOSE_AFTER_FLUSH`: gửi xong BYE_OK mới đóng |
| loại khác | ERROR `UNKNOWN_TYPE` | **không** đóng, vì ranh giới frame vẫn đúng |

`f->payload` trỏ thẳng vào bộ đệm đọc (không copy) nên chỉ dùng được trong `handleFrame`. `connSendFrame` copy payload vào hàng đợi ghi ngay, nên ECHO an toàn.

### 3.6 Gửi (`conn.c`)

```
connSendFrame → frameWriteHeader → enqueue(header, payload)
enqueue: nếu outLen + mới > OUT_HIGH (≈1 MB) → đóng ngay (client đọc quá chậm)
         realloc, nối header + payload vào cuối hàng đợi
         connFlush(): send lặp đến khi hết hoặc EAGAIN
```

- Gửi thử **ngay** khi xếp hàng, nên trường hợp thường gặp không cần chờ `POLLOUT`.
- Phần còn dư (kernel đầy) nằm trong `conn->out`. Vòng sau `poll` bật `POLLOUT` và `connFlush` gửi tiếp.
- `MSG_NOSIGNAL`: client đóng ngang không làm server chết vì `SIGPIPE`.

### 3.7 Vòng đời một kết nối

```
accept ──► CONN_OPEN ──BYE──► CONN_CLOSE_AFTER_FLUSH ──hàng đợi rỗng──► connClose
              │
              └── ngắt / lỗi recv / lỗi send / frame sai / bộ đệm đầy / hàng đợi > 1 MB
                                  ──► CONN_CLOSE_NOW ──cuối vòng──► connClose
```

### 3.8 Giới hạn bộ nhớ

| Thứ | Giới hạn | Khi vượt |
|---|---|---|
| Payload một frame | 1 MB (`FRAME_MAX_PAYLOAD`) | `FRAME_BAD` → đóng |
| Bộ đệm đọc | 4 KB, nhân đôi đến vừa 1 frame lớn nhất | không bao giờ vượt nhờ kiểm tra length |
| Hàng đợi ghi | ≈1 MB (`OUT_HIGH`) | đóng kết nối |

Bộ đệm đọc và hàng đợi ghi được **trả RAM khi rỗng**. Vì thế sau một frame 1 MB, 300 kết nối không giữ 300 MB.

## 4. Logic client (`client.c`)

Client dùng socket **blocking** và chạy tuần tự:

```
connect → gửi HELLO
lặp:
  recvFrame()  nhận một frame, in ra; BYE_OK → thoát
  đọc một dòng từ bàn phím:
    "Exit"  → BYE
    "/ping" → PING
    "/bad"  → loại 0x55 (thử nhánh ERROR)
    còn lại → ECHO {"text":"<dòng đã escape JSON>"}
  sendFrame()
```

`recvFrame` dùng chung `frameParse` và `StreamBuffer` với server, nên client cũng chịu được gói tách và gói dính. Client chạy theo nhịp "một gửi, một nhận". Nếu sau này server chủ động đẩy tin (vd: thông báo đổi đề), client sẽ phải chuyển sang `poll` cả `stdin` và socket.

## 5. Kiểm thử

`make test` chạy:

1. `./test_frame`: tách byte, dính 2 frame, length giả (quá lớn/quá nhỏ), payload rỗng, big-endian, biên 1 MB.
2. `python3 src/test/test_server.py ./server`: bật server (log vào `server_test.log`) và kiểm tra:
   HELLO/PING, dính 3 frame, gửi từng byte, loại lạ, payload 512 KB, BYE, length giả,
   ô dùng lại không dính dữ liệu cũ, đủ 300 client và client 301 bị từ chối,
   client đọc chậm (20.000 frame), client không đọc (bị đóng khi vượt 1 MB),
   server không crash, log không có lỗi ASan/UBSan.

Muốn kiểm tra lỗi bộ nhớ trong kịch bản tích hợp thì chạy `make asan` trước `make test`.

## 6. Quy ước code

### Đặt tên

| Loại | Quy ước | Ví dụ |
|---|---|---|
| Hàm, biến | `camelCase`; hàm public có tiền tố module | `frameParse`, `streamConsume`, `connSendFrame` |
| Hàm nội bộ | `static`, không cần tiền tố | `enqueue`, `readBe32`, `handleRead` |
| Struct | `PascalCase`, dùng kèm từ khóa `struct` | `struct Frame`, `struct Conn` |
| Macro, hằng, enum | `UPPER_SNAKE_CASE`, tiền tố module | `FRAME_MAX_PAYLOAD`, `CONN_CLOSE_NOW`, `MSG_PING` |
| Header guard | `TEN_FILE_H` | `FRAME_H` |

### Comment cho hàm

- Hàm **public**: tài liệu đầy đủ đặt ở **file `.h`**. File `.c` không lặp lại.
- Hàm **`static`** và `main`: tài liệu đặt ngay trên định nghĩa trong file `.c`.
- Dạng Doxygen, viết tiếng Việt:

```c
/**
 * @brief  Một câu: hàm làm gì.
 * @param  ten   Ý nghĩa. Tham số ghi ra thì đánh dấu [out].
 * @return Từng giá trị trả về và ý nghĩa của nó.
 * @note   Điều người gọi phải biết: ai giải phóng bộ nhớ, con trỏ hết hạn khi nào,
 *         hàm có đổi trạng thái nào khác không.
 */
```

- Comment trong thân hàm giải thích **vì sao**, không kể lại code làm gì.
- File Python (`test_server.py`) dùng docstring kiểu Google (`Args:` / `Returns:`).

### Mã trả về và xử lý lỗi

- Hàm có thể lỗi trả `int`: `0` (hoặc `1`) là thành công, `-1` là lỗi. Giá trị có nhiều nghĩa thì dùng macro có tên (`FRAME_OK` / `FRAME_NEED_MORE` / `FRAME_BAD`).
- Hàm trả con trỏ thì trả `NULL` khi lỗi.
- Lỗi lời gọi hệ thống in bằng `perror("tên_hàm")`.
- Socket non-blocking: `EINTR` thì thử lại, `EAGAIN`/`EWOULDBLOCK` thì dừng và chờ `poll`, lỗi khác thì đóng kết nối.
- Phía server **không bao giờ** `close`/`free` kết nối giữa vòng lặp: chỉ đặt `conn->closing`, việc đóng làm ở cuối vòng.

### Bộ nhớ

- Ai cấp phát thì có hàm giải phóng tương ứng (`connNew`/`connFree`, `streamInit`/`streamFree`).
- Con trỏ "mượn" (như `Frame.payload`) phải ghi rõ trong `@note` khi nào hết hạn.
- Số nguyên trên đường truyền luôn đọc/ghi từng byte qua `readBe32`/`writeBe32`, không ép kiểu con trỏ.

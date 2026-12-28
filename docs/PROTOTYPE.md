# Prototype: truyền file tin cậy trên TCP bằng khung nhị phân + cửa sổ trượt

Tài liệu này đặc tả lại HW7 (C, Linux) để dùng làm khuôn mẫu cho dự án khác.
Mã gốc: `proto.h`, `net.c`, `util.c`, `server.c` (~510 dòng), `client.c` (~420 dòng), `tests/run_tests.sh`.

## 1. Bài toán

- Client/server TCP, server `fork` mỗi client.
- Hai chức năng:
  1. **Gửi xâu** (≤ 1024 ký tự): server tính MD5, tách ra chữ cái và chữ số rồi gửi lại.
  2. **Gửi file** (kích thước bất kỳ, kể cả 0 byte): chia thành chunk 4096 byte, truyền bằng **cửa sổ trượt kiểu TCP** chạy *trên* TCP. Server ghi file ra đĩa, gửi lại MD5, client so sánh và in `Check: Match/Mismatch`.
- Vì TCP vốn đã tin cậy, cả hai phía có **giả lập lỗi**: client làm mất hoặc làm hỏng DATA theo %, server bỏ ACK theo % và đọc chậm (DrainMs) để tạo áp lực luồng.

CLI:
```
./server Port [BufferChunks=16] [DrainMs=0] [AckLoss%=0]
./client IP Port [Loss%=0] [Corrupt%=0]
```
Tham số sai thì in `Usage:` và thoát với mã ≠ 0, trước khi tạo socket.

## 2. Khung tin (wire format)

Header 16 byte, **big-endian**, theo sau là `len` byte payload:

| Byte | Trường | Ghi chú |
|---|---|---|
| 0 | type | xem bảng dưới |
| 1 | flags | luôn 0 |
| 2–3 | wnd | số ô trống của bộ đệm server (chỉ có nghĩa trong ACK) |
| 4–7 | seq | chỉ số chunk / ACK tích lũy |
| 8–11 | len | ≤ `MAX_PAYLOAD` = 4096 + 512 |
| 12–15 | crc32 | CRC32 (IEEE, 0xEDB88320) tính trên byte 0–11 nối với payload |

Ghi/đọc bằng `put16/32/64`, `get16/32/64` (không ghi thẳng struct ra socket).

| type | Hướng | Payload / ý nghĩa |
|---|---|---|
| 0x01 STR | C→S | xâu |
| 0x02 LETTERS, 0x03 DIGITS | S→C | các chữ cái / chữ số của MD5 |
| 0x04 ERR | S→C | thông báo lỗi dạng văn bản |
| 0x10 FBEGIN | C→S | 8 byte size + tên file (1–255 byte, không chứa `/` `\` `\0`, khác `.` và `..`) |
| 0x11 DATA | C→S | seq = chỉ số chunk, payload = dữ liệu chunk |
| 0x12 ACK | S→C | seq = chunk đầu tiên chưa nhận, wnd = số ô còn trống |
| 0x13 PROBE | C→S | dò cửa sổ khi wnd = 0 |
| 0x14 FEND | C→S | seq = tổng số chunk |
| 0x15 FMD5 | S→C | 32 ký tự hex IN HOA |

### `recv_frame`, mã trả về
- `RF_EOF`: bên kia đóng đúng ở ranh giới khung.
- `RF_ERR`: lỗi I/O hoặc bị đứt giữa khung.
- `RF_PROTO`: `len > MAX_PAYLOAD`. **Không đọc payload**, đóng kết nối.
- `RF_CRC`: **đọc hết payload rồi mới** kiểm CRC, nhờ vậy luồng byte không bị lệch khung. Bên nhận bỏ qua khung im lặng, không ACK.
- `send_all`/`recv_all`: lặp cho tới khi đủ n byte, thử lại khi gặp `EINTR`, gửi với `MSG_NOSIGNAL`.

## 3. Hằng số

```
CHUNK_SIZE 4096   MAX_STR 1024   MAX_NAME 255   DEFAULT_BUF 16
MAX_INFLIGHT 256  RTO_INIT_MS 200  RTO_MAX_MS 3000
PERSIST_MS 200    IDLE_MS 30000   DUP_ACK_THRESHOLD 3   FBEGIN_TIMEOUT 5000
```

## 4. Phía nhận (server `handleFile`)

Trạng thái: bộ đệm vòng `ring[B][CHUNK]`, mảng cờ `have[B]`, `expected` (chunk đầu tiên chưa nhận), `nextWrite` (chunk tiếp theo cần ghi ra đĩa), MD5 tính dần.
RAM chỉ là O(B), không phụ thuộc kích thước file.

1. Nhận FBEGIN: kiểm tên file → `open(O_TRUNC)` → gửi `ACK(seq=0, wnd=B)`. ACK đầu tiên này **không** bị áp AckLoss.
2. Vòng lặp:
   - Nếu `nextWrite < expected` và đã đủ `DrainMs` từ lần ghi trước: `pwrite` một chunk, `md5_update`, giải phóng ô. Nếu trước đó cửa sổ là 0 thì **gửi ngay ACK** báo cửa sổ đã mở lại.
   - Ngược lại, `poll()` tới mốc gần nhất: lần ghi kế tiếp, hoặc `lastRx + 30 s`. **Không dùng `sleep`**, nên trong lúc chờ vẫn nhận và ACK được.
   - DATA `s`:
     - `s < expected` hoặc ô đã có dữ liệu: đếm là *duplicate*.
     - `s >= nextWrite + B`: đếm là *outside window*.
     - Sai độ dài chunk: lỗi giao thức, hủy.
     - Còn lại: chép vào ô `s % B`, rồi tăng `expected` qua mọi ô liên tiếp đã có.
     - **Sau mọi DATA có CRC đúng** gửi `ACK(expected, nextWrite + B - expected)`.
   - PROBE: gửi lại ACK hiện tại.
   - FEND: kiểm tra `seq == total == expected`, ghi nốt phần còn lại (bỏ qua DrainMs), gửi FMD5.
3. Hủy (mất kết nối, im lặng 30 s, lỗi ghi): `unlink` file dở, in lý do.
4. In thống kê: duplicate, out-of-order, bad CRC, outside window, số ACK đã gửi và đã bỏ, đỉnh bộ đệm, số lần báo cửa sổ 0.

## 5. Phía gửi (client `sendFile`)

Trạng thái: `base` (chunk cũ nhất chưa được ACK), `next` (chunk sắp gửi), `edge = ack.seq + ack.wnd`, `rto`, `dupAcks`, `lastWnd`.

1. Tính MD5 file trước (đọc theo khối). Gửi FBEGIN, `poll` chờ ACK hoặc ERR tối đa 5 s.
2. Vòng `while base < total`:
   - **Gửi** khi `next < total && next < edge && next < base + MAX_INFLIGHT`. Gửi chunk mà `base == next` thì bật timer RTO.
   - `sendChunk`: mỗi lần gửi hoặc gửi lại đều **`pread` từ đĩa** (không cache). Loss% thì không gọi `send` nhưng vẫn tính là một lần truyền. Corrupt% thì lật 1 byte payload **sau khi** đã tính CRC.
   - **Một `poll()` duy nhất** chờ tới mốc gần nhất, theo `CLOCK_MONOTONIC`:
     - Còn chunk chưa ACK: mốc là RTO. Hết hạn thì gửi lại `base`, `rto *= 2` (trần `RTO_MAX`), đặt `dupAcks = 0`.
     - Cửa sổ 0 (`base == next && next >= edge`): cứ `PERSIST_MS` gửi một PROBE.
   - Nhận ACK:
     - `seq < base`: bỏ qua.
     - `seq > base`: trượt `base`, đặt `rto = RTO_INIT`, đặt lại timer.
     - `seq == base`, **cùng `wnd`** và còn chunk đang bay: `dupAcks++`. Đủ 3 thì **fast retransmit** chunk `base`.
       Phải so cả `wnd`: ACK chỉ báo cửa sổ mở lại không phải dấu hiệu mất gói.
     - Luôn cập nhật `edge` và `lastWnd`.
3. Gửi FEND, nhận FMD5 (bỏ qua các ACK đến trễ), so MD5, in thống kê: số lần truyền, timeout, fast retransmit, số gói mất/hỏng giả lập, số PROBE, thời gian, MB/s.

## 6. Server: phần khung

- `socket → SO_REUSEADDR → bind → listen → accept + fork`. Dùng `sigaction(SIGCHLD, SIG_IGN)` để kernel tự dọn tiến trình con.
- Mỗi tiến trình con: `TCP_NODELAY`, `srand` riêng. Vòng `recv_frame` rồi rẽ nhánh theo `type`. Gặp `RF_PROTO` thì đóng kết nối; `RF_CRC` thì bỏ qua khung đó.
- Tên file lưu: `received_files/<ip>_<port>_<name>`.
- Lỗi do client gây ra (tên file sai, xâu sai) thì gửi ERR và **phục vụ tiếp**, không đóng kết nối.

## 7. Build và kiểm thử

- `gcc -Wall -Wextra -Werror -O2 -std=gnu11 -D_FILE_OFFSET_BITS=64 ... -lcrypto` (MD5 dùng OpenSSL EVP).
- `make asan`: build với `-fsanitize=address,undefined`.
- `tests/run_tests.sh [n...]` có 15 kịch bản: tham số CLI, CRC, xâu, truyền không lỗi, bộ nhớ không tăng theo cỡ file, mất gói, hỏng gói, mất ACK, tổng hợp lỗi, kiểm soát luồng (DrainMs + cửa sổ 0), tên file độc hại, khung lỗi (`tests/raw_client.py`), ngắt giữa chừng, im lặng 30 s, hai client đồng thời, thoát.
  Mỗi kịch bản kiểm `Check: Match` và đối chiếu các số trong log.

## 8. Các quyết định đáng giữ khi port sang dự án khác

1. Đóng khung có độ dài + CRC. Đọc hết payload trước khi kiểm CRC để không lệch luồng.
2. Event loop dùng một `poll` với timeout = mốc hẹn gần nhất. Không `sleep`, không busy-wait.
3. Bộ đệm vòng cỡ cố định ở bên nhận. `wnd` quảng bá = số ô trống thật, nhờ đó có kiểm soát luồng.
4. Bên gửi không giữ dữ liệu: gửi lại thì đọc lại từ nguồn (`pread`).
5. ACK tích lũy, RTO nhân đôi, fast retransmit sau 3 ACK trùng (xét cả `wnd`), PROBE khi cửa sổ 0.
6. Lớp giả lập lỗi tách riêng, bật bằng tham số CLI, để kiểm thử được mà không cần mạng thật.
7. Có MD5 đầu-cuối làm bằng chứng cuối cùng rằng file nhận đúng.

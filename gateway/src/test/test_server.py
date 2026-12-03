"""Kiểm thử tích hợp server frame. Chạy: python3 test/test_server.py ./server [port]
Script tự bật server, chạy từng kịch bản, in OK/FAIL, rồi tắt server.
Dùng nhiều địa chỉ nguồn 127.0.x.y (Linux cho phép) để thử giới hạn theo IP."""
import os
import signal
import socket
import struct
import subprocess
import sys
import time

SERVER = sys.argv[1] if len(sys.argv) > 1 else "./server"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 5700
MAX_CLIENT = 300

HELLO, HELLO_OK, PING, PONG, ECHO, ECHO_OK, BYE, BYE_OK, ERROR = 1, 2, 3, 4, 5, 6, 7, 8, 0x7F
passed = failed = 0


def check(cond, name, detail=""):
    global passed, failed
    if cond:
        passed += 1
        print(f"  OK   {name}")
    else:
        failed += 1
        print(f"  FAIL {name} {detail}")


def frame(t, corr, payload=b"{}"):
    return struct.pack(">IBI", 5 + len(payload), t, corr) + payload


def conn(rcvbuf=None, src=None, port=None):
    s = socket.socket()
    if rcvbuf:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, rcvbuf)
    if src:
        s.bind((src, 0))
    s.connect(("127.0.0.1", port or PORT))
    return s


def read_frames(s, n, timeout=5):
    """Đọc đúng n frame, tự ghép khi gói bị tách hoặc dính."""
    s.settimeout(timeout)
    buf, out = b"", []
    while len(out) < n:
        while len(buf) >= 4 and len(buf) - 4 >= struct.unpack(">I", buf[:4])[0]:
            length = struct.unpack(">I", buf[:4])[0]
            t, corr = struct.unpack(">BI", buf[4:9])
            out.append((t, corr, buf[9:4 + length]))
            buf = buf[4 + length:]
            if len(out) == n:
                return out
        d = s.recv(65536)
        if not d:
            break
        buf += d
    return out


def closed_by_server(s, timeout=3):
    s.settimeout(timeout)
    try:
        while True:
            if s.recv(65536) == b"":
                return True
    except (ConnectionResetError, BrokenPipeError):
        return True
    except socket.timeout:
        return False


def start_server(args, port, logname, leaks=False):
    env = dict(os.environ, ASAN_OPTIONS="detect_leaks=%d:verify_asan_link_order=0" % (1 if leaks else 0))
    log = open(logname, "w")
    srv = subprocess.Popen([SERVER] + args + [str(port)], stdout=log, stderr=subprocess.STDOUT, env=env)
    time.sleep(0.8)
    return srv, log


def main():
    srv, log = start_server([], PORT, "server_test.log")
    try:
        print(f"Kiem thu tich hop {SERVER}:")

        # 1. HELLO -> HELLO_OK có serverNow, corrId khớp
        s = conn()
        s.sendall(frame(HELLO, 1, b'{"version":1}'))
        r = read_frames(s, 1)
        check(r and r[0][0] == HELLO_OK and r[0][1] == 1 and b"serverNow" in r[0][2],
              "HELLO -> HELLO_OK, corrId 1, co serverNow", r)

        # 2. PING -> PONG
        s.sendall(frame(PING, 2))
        r = read_frames(s, 1)
        check(r and r[0][0] == PONG and r[0][1] == 2, "PING -> PONG, corrId 2", r)

        # 3. Gói dính: 3 frame trong một lần gửi
        s.sendall(frame(ECHO, 10, b'{"n":1}') + frame(ECHO, 11, b'{"n":2}') + frame(ECHO, 12, b'{"n":3}'))
        r = read_frames(s, 3)
        check([x[1] for x in r] == [10, 11, 12] and all(x[0] == ECHO_OK for x in r),
              "dinh goi: 3 frame -> 3 ECHO_OK dung thu tu", r)

        # 4. Gói tách: gửi từng byte
        data = frame(ECHO, 20, b'{"text":"tung-byte"}')
        for b in data:
            s.send(bytes([b]))
            time.sleep(0.002)
        r = read_frames(s, 1)
        check(r and r[0] == (ECHO_OK, 20, b'{"text":"tung-byte"}'), "tach goi: gui tung byte -> ghep dung", r)

        # 5. Loại lạ -> ERROR nhưng kết nối vẫn dùng tiếp được
        s.sendall(frame(0x55, 30))
        r = read_frames(s, 1)
        s.sendall(frame(PING, 31))
        r2 = read_frames(s, 1)
        check(r and r[0][0] == ERROR and b"UNKNOWN_TYPE" in r[0][2] and r2 and r2[0][0] == PONG,
              "loai la -> ERROR UNKNOWN_TYPE, ket noi van song", (r, r2))

        # 6. Payload lớn 512 KB (bộ đệm đọc phải tự nới rộng)
        big = b'{"x":"' + b"a" * (512 * 1024) + b'"}'
        s.sendall(frame(ECHO, 40, big))
        r = read_frames(s, 1, timeout=10)
        check(r and r[0][1] == 40 and r[0][2] == big, "payload 512 KB -> tra ve nguyen ven")

        # 7. BYE -> BYE_OK rồi server đóng
        s.sendall(frame(BYE, 50))
        r = read_frames(s, 1)
        check(r and r[0][0] == BYE_OK and closed_by_server(s), "BYE -> BYE_OK roi server dong", r)
        s.close()

        # 8. Độ dài giả 0x7FFFFFFF -> đóng ngay, không chờ 2 GB
        s = conn()
        s.sendall(struct.pack(">I", 0x7FFFFFFF) + b"\x05")
        check(closed_by_server(s), "do dai gia 0x7FFFFFFF -> bi dong ngay")
        s.close()

        # 9. Độ dài < 5 -> đóng
        s = conn()
        s.sendall(struct.pack(">I", 3))
        check(closed_by_server(s), "do dai 3 (< 5) -> bi dong")
        s.close()

        # 10. Ô dùng lại không còn dữ liệu dở của người trước
        a = conn()
        a.sendall(frame(ECHO, 1, b'{"cu":1}')[:7])   # gửi dở 7 byte rồi bỏ đi
        time.sleep(0.2)
        a.close()
        time.sleep(0.2)
        b = conn()
        b.sendall(frame(ECHO, 60, b'{"moi":1}'))
        r = read_frames(b, 1)
        check(r and r[0] == (ECHO_OK, 60, b'{"moi":1}'), "o dung lai: khong dinh du lieu cu", r)
        b.close()
        time.sleep(0.3)

        # 11. Đủ 300 client cùng lúc (30 IP x 10), client 301 bị từ chối
        cs = [conn(src=f"127.0.1.{k // 10 + 1}") for k in range(MAX_CLIENT)]
        time.sleep(0.5)
        cs[-1].sendall(frame(PING, 70))
        r = read_frames(cs[-1], 1)
        extra = conn(src="127.0.2.1")
        check(r and r[0][0] == PONG and closed_by_server(extra), "300 client: client 300 duoc tra loi, 301 bi tu choi")
        extra.close()
        # 300 client mỗi người PING một lần, tất cả nhận PONG đúng corrId
        for k, c in enumerate(cs):
            c.sendall(frame(PING, 1000 + k))
        ok = all((read_frames(c, 1) or [(0, 0, b"")])[0][:2] == (PONG, 1000 + k) for k, c in enumerate(cs))
        check(ok, "300 client cung PING -> 300 PONG dung corrId")
        for c in cs:
            c.close()
        time.sleep(0.5)

        # 12. Client đọc chậm: 20.000 frame, chờ 1 s mới đọc -> nhận đủ
        s = conn(rcvbuf=4096)
        s.sendall(b"".join(frame(ECHO, k, b'{"m":1}') for k in range(20000)))
        time.sleep(1)
        r = read_frames(s, 20000, timeout=15)
        check(len(r) == 20000 and r[-1][1] == 19999, f"doc cham: nhan {len(r)}/20000, dung thu tu")
        s.close()

        # 13. Client không bao giờ đọc: hàng đợi ghi vượt 1 MB -> bị đóng, server vẫn sống
        s = conn(rcvbuf=4096)
        chunk = b"".join(frame(ECHO, k, b'{"x":"' + b"b" * 1000 + b'"}') for k in range(1000))
        got_closed = False
        try:
            s.settimeout(15)
            for _ in range(200):
                s.sendall(chunk)
        except (ConnectionResetError, BrokenPipeError, socket.timeout):
            got_closed = True
        s.close()
        time.sleep(0.3)
        t = conn()
        t.sendall(frame(PING, 80))
        r = read_frames(t, 1)
        check(got_closed and r and r[0][0] == PONG, "khong doc -> bi dong khi vuot 1 MB; server van song")
        t.close()

        # 14. Giới hạn 10 kết nối mỗi IP: cái thứ 11 bị đóng, IP khác vẫn vào được
        same = [conn(src="127.0.3.1") for _ in range(10)]
        time.sleep(0.3)
        eleventh = conn(src="127.0.3.1")
        other = conn(src="127.0.3.2")
        other.sendall(frame(PING, 90))
        r = read_frames(other, 1)
        same[0].sendall(frame(PING, 91))
        r0 = read_frames(same[0], 1)
        check(closed_by_server(eleventh) and r and r[0][0] == PONG and r0 and r0[0][0] == PONG,
              "gioi han IP: ket noi thu 11 bi dong, IP khac va 10 ket noi dau van dung duoc")
        for x in same + [eleventh, other]:
            x.close()

        alive = srv.poll() is None
        check(alive, "server khong crash sau toan bo kich ban")
    finally:
        srv.send_signal(signal.SIGTERM)
        code = srv.wait(timeout=10)
        log.close()

    with open("server_test.log") as f:
        text = f.read()
    check("nodelay=1 keepalive=1 idle=10 intvl=5 cnt=3 user_timeout=30000" in text,
          "tuy chon TCP doc lai tu kernel dung: nodelay, keepalive 10/5/3, user_timeout 30 s")
    check(code == 0 and "server stopped" in text, f"SIGTERM -> tat gon, ma thoat {code}")
    asan = "AddressSanitizer" in text or "runtime error" in text
    check(not asan, "log server khong co loi AddressSanitizer / UBSan")

    # --- Lần chạy thứ hai: hết giờ chờ rút ngắn (-t 3 -f 2) + kiểm tra rò bộ nhớ khi tắt ---
    port2 = PORT + 1
    srv, log = start_server(["-t", "3", "-f", "2"], port2, "server_timeout.log", leaks=True)
    try:
        quiet = conn(port=port2)                       # không gửi gì
        pinger = conn(port=port2)                      # PING mỗi giây
        half = conn(port=port2)
        half.sendall(frame(ECHO, 1, b'{"x":1}')[:6])  # gửi dở 6 byte rồi im
        t0 = time.time()
        pinger_ok = True
        for k in range(6):
            pinger.sendall(frame(PING, k))
            if not read_frames(pinger, 1):
                pinger_ok = False
            time.sleep(1)
        half_closed = closed_by_server(half, timeout=0.5)
        quiet_closed = closed_by_server(quiet, timeout=0.5)
        check(quiet_closed, "idle: im lang qua 3 s -> bi dong")
        check(half_closed, "frame do: gui do qua 2 s -> bi dong")
        check(pinger_ok, f"PING moi giay -> van song sau {time.time() - t0:.0f} s")
        keep = [conn(port=port2) for _ in range(3)]   # để server phải đóng chúng khi tắt
        time.sleep(0.3)
    finally:
        srv.send_signal(signal.SIGINT)
        code = srv.wait(timeout=15)
        log.close()
    with open("server_timeout.log") as f:
        text = f.read()
    check("idle timeout" in text and "frame not completed" in text, "log ghi dung ly do dong")
    check(code == 0 and "closed 4 connections" in text,
          f"SIGINT -> dong 4 ket noi con lai, ma thoat {code}")
    check("LeakSanitizer" not in text and "AddressSanitizer" not in text,
          "tat server khong ro bo nho (LeakSanitizer)")

    print(f"test_server: {passed} OK, {failed} FAIL")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()

"""Kiểm thử tích hợp gateway + backend. Chạy: python3 test/test_server.py ./server [port]
Script tự bật backend Node.js (EXAM_TEST=1) và gateway, chạy từng kịch bản, in OK/FAIL, rồi tắt hết.
Dùng nhiều địa chỉ nguồn 127.0.x.y (Linux cho phép) để thử giới hạn theo IP."""
import hashlib
import json
import os
import signal
import socket
import struct
import subprocess
import sys
import time

SERVER = sys.argv[1] if len(sys.argv) > 1 else "./server"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 5700
HERE = os.path.dirname(os.path.abspath(__file__))
BACKEND_JS = os.path.join(HERE, "..", "..", "backend", "backend.js")
SOCK = f"/tmp/exam-test-{PORT}.sock"
MAX_CLIENT = 300

HELLO, HELLO_OK, PING, PONG, ECHO, ECHO_OK, BYE, BYE_OK, NOTICE, ERROR = 1, 2, 3, 4, 5, 6, 7, 8, 9, 0x7F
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
    head = struct.pack(">IBI", 37 + len(payload), t, corr)
    return head + hashlib.sha256(head + payload).digest() + payload


def js(obj):
    return json.dumps(obj, separators=(",", ":")).encode()


def conn(rcvbuf=None, src=None, port=None):
    s = socket.socket()
    if rcvbuf:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, rcvbuf)
    if src:
        s.bind((src, 0))
    s.connect(("127.0.0.1", port or PORT))
    return s


class Reader:
    """Giữ phần dở giữa các lần đọc của MỘT socket (frame có thể vắt qua hai lần gọi)."""
    bufs = {}

    @classmethod
    def frames(cls, s, n, timeout=5):
        s.settimeout(timeout)
        buf = cls.bufs.get(s.fileno(), b"")
        out = []
        try:
            while True:
                while len(out) < n and len(buf) >= 4 and len(buf) - 4 >= struct.unpack(">I", buf[:4])[0]:
                    length = struct.unpack(">I", buf[:4])[0]
                    t, corr = struct.unpack(">BI", buf[4:9])
                    head, digest, payload = buf[:9], buf[9:41], buf[41:4 + length]
                    assert hashlib.sha256(head + payload).digest() == digest, "server gui sai SHA-256"
                    out.append((t, corr, payload))
                    buf = buf[4 + length:]
                if len(out) >= n:
                    break
                d = s.recv(65536)
                if not d:
                    break
                buf += d
        except socket.timeout:
            pass
        cls.bufs[s.fileno()] = buf
        return out


def read_frames(s, n, timeout=5):
    return Reader.frames(s, n, timeout)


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


def start_backend(logname):
    env = dict(os.environ, EXAM_TEST="1")
    env.pop("DATABASE_URL", None)   # bài thử này không cần CSDL
    log = open(logname, "a")
    if os.path.exists(SOCK):
        os.unlink(SOCK)  # socket cũ còn sót thì không biết backend mới đã lên chưa
    p = subprocess.Popen(["node", BACKEND_JS, "--socket", SOCK], stdout=log, stderr=subprocess.STDOUT, env=env)
    # node có thể khởi động chậm (vd. VS Code JavaScript Debug Terminal gắn debugger):
    # chờ tới khi backend thật sự tạo socket, tối đa 10 s
    deadline = time.time() + 10
    while not os.path.exists(SOCK) and time.time() < deadline and p.poll() is None:
        time.sleep(0.05)
    time.sleep(0.1)
    return p, log


def start_server(args, port, logname, leaks=False):
    env = dict(os.environ, ASAN_OPTIONS="detect_leaks=%d:verify_asan_link_order=0" % (1 if leaks else 0))
    log = open(logname, "w")
    srv = subprocess.Popen([SERVER] + args + [str(port)], stdout=log, stderr=subprocess.STDOUT, env=env)
    time.sleep(0.8)
    return srv, log


def read_file(name):
    with open(name) as f:
        return f.read()


def main():
    open("backend_test.log", "w").close()
    be, belog = start_backend("backend_test.log")
    srv, log = start_server(["-b", SOCK], PORT, "server_test.log")
    try:
        print(f"Kiem thu tich hop {SERVER} + backend Node.js:")

        # ---------- Phần của bước 5-6 (ECHO giờ đi qua backend) ----------
        s = conn()
        s.sendall(frame(HELLO, 1, b'{"version":1}'))
        r = read_frames(s, 1)
        check(r and r[0][0] == HELLO_OK and r[0][1] == 1 and b'"backend":true' in r[0][2],
              "HELLO -> HELLO_OK, corrId 1, backend:true", r)

        s.sendall(frame(PING, 2))
        r = read_frames(s, 1)
        check(r and r[0][0] == PONG and r[0][1] == 2, "PING -> PONG (gateway tu tra loi)", r)

        s.sendall(frame(ECHO, 10, b'{"n":1}') + frame(ECHO, 11, b'{"n":2}') + frame(ECHO, 12, b'{"n":3}'))
        r = read_frames(s, 3)
        check([x[1] for x in r] == [10, 11, 12] and all(x[0] == ECHO_OK for x in r),
              "dinh goi: 3 ECHO -> 3 ECHO_OK tu backend, dung corrId", r)

        data = frame(ECHO, 20, b'{"text":"tung-byte"}')
        for b in data:
            s.send(bytes([b]))
            time.sleep(0.002)
        r = read_frames(s, 1)
        check(r and r[0] == (ECHO_OK, 20, b'{"text":"tung-byte"}'), "tach goi: gui tung byte -> ghep dung", r)

        s.sendall(frame(0x4E, 30))
        r = read_frames(s, 1)
        s.sendall(frame(PING, 31))
        r2 = read_frames(s, 1)
        check(r and r[0][0] == ERROR and b"UNAUTHENTICATED" in r[0][2] and r2 and r2[0][0] == PONG,
              "loai la khi chua dang nhap -> backend tra ERROR UNAUTHENTICATED, ket noi van song", (r, r2))

        big = b'{"x":"' + b"a" * (512 * 1024) + b'"}'
        s.sendall(frame(ECHO, 40, big))
        r = read_frames(s, 1, timeout=10)
        check(r and r[0][1] == 40 and r[0][2] == big, "payload 512 KB qua gateway -> backend -> ve nguyen ven")

        s.sendall(frame(BYE, 50))
        r = read_frames(s, 1)
        check(r and r[0][0] == BYE_OK and closed_by_server(s), "BYE -> BYE_OK roi server dong", r)
        s.close()

        s = conn()
        s.sendall(struct.pack(">I", 0x7FFFFFFF) + b"\x05")
        check(closed_by_server(s), "do dai gia 0x7FFFFFFF -> bi dong ngay")
        s.close()
        s = conn()
        s.sendall(struct.pack(">I", 3))
        check(closed_by_server(s), "do dai 3 (< 37) -> bi dong")
        s.close()

        good = frame(ECHO, 55, b'{"diem":5}')
        for what, bad in (("payload", good.replace(b"5}", b"9}")), ("corrId", good[:8] + b"\x38" + good[9:])):
            s = conn()
            s.sendall(bad)
            check(read_frames(s, 1, timeout=2) == [] and closed_by_server(s), f"sua {what} giua duong -> sai SHA-256, bi dong")
            s.close()

        a = conn()
        a.sendall(frame(ECHO, 1, b'{"cu":1}')[:7])
        time.sleep(0.2)
        a.close()
        time.sleep(0.2)
        b = conn()
        b.sendall(frame(ECHO, 60, b'{"moi":1}'))
        r = read_frames(b, 1)
        check(r and r[0] == (ECHO_OK, 60, b'{"moi":1}'), "o dung lai: khong dinh du lieu cu", r)
        b.close()
        time.sleep(0.3)

        cs = [conn(src=f"127.0.1.{k // 10 + 1}") for k in range(MAX_CLIENT)]
        time.sleep(0.5)
        cs[-1].sendall(frame(PING, 70))
        r = read_frames(cs[-1], 1)
        extra = conn(src="127.0.2.1")
        check(r and r[0][0] == PONG and closed_by_server(extra), "300 client: client 300 duoc tra loi, 301 bi tu choi")
        extra.close()
        for k, c in enumerate(cs):
            c.sendall(frame(ECHO, 1000 + k, js({"k": k})))
        ok = all((read_frames(c, 1) or [(0, 0, b"")])[0][:2] == (ECHO_OK, 1000 + k) for k, c in enumerate(cs))
        check(ok, "300 client cung ECHO qua backend -> 300 ECHO_OK dung nguoi, dung corrId")
        for c in cs:
            c.close()
        time.sleep(0.5)

        s = conn(rcvbuf=4096)
        t0 = time.time()
        s.sendall(b"".join(frame(ECHO, k, b'{"m":1}') for k in range(20000)))
        time.sleep(1)
        r = read_frames(s, 20000, timeout=30)
        check(len(r) == 20000 and [x[1] for x in r] == list(range(20000)) and all(x[0] == ECHO_OK for x in r),
              f"doc cham + backpressure: 20000 ECHO -> {len(r)} ECHO_OK dung thu tu, khong BUSY ({time.time() - t0:.1f} s)")
        s.close()

        s = conn(rcvbuf=4096)
        chunk = b"".join(frame(ECHO, k, b'{"x":"' + b"b" * 1000 + b'"}') for k in range(1000))
        got_closed = False
        try:
            s.settimeout(20)
            for _ in range(300):
                s.sendall(chunk)
        except (ConnectionResetError, BrokenPipeError, socket.timeout):
            got_closed = True
        s.close()
        time.sleep(0.3)
        t = conn()
        t.sendall(frame(PING, 80))
        r = read_frames(t, 1)
        check(got_closed and r and r[0][0] == PONG, "khong doc -> bi dong khi hang doi vuot 1 MB; server van song")
        t.close()

        same = [conn(src="127.0.3.1") for _ in range(10)]
        time.sleep(0.3)
        eleventh = conn(src="127.0.3.1")
        other = conn(src="127.0.3.2")
        other.sendall(frame(PING, 90))
        r = read_frames(other, 1)
        same[0].sendall(frame(PING, 91))
        r0 = read_frames(same[0], 1)
        check(closed_by_server(eleventh) and r and r[0][0] == PONG and r0 and r0[0][0] == PONG,
              "gioi han IP: ket noi thu 11 bi dong, IP khac van vao duoc")
        for x in same + [eleventh, other]:
            x.close()
        time.sleep(0.3)

        # ---------- Bước 7: đường IPC tới backend ----------
        gw = read_file("server_test.log")
        check("connected to backend" in gw and "peer pid=" in gw,
              "gateway noi backend qua Unix socket, kiem tra SO_PEERCRED (pid/uid)")

        a, b = conn(), conn()
        a.sendall(frame(HELLO, 1))
        b.sendall(frame(HELLO, 1))
        id_a = json.loads(read_frames(a, 1)[0][2])["connId"]
        read_frames(b, 1)
        time.sleep(0.3)
        check(f"#{id_a} 127.0.0.1 online" in read_file("backend_test.log"),
              "backend nhan IPC_CONN_OPEN kem connId va IP")

        a.sendall(frame(ECHO, 5, js({"pushAll": "phong 1 bat dau"})))
        ra = read_frames(a, 2)
        rb = read_frames(b, 1)
        types_a = sorted(x[0] for x in ra)
        check(rb and rb[0][0] == NOTICE and rb[0][1] == 0 and b"phong 1 bat dau" in rb[0][2]
              and types_a == [ECHO_OK, NOTICE],
              "backend day NOTICE (IPC_SEND) toi client khac, corrId 0", (ra, rb))

        a.sendall(frame(ECHO, 6, b"day khong phai json"))
        r = read_frames(a, 1)
        check(r and r[0][0] == ERROR and r[0][1] == 6 and b"BAD_REQUEST" in r[0][2],
              "payload khong phai JSON -> backend tra ERROR BAD_REQUEST", r)

        a.sendall(frame(0x50, 7, b"\x00" * 9))
        r = read_frames(a, 1)
        check(r and r[0][0] == ERROR and b"FORBIDDEN_TYPE" in r[0][2],
              "client gui loai IPC_SEND -> gateway chan FORBIDDEN_TYPE", r)

        # Chặn theo cả dải 0x50-0x5F, còn 0x4F (cuối dải nghiệp vụ) vẫn tới backend
        a.sendall(frame(0x5F, 71, b"{}") + frame(0x4F, 72, b"{}") + frame(0x60, 73, b"{}"))
        r = read_frames(a, 3)
        got = {f[1]: f[2] for f in r} if r else {}
        check(b"FORBIDDEN_TYPE" in got.get(71, b"") and b"UNAUTHENTICATED" in got.get(72, b"")
              and b"UNAUTHENTICATED" in got.get(73, b""),
              "dai IPC 0x5F bi chan, 0x4F va 0x60 van chuyen sang backend", r)

        t0 = time.time()
        a.sendall(frame(ECHO, 8, js({"delayMs": 7000})))
        r = read_frames(a, 1, timeout=10)
        dt = time.time() - t0
        check(r and r[0][0] == ERROR and r[0][1] == 8 and b"TIMEOUT" in r[0][2] and 4.5 < dt < 7,
              f"backend cham 7 s -> ERROR TIMEOUT sau {dt:.1f} s", r)
        a.sendall(frame(PING, 9))
        r = read_frames(a, 1)
        check(r and r[0][0] == PONG, "sau TIMEOUT ket noi van dung duoc", r)
        # backend trả lời ở mốc ~7 s kể từ t0: chờ tới khi log có dòng đó (tối đa 4 s)
        deadline = time.time() + 4
        while "late or unknown reply" not in read_file("server_test.log") and time.time() < deadline:
            time.sleep(0.1)
        check("late or unknown reply" in read_file("server_test.log"),
              "tra loi den muon (sau TIMEOUT) bi bo, khong gui nham")

        t0 = time.time()
        a.sendall(b"".join(frame(ECHO, 100 + k, js({"delayMs": 300, "k": k})) for k in range(40)))
        r = read_frames(a, 40, timeout=15)
        dt = time.time() - t0
        check(len(r) == 40 and sorted(x[1] for x in r) == list(range(100, 140)) and all(x[0] == ECHO_OK for x in r)
              and dt > 1.2,
              f"backpressure: 40 yeu cau cham 300 ms, toi da 8 dang cho -> xong sau {dt:.1f} s (>= 5 dot)")

        a.sendall(frame(ECHO, 201, js({"delayMs": 200})) + frame(ECHO, 202, b"{}") + frame(BYE, 203))
        r = read_frames(a, 3)
        check([x[0] for x in r] == [ECHO_OK, ECHO_OK, BYE_OK] and r[-1][1] == 203 and closed_by_server(a),
              "BYE cho cac yeu cau dang cho tra loi xong roi moi BYE_OK va dong", r)
        a.close()

        # Backend chết giữa chừng
        b.sendall(frame(ECHO, 300, js({"delayMs": 3000})))
        time.sleep(0.3)
        t0 = time.time()
        be.send_signal(signal.SIGKILL)
        be.wait()
        r = read_frames(b, 1, timeout=4)
        dt = time.time() - t0
        check(r and r[0][0] == ERROR and r[0][1] == 300 and b"SERVICE_UNAVAILABLE" in r[0][2] and dt < 1.5,
              f"backend bi kill -> yeu cau dang cho nhan SERVICE_UNAVAILABLE sau {dt:.2f} s", r)
        b.sendall(frame(ECHO, 301) + frame(PING, 302))
        r = read_frames(b, 2)
        check(len(r) == 2 and r[0][0] == ERROR and b"SERVICE_UNAVAILABLE" in r[0][2] and r[1][0] == PONG,
              "backend sap: ECHO -> SERVICE_UNAVAILABLE ngay, PING van PONG, ket noi giu nguyen", r)

        be, belog2 = start_backend("backend_test.log")
        ok = False
        for _ in range(30):
            b.sendall(frame(ECHO, 400, b'{"lai":1}'))
            r = read_frames(b, 1)
            if r and r[0][0] == ECHO_OK:
                ok = True
                break
            time.sleep(0.2)
        check(ok, "backend chay lai -> gateway tu noi lai, ECHO hoat dong tiep")
        time.sleep(0.3)
        check("resent CONN_OPEN" in read_file("server_test.log") and
              read_file("backend_test.log").count("online") >= 2,
              "sau khi noi lai, gateway gui lai danh sach client dang online cho backend")
        b.close()

        check(srv.poll() is None, "gateway khong crash sau toan bo kich ban")
    finally:
        srv.send_signal(signal.SIGTERM)
        code = srv.wait(timeout=10)
        log.close()
        if be.poll() is None:
            be.send_signal(signal.SIGTERM)
            be.wait(timeout=5)

    text = read_file("server_test.log")
    check("nodelay=1 keepalive=1 idle=10 intvl=5 cnt=3 user_timeout=30000" in text,
          "tuy chon TCP doc lai tu kernel dung")
    check("\x1b" not in text, "log ghi ra file khong co ma mau")
    check(code == 0 and "server stopped" in text, f"SIGTERM -> tat gon, ma thoat {code}")
    check("AddressSanitizer" not in text and "runtime error" not in text, "log gateway khong co loi ASan / UBSan")

    # --- Lần chạy thứ hai: hết giờ chờ rút ngắn, không có backend, kiểm tra rò bộ nhớ khi tắt ---
    port2 = PORT + 1
    srv, log = start_server(["-t", "3", "-f", "2", "-b", f"/tmp/khong-co-backend-{PORT}.sock"], port2,
                            "server_timeout.log", leaks=True)
    try:
        quiet = conn(port=port2)
        pinger = conn(port=port2)
        half = conn(port=port2)
        half.sendall(frame(ECHO, 1, b'{"x":1}')[:6])
        nob = conn(port=port2)
        nob.sendall(frame(ECHO, 2))
        r = read_frames(nob, 1)
        check(r and r[0][0] == ERROR and b"SERVICE_UNAVAILABLE" in r[0][2],
              "khong co backend: gateway van chay, ECHO -> SERVICE_UNAVAILABLE", r)
        nob.close()
        t0 = time.time()
        pinger_ok = True
        for k in range(6):
            pinger.sendall(frame(PING, k))
            if not read_frames(pinger, 1):
                pinger_ok = False
            time.sleep(1)
        check(closed_by_server(quiet, timeout=0.5), "idle: im lang qua 3 s -> bi dong")
        check(closed_by_server(half, timeout=0.5), "frame do: gui do qua 2 s -> bi dong")
        check(pinger_ok, f"PING moi giay -> van song sau {time.time() - t0:.0f} s")
        keep = [conn(port=port2) for _ in range(3)]
        time.sleep(0.3)
    finally:
        srv.send_signal(signal.SIGINT)
        code = srv.wait(timeout=15)
        log.close()
    text = read_file("server_timeout.log")
    check("idle timeout" in text and "frame not completed" in text, "log ghi dung ly do dong")
    check(code == 0 and "closed 4 connections" in text, f"SIGINT -> dong 4 ket noi con lai, ma thoat {code}")
    check("LeakSanitizer" not in text and "AddressSanitizer" not in text, "tat gateway khong ro bo nho (LeakSanitizer)")

    print(f"test_server: {passed} OK, {failed} FAIL")
    sys.exit(0 if failed == 0 else 1)


if __name__ == "__main__":
    main()

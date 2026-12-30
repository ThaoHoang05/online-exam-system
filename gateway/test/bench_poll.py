"""Đo gateway (poll) khi giữ 10 và 300 kết nối. Chạy: cd gateway && make && python3 test/bench_poll.py [./server] [port]
Mỗi mức đo hai trường hợp, chỉ dùng PING (gateway tự trả lời, không lẫn thời gian của backend):
  - 1 kết nối gửi, còn lại im lặng: thấy riêng cái giá của việc poll() phải duyệt thêm fd;
  - mọi kết nối cùng gửi một lượt: thấy độ trễ khi cả phòng thi bấm cùng lúc."""
import hashlib
import os
import resource
import socket
import statistics
import struct
import subprocess
import sys
import time

SERVER = sys.argv[1] if len(sys.argv) > 1 else "./server"
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 5800
SECONDS = 5
head = struct.pack(">IBI", 39, 3, 1)
PING = head + hashlib.sha256(head + b"{}").digest() + b"{}"


def recv_frame(s):
    buf = b""
    while len(buf) < 4 or len(buf) < 4 + struct.unpack(">I", buf[:4])[0]:
        d = s.recv(4096)
        if not d:
            raise ConnectionError("gateway dong ket noi")
        buf += d
    assert buf[4] == 4, "khong phai PONG"


def cpu(pid):
    """Giây CPU (user + kernel) tiến trình đã dùng."""
    f = open(f"/proc/{pid}/stat").read().rsplit(")", 1)[1].split()
    return (int(f[11]) + int(f[12])) / os.sysconf("SC_CLK_TCK")


def measure(pid, socks):
    rtt, c0, t0 = [], cpu(pid), time.perf_counter()
    while time.perf_counter() - t0 < SECONDS:
        t = time.perf_counter()
        for s in socks:
            s.sendall(PING)
        for s in socks:
            recv_frame(s)
            rtt.append((time.perf_counter() - t) * 1e6)
    wall = time.perf_counter() - t0
    rtt.sort()
    n = len(rtt)
    return statistics.median(rtt), rtt[int(n * .99)], n / wall, (cpu(pid) - c0) / n * 1e6


def main():
    soft, hard = resource.getrlimit(resource.RLIMIT_NOFILE)
    resource.setrlimit(resource.RLIMIT_NOFILE, (min(1024, hard), hard))
    gw = subprocess.Popen([SERVER, "-i", "0", "-t", "120", "-b", "/tmp/khong-co-backend.sock", str(PORT)],
                          stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        time.sleep(0.5)
        print("ket noi | gui     | p50 (us) | p99 (us) | PING/s | CPU gateway/PING (us)")
        socks = []
        for n in (10, 300):
            while len(socks) < n:
                socks.append(socket.create_connection(("127.0.0.1", PORT), timeout=5))
            for name, group in (("1", socks[:1]), ("tat ca", socks)):
                p50, p99, rate, c = measure(gw.pid, group)
                print(f"{n:7} | {name:7} | {p50:8.0f} | {p99:8.0f} | {rate:6.0f} | {c:5.1f}")
        c0 = cpu(gw.pid)
        time.sleep(SECONDS)
        print(f"300 ket noi im lang: {(cpu(gw.pid) - c0) / SECONDS * 100:.1f}% mot nhan CPU")
    finally:
        gw.terminate()
        gw.wait()


main()

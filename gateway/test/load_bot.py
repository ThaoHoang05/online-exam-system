"""CV-24: Công cụ bot giả lập thí sinh (dựa trên gateway/test/test_server.py).

Chạy mẫu (khi đã bật backend + gateway):
    python3 gateway/test/load_bot.py --host 127.0.0.1 --port 5500 --bots 50 --duration 10

Khi Ngân hoàn thành dải lệnh phòng thi (0x40) & bài làm (0x60), điền thêm mã lệnh vào
MSG_ROOM_JOIN / MSG_EXAM_SAVE / MSG_EXAM_SUBMIT và chạy với --room-code <MA_PHONG>.
"""
import argparse
import hashlib
import json
import socket
import statistics
import struct
import threading
import time

MSG_HELLO = 0x01
MSG_HELLO_OK = 0x02
MSG_PING = 0x03
MSG_PONG = 0x04
MSG_BYE = 0x07
MSG_NOTICE = 0x09
MSG_AUTH_LOGIN = 0x10
MSG_AUTH_LOGIN_OK = 0x11
MSG_ERROR = 0x7F


def encode_frame(msg_type: int, corr_id: int, payload: dict) -> bytes:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    head = struct.pack(">IBI", 37 + len(body), msg_type, corr_id)
    return head + hashlib.sha256(head + body).digest() + body


class FrameSocket:
    def __init__(self, host: str, port: int, timeout: float = 10.0):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        self.buf = bytearray()
        self.corr = 1

    def close(self):
        try:
            self.sock.close()
        except OSError:
            pass

    def _read_one(self):
        while True:
            if len(self.buf) >= 4:
                length = struct.unpack(">I", self.buf[:4])[0]
                if len(self.buf) - 4 >= length:
                    msg_type, corr_id = struct.unpack(">BI", self.buf[4:9])
                    raw = bytes(self.buf[41:4 + length])
                    del self.buf[:4 + length]
                    data = json.loads(raw.decode("utf-8")) if raw else {}
                    return msg_type, corr_id, data
            chunk = self.sock.recv(65536)
            if not chunk:
                raise ConnectionError("socket closed by gateway")
            self.buf.extend(chunk)

    def request(self, msg_type: int, payload: dict):
        cid = self.corr
        self.corr += 1
        t0 = time.perf_counter()
        self.sock.sendall(encode_frame(msg_type, cid, payload))
        while True:
            rtype, rcid, data = self._read_one()
            if rcid == 0 or rtype == MSG_NOTICE:
                continue
            if rcid == cid:
                latency_ms = (time.perf_counter() - t0) * 1000.0
                return rtype, data, latency_ms


def percentile(sorted_vals, pct: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * pct
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def run_bot(bot_idx: int, args, results: list, lock: threading.Lock):
    login = f"{args.prefix}{args.start + bot_idx:03d}"
    latencies = []
    errors = 0
    login_ok = False
    client = None
    try:
        client = FrameSocket(args.host, args.port, timeout=15.0)
        rtype, _, ms = client.request(MSG_HELLO, {"protocol": 1})
        latencies.append(ms)
        if rtype != MSG_HELLO_OK:
            errors += 1

        rtype, data, ms = client.request(MSG_AUTH_LOGIN, {"login": login, "password": args.password})
        latencies.append(ms)
        if rtype == MSG_AUTH_LOGIN_OK:
            login_ok = True
        else:
            errors += 1

        # Vòng lặp giữ kết nối & đo độ trễ heartbeat (sẵn sàng gắn EXAM_SAVE_ANSWER sau CV-25/CV-26)
        deadline = time.monotonic() + args.duration
        while time.monotonic() < deadline:
            time.sleep(args.think_ms / 1000.0)
            rtype, _, ms = client.request(MSG_PING, {})
            latencies.append(ms)
            if rtype != MSG_PONG:
                errors += 1

        client.request(MSG_BYE, {})
    except Exception:
        errors += 1
    finally:
        if client is not None:
            client.close()
        with lock:
            results.append({"login": login, "login_ok": login_ok, "latencies": latencies, "errors": errors})


def main():
    p = argparse.ArgumentParser(description="CV-24 Student Load Bot")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=5500)
    p.add_argument("--bots", type=int, default=50)
    p.add_argument("--prefix", default="sv")
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--password", default="ExamDemo123")
    p.add_argument("--duration", type=float, default=5.0, help="Thời gian giữ phiên mỗi bot (giây)")
    p.add_argument("--think-ms", type=int, default=500, help="Khoảng nghỉ giữa các gói (ms)")
    args = p.parse_args()

    results = []
    lock = threading.Lock()
    threads = [threading.Thread(target=run_bot, args=(i, args, results, lock), daemon=True) for i in range(args.bots)]

    t_start = time.perf_counter()
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - t_start

    all_lat = sorted(ms for r in results for ms in r["latencies"])
    ok_logins = sum(1 for r in results if r["login_ok"])
    total_err = sum(r["errors"] for r in results)

    print(f"=== CV-24 Bot Report ({args.bots} bots, {elapsed:.2f}s) ===")
    print(f"Login OK : {ok_logins}/{args.bots}")
    print(f"Requests : {len(all_lat)} | Errors: {total_err}")
    if all_lat:
        print(
            f"Latency  : min={all_lat[0]:.1f}ms | avg={statistics.mean(all_lat):.1f}ms | "
            f"p50={percentile(all_lat, 0.50):.1f}ms | p95={percentile(all_lat, 0.95):.1f}ms | "
            f"p99={percentile(all_lat, 0.99):.1f}ms | max={all_lat[-1]:.1f}ms"
        )


if __name__ == "__main__":
    main()

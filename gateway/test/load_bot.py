"""CV-24 / H13: Công cụ bot giả lập thí sinh thi trọn vòng đời qua Gateway C.

Chế độ mặc định (`--mode exam`):
  HELLO -> AUTH_LOGIN -> ROOM_LIST (tự tìm phòng RUNNING) -> ATTEMPT_START/STATE
  -> ATTEMPT_SAVE_ANSWER (từng câu, có đổi đáp án & gắn cờ) -> ATTEMPT_SUBMIT -> BYE

Ví dụ chạy 250 bot trên 5 phòng song song (50 SV/phòng):
    python gateway/test/load_bot.py --host 127.0.0.1 --port 5500 --bots 250 --password ExamDemo123

Chế độ heartbeat thuần (`--mode ping`):
    python gateway/test/load_bot.py --host 127.0.0.1 --port 5500 --bots 50 --mode ping --duration 10
"""
import argparse
import hashlib
import json
import random
import socket
import statistics
import struct
import threading
import time
from collections import defaultdict

MSG_HELLO = 0x01
MSG_HELLO_OK = 0x02
MSG_PING = 0x03
MSG_PONG = 0x04
MSG_BYE = 0x07
MSG_NOTICE = 0x09

MSG_AUTH_LOGIN = 0x10
MSG_AUTH_LOGIN_OK = 0x11

MSG_ROOM_LIST = 0x40
MSG_ROOM_LIST_OK = 0x41

MSG_ATTEMPT_START = 0x60
MSG_ATTEMPT_START_OK = 0x61
MSG_ATTEMPT_STATE = 0x62
MSG_ATTEMPT_STATE_OK = 0x63
MSG_ATTEMPT_SAVE_ANSWER = 0x64
MSG_ATTEMPT_SAVE_ANSWER_OK = 0x65
MSG_ATTEMPT_SUBMIT = 0x66
MSG_ATTEMPT_SUBMIT_OK = 0x67

MSG_ERROR = 0x7F

CMD_NAMES = {
    MSG_HELLO: "HELLO",
    MSG_AUTH_LOGIN: "AUTH_LOGIN",
    MSG_PING: "PING",
    MSG_ROOM_LIST: "ROOM_LIST",
    MSG_ATTEMPT_START: "ATTEMPT_START",
    MSG_ATTEMPT_STATE: "ATTEMPT_STATE",
    MSG_ATTEMPT_SAVE_ANSWER: "SAVE_ANSWER",
    MSG_ATTEMPT_SUBMIT: "SUBMIT",
    MSG_BYE: "BYE",
}


def encode_frame(msg_type: int, corr_id: int, payload: dict) -> bytes:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    head = struct.pack(">IBI", 37 + len(body), msg_type, corr_id)
    return head + hashlib.sha256(head + body).digest() + body


class FrameSocket:
    def __init__(self, host: str, port: int, timeout: float = 15.0):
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
                if length < 37 or length > 1024 * 1024 + 37:
                    raise ValueError(f"invalid frame length: {length}")
                if len(self.buf) - 4 >= length:
                    head = bytes(self.buf[:9])
                    digest = bytes(self.buf[9:41])
                    raw = bytes(self.buf[41:4 + length])
                    del self.buf[:4 + length]
                    expected = hashlib.sha256(head + raw).digest()
                    if digest != expected:
                        raise ValueError("bad SHA-256 checksum on incoming frame")
                    msg_type, corr_id = struct.unpack(">BI", head[4:9])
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


def sleep_jitter(base_ms: int, rng: random.Random):
    if base_ms <= 0:
        return
    factor = rng.uniform(0.6, 1.4)
    time.sleep((base_ms * factor) / 1000.0)


def pick_option_ids(question: dict, rng: random.Random) -> list:
    options = question.get("options") or []
    opt_ids = [o.get("id") for o in options if isinstance(o, dict) and isinstance(o.get("id"), str)]
    if not opt_ids:
        return []
    qtype = question.get("questionType", "SINGLE_CHOICE")
    if qtype == "MULTIPLE_CHOICE" and len(opt_ids) >= 2:
        k = rng.choice([1, 2])
        return sorted(rng.sample(opt_ids, k))
    return [rng.choice(opt_ids)]


def find_target_room(client: FrameSocket, args, record_fn):
    deadline = time.monotonic() + max(0.0, args.wait_open)
    while True:
        rtype, data, ms = client.request(MSG_ROOM_LIST, {"scope": "STUDENT", "status": "ALL"})
        ok = rtype == MSG_ROOM_LIST_OK
        record_fn("ROOM_LIST", ok, ms)
        if not ok:
            return None

        rooms = data.get("rooms") or []
        if args.room_id:
            match = next((r for r in rooms if r.get("id") == args.room_id), None)
        elif args.room_code:
            match = next((r for r in rooms if r.get("roomCode") == args.room_code), None)
        else:
            # Prefer a RUNNING room that hasn't been submitted yet
            match = next(
                (
                    r for r in rooms
                    if r.get("status") == "RUNNING"
                    and r.get("myAttemptStatus") not in ("SUBMITTED", "AUTO_SUBMITTED")
                ),
                None,
            )

        if match and match.get("status") == "RUNNING":
            return match

        if time.monotonic() >= deadline:
            return match
        time.sleep(1.5)


def run_bot(bot_idx: int, args, results: list, lock: threading.Lock):
    login = f"{args.prefix}{args.start + bot_idx:03d}"
    rng = random.Random(args.seed + bot_idx)
    cmd_stats = defaultdict(lambda: {"ok": 0, "err": 0, "latencies": []})
    login_ok = False
    submitted_ok = False
    score = None
    room_code = None
    fatal_error = None
    client = None

    def record(name: str, ok: bool, ms: float):
        entry = cmd_stats[name]
        entry["latencies"].append(ms)
        if ok:
            entry["ok"] += 1
        else:
            entry["err"] += 1

    try:
        # Stagger initial connection slightly to avoid SYN flood when testing 250 bots
        if args.ramp_ms > 0:
            time.sleep((bot_idx * args.ramp_ms) / 1000.0)

        client = FrameSocket(args.host, args.port, timeout=args.timeout)

        rtype, _, ms = client.request(MSG_HELLO, {"protocol": 1})
        record("HELLO", rtype == MSG_HELLO_OK, ms)
        if rtype != MSG_HELLO_OK:
            fatal_error = "HELLO_FAILED"
            return

        rtype, data, ms = client.request(MSG_AUTH_LOGIN, {"login": login, "password": args.password})
        login_ok = rtype == MSG_AUTH_LOGIN_OK
        record("AUTH_LOGIN", login_ok, ms)
        if not login_ok:
            fatal_error = data.get("code", "LOGIN_FAILED")
            return

        if args.mode == "ping":
            deadline = time.monotonic() + args.duration
            while time.monotonic() < deadline:
                sleep_jitter(args.think_ms, rng)
                rtype, _, ms = client.request(MSG_PING, {})
                record("PING", rtype == MSG_PONG, ms)
        else:
            room = find_target_room(client, args, record)
            if not room or room.get("status") != "RUNNING":
                fatal_error = "NO_RUNNING_ROOM"
                return

            room_id = room["id"]
            room_code = room.get("roomCode")

            # Start attempt (or resume via ATTEMPT_STATE if already in progress)
            rtype, data, ms = client.request(MSG_ATTEMPT_START, {"roomId": room_id})
            if rtype == MSG_ATTEMPT_START_OK:
                record("ATTEMPT_START", True, ms)
                attempt = data.get("attempt") or {}
            else:
                record("ATTEMPT_START", False, ms)
                rtype2, data2, ms2 = client.request(MSG_ATTEMPT_STATE, {"roomId": room_id})
                record("ATTEMPT_STATE", rtype2 == MSG_ATTEMPT_STATE_OK, ms2)
                if rtype2 != MSG_ATTEMPT_STATE_OK:
                    fatal_error = data2.get("code", data.get("code", "ATTEMPT_START_FAILED"))
                    return
                attempt = data2.get("attempt") or {}

            attempt_id = attempt.get("attemptId")
            questions = attempt.get("paperQuestions") or []
            if not attempt_id or not questions:
                fatal_error = "EMPTY_PAPER"
                return

            # Seed seq from any previously saved answers so reconnects never get ignored
            seq_map = {}
            for s in attempt.get("savedAnswers") or []:
                qid = s.get("questionId")
                if qid:
                    seq_map[qid] = max(seq_map.get(qid, 0), int(s.get("seq", 0)))

            # Answer questions one by one with jitter + occasional flag / change
            for q in questions:
                qid = q.get("id")
                if not qid:
                    continue
                chosen = pick_option_ids(q, rng)
                if not chosen:
                    continue

                sleep_jitter(args.think_ms, rng)
                seq_map[qid] = seq_map.get(qid, 0) + 1
                flagged = rng.random() < 0.10

                for _retry in range(3):
                    rtype, resp, ms = client.request(
                        MSG_ATTEMPT_SAVE_ANSWER,
                        {
                            "attemptId": attempt_id,
                            "questionId": qid,
                            "answerValue": {"optionIds": chosen},
                            "flagged": flagged,
                            "seq": seq_map[qid],
                        },
                    )
                    if rtype == MSG_ATTEMPT_SAVE_ANSWER_OK:
                        record("SAVE_ANSWER", True, ms)
                        break
                    # If room is temporarily paused, wait briefly and retry
                    code = resp.get("code")
                    if code in ("ROOM_NOT_RUNNING", "ROOM_PAUSED"):
                        time.sleep(1.5)
                        continue
                    record("SAVE_ANSWER", False, ms)
                    break

                # Simulate changing an answer on a fraction of questions (seq + 1)
                if rng.random() < args.change_ratio:
                    new_chosen = pick_option_ids(q, rng)
                    if new_chosen and new_chosen != chosen:
                        sleep_jitter(max(50, args.think_ms // 2), rng)
                        seq_map[qid] = seq_map.get(qid, 0) + 1
                        rtype, _, ms = client.request(
                            MSG_ATTEMPT_SAVE_ANSWER,
                            {
                                "attemptId": attempt_id,
                                "questionId": qid,
                                "answerValue": {"optionIds": new_chosen},
                                "flagged": flagged,
                                "seq": seq_map[qid],
                            },
                        )
                        record("SAVE_ANSWER", rtype == MSG_ATTEMPT_SAVE_ANSWER_OK, ms)

            # Optionally skip manual submit on the last N bots to verify auto-submit worker
            should_submit = bot_idx < (args.bots - args.skip_submit_count)
            if should_submit:
                rtype, resp, ms = client.request(MSG_ATTEMPT_SUBMIT, {"attemptId": attempt_id})
                submitted_ok = rtype == MSG_ATTEMPT_SUBMIT_OK
                record("SUBMIT", submitted_ok, ms)
                if submitted_ok:
                    att = resp.get("attempt") or {}
                    if isinstance(att.get("score"), (int, float)):
                        score = float(att["score"])

        rtype, _, ms = client.request(MSG_BYE, {})
        record("BYE", True, ms)
    except Exception as exc:
        fatal_error = str(exc)
    finally:
        if client is not None:
            client.close()
        with lock:
            results.append(
                {
                    "login": login,
                    "roomCode": room_code,
                    "login_ok": login_ok,
                    "submitted_ok": submitted_ok,
                    "score": score,
                    "fatal_error": fatal_error,
                    "cmd_stats": {k: dict(v) for k, v in cmd_stats.items()},
                }
            )


def main():
    p = argparse.ArgumentParser(description="CV-24 / H13 Student Exam Load Bot")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=5500)
    p.add_argument("--bots", type=int, default=50)
    p.add_argument("--prefix", default="sv")
    p.add_argument("--start", type=int, default=1)
    p.add_argument("--password", default="ExamDemo123")
    p.add_argument("--mode", choices=["exam", "ping"], default="exam")
    p.add_argument("--room-id", default=None, help="UUID phòng thi cụ thể (tùy chọn)")
    p.add_argument("--room-code", default=None, help="Mã phòng thi cụ thể, vd MMT-RUN1 (tùy chọn)")
    p.add_argument("--wait-open", type=float, default=0.0, help="Số giây chờ phòng WAITING mở thành RUNNING")
    p.add_argument("--duration", type=float, default=5.0, help="Thời gian giữ phiên ở chế độ ping (giây)")
    p.add_argument("--think-ms", type=int, default=200, help="Khoảng nghỉ trung bình giữa mỗi câu/gói (ms)")
    p.add_argument("--ramp-ms", type=int, default=10, help="Giãn cách khởi động mỗi bot (ms)")
    p.add_argument("--change-ratio", type=float, default=0.15, help="Tỷ lệ câu đổi đáp án lần 2 (0..1)")
    p.add_argument("--skip-submit-count", type=int, default=0, help="Số bot cố tình không nộp để test auto-submit")
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--timeout", type=float, default=15.0)
    p.add_argument("--json-out", default=None, help="Xuất báo cáo JSON ra file")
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

    # Aggregate per command
    agg = defaultdict(lambda: {"ok": 0, "err": 0, "latencies": []})
    for r in results:
        for name, st in r["cmd_stats"].items():
            agg[name]["ok"] += st["ok"]
            agg[name]["err"] += st["err"]
            agg[name]["latencies"].extend(st["latencies"])

    all_lat = sorted(ms for st in agg.values() for ms in st["latencies"])
    total_ok = sum(st["ok"] for st in agg.values())
    total_err = sum(st["err"] for st in agg.values())
    login_ok = sum(1 for r in results if r["login_ok"])
    submitted_ok = sum(1 for r in results if r["submitted_ok"])
    scores = [r["score"] for r in results if r["score"] is not None]
    fatal_counts = defaultdict(int)
    for r in results:
        if r["fatal_error"]:
            fatal_counts[r["fatal_error"]] += 1

    print(f"=== CV-24 Load Bot Report (mode={args.mode}, bots={args.bots}, elapsed={elapsed:.2f}s) ===")
    print(f"Login OK    : {login_ok}/{args.bots}")
    if args.mode == "exam":
        print(f"Submitted   : {submitted_ok}/{args.bots} (skipped={args.skip_submit_count})")
        if scores:
            print(f"Avg Score   : {statistics.mean(scores):.2f} / 10 (min={min(scores):.2f}, max={max(scores):.2f})")
    print(f"Total Req   : {total_ok + total_err} | OK: {total_ok} | Err: {total_err} | Throughput: {(total_ok + total_err) / max(0.001, elapsed):.1f} req/s")

    if all_lat:
        print(
            f"Overall Lat : min={all_lat[0]:.1f}ms | avg={statistics.mean(all_lat):.1f}ms | "
            f"p50={percentile(all_lat, 0.50):.1f}ms | p95={percentile(all_lat, 0.95):.1f}ms | "
            f"p99={percentile(all_lat, 0.99):.1f}ms | max={all_lat[-1]:.1f}ms"
        )

    print("\n--- Per Command ---")
    summary_cmds = {}
    for name in ["HELLO", "AUTH_LOGIN", "ROOM_LIST", "ATTEMPT_START", "ATTEMPT_STATE", "SAVE_ANSWER", "SUBMIT", "PING", "BYE"]:
        st = agg.get(name)
        if not st:
            continue
        lats = sorted(st["latencies"])
        info = {
            "ok": st["ok"],
            "err": st["err"],
            "min_ms": round(lats[0], 2) if lats else 0,
            "avg_ms": round(statistics.mean(lats), 2) if lats else 0,
            "p50_ms": round(percentile(lats, 0.50), 2) if lats else 0,
            "p95_ms": round(percentile(lats, 0.95), 2) if lats else 0,
            "p99_ms": round(percentile(lats, 0.99), 2) if lats else 0,
            "max_ms": round(lats[-1], 2) if lats else 0,
        }
        summary_cmds[name] = info
        print(
            f"{name:<14} ok={info['ok']:<5} err={info['err']:<4} "
            f"p50={info['p50_ms']:>6.1f}ms  p95={info['p95_ms']:>6.1f}ms  p99={info['p99_ms']:>6.1f}ms  max={info['max_ms']:>6.1f}ms"
        )

    if fatal_counts:
        print("\n--- Fatal Errors ---")
        for err, cnt in sorted(fatal_counts.items(), key=lambda x: -x[1]):
            print(f"  {err}: {cnt}")

    if args.json_out:
        report = {
            "mode": args.mode,
            "bots": args.bots,
            "elapsed_sec": round(elapsed, 3),
            "login_ok": login_ok,
            "submitted_ok": submitted_ok,
            "avg_score": round(statistics.mean(scores), 2) if scores else None,
            "total_ok": total_ok,
            "total_err": total_err,
            "throughput_rps": round((total_ok + total_err) / max(0.001, elapsed), 2),
            "commands": summary_cmds,
            "fatal_errors": dict(fatal_counts),
        }
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        print(f"\nSaved JSON report -> {args.json_out}")


if __name__ == "__main__":
    main()

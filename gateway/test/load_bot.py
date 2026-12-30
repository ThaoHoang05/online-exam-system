"""CV-24 / H13 & CV-37 / H15: Công cụ kiểm thử tải 250 thí sinh trọn vòng đời qua Gateway C.

Hỗ trợ đầy đủ các kịch bản đặc tả (NFR-01 -> NFR-05):
  1. Vào phòng & nhận đề (5 phòng × 50 SV = 250 kết nối TCP đồng thời, đo NFR-03).
  2. Làm bài, lưu từng câu, gắn cờ, đổi đáp án nhiều lần có seq tăng dần (đo NFR-02: p95 < 300ms, p99 < 1000ms).
  3. Duy trì tải dài hạn (vd `--hold-sec 900` = 15 phút, tự gửi PING mỗi 10s + đổi đáp án định kỳ, đo NFR-01).
  4. Ba chế độ kết thúc ca thi (`--submit-mode`):
     - `sync` (mặc định): Rào đồng bộ (Ping-aware Barrier) giữ cả 250 bot sống rồi bắn 250 lệnh SUBMIT cùng một thời điểm.
     - `staggered`: Ai làm xong câu cuối nộp ngay.
     - `auto`: Không bấm nộp tay, chờ hết giờ để đo thời gian server tự nộp & chấm 250 bài (NFR-04 <= 60s).
  5. Đối chiếu sổ cái đáp án của 250 bot với PostgreSQL (`--verify-db`, đo NFR-05: 0 mất đáp án, 0 chấm trùng)
     và đo tài nguyên CPU / Peak RAM / số FD của Gateway C & Backend Node.js trên Linux/WSL.

Ví dụ chạy nhanh 250 SV nộp đồng loạt (nhớ bật gateway với `-i 0`: `./gateway/server -i 0 5500`):
    python3 gateway/test/load_bot.py --bots 250 --password 123456 --submit-mode sync --verify-db

Ví dụ chạy duy trì 15 phút (900s) cho 250 SV rồi nộp đồng loạt:
    python3 gateway/test/load_bot.py --bots 250 --password 123456 --hold-sec 900 --submit-mode sync --verify-db --json-out load_250_report.json
"""
import argparse
import hashlib
import json
import os
import random
import shutil
import socket
import statistics
import struct
import subprocess
import tempfile
import threading
import time
from collections import defaultdict

MSG_HELLO = 0x01
MSG_HELLO_OK = 0x02
MSG_PING = 0x03
MSG_PONG = 0x04
MSG_BYE = 0x07
MSG_BYE_OK = 0x08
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


def encode_frame(msg_type: int, corr_id: int, payload: dict) -> bytes:
    body = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    head = struct.pack(">IBI", 37 + len(body), msg_type, corr_id)
    return head + hashlib.sha256(head + body).digest() + body


class FrameSocket:
    def __init__(self, host: str, port: int, timeout: float = 20.0, ping_interval: float = 10.0):
        self.sock = socket.create_connection((host, port), timeout=timeout)
        self.sock.settimeout(timeout)
        self.buf = bytearray()
        self.corr = 1
        self.ping_interval = ping_interval
        self.last_send_mono = time.monotonic()
        self.notices = []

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
        frame = encode_frame(msg_type, cid, payload)
        self.sock.sendall(frame)
        self.last_send_mono = time.monotonic()
        while True:
            rtype, rcid, data = self._read_one()
            if rcid == 0 or rtype == MSG_NOTICE:
                self.notices.append(data)
                continue
            if rcid == cid:
                latency_ms = (time.perf_counter() - t0) * 1000.0
                return rtype, data, latency_ms

    def ping_if_due(self, record_fn):
        if self.ping_interval > 0 and (time.monotonic() - self.last_send_mono) >= self.ping_interval:
            rtype, _, ms = self.request(MSG_PING, {})
            record_fn("PING", rtype == MSG_PONG, ms)

    def sleep_with_ping(self, seconds: float, record_fn):
        if seconds <= 0:
            self.ping_if_due(record_fn)
            return
        deadline = time.monotonic() + seconds
        while True:
            self.ping_if_due(record_fn)
            now = time.monotonic()
            rem = deadline - now
            if rem <= 0:
                break
            until_ping = max(0.05, self.ping_interval - (now - self.last_send_mono)) if self.ping_interval > 0 else rem
            time.sleep(min(rem, until_ping, 1.0))


class PingAwareBarrier:
    """Rào đồng bộ cho 250 bot: bot đến sớm vẫn tự gửi PING mỗi 10s để không bị Gateway cắt (-t 30).
    Nếu có bot lỗi thoát sớm thì giảm expected để không bao giờ deadlock."""

    def __init__(self, total_participants: int):
        self.cond = threading.Condition()
        self.expected = total_participants
        self.arrived = 0
        self.released = False
        self.aborted_participants = 0
        self.release_perf = None
        self.first_submit_perf = None
        self.last_submit_done_perf = None
        self.burst_participants = 0

    def abort_participant(self):
        with self.cond:
            self.expected = max(0, self.expected - 1)
            self.aborted_participants += 1
            if not self.released and self.arrived >= self.expected and self.expected > 0:
                self._release_locked()
            self.cond.notify_all()

    def _release_locked(self):
        self.released = True
        self.release_perf = time.perf_counter()
        self.burst_participants = self.arrived
        self.cond.notify_all()

    def arrive_and_wait(self, client: FrameSocket, record_fn, hold_until_mono: float = 0.0):
        with self.cond:
            self.arrived += 1
            while True:
                now_mono = time.monotonic()
                all_here = self.arrived >= self.expected
                hold_done = now_mono >= hold_until_mono
                if self.released:
                    break
                if all_here and hold_done:
                    self._release_locked()
                    break
                wait_slice = 0.5
                if all_here and not hold_done:
                    wait_slice = min(0.5, max(0.02, hold_until_mono - now_mono))
                self.cond.wait(timeout=wait_slice)
                if self.released:
                    break
                # Nhả lock tạm thời để gửi PING trên socket riêng của bot nếu đã tới chu kỳ 10s
                need_ping = (
                    client.ping_interval > 0
                    and (time.monotonic() - client.last_send_mono) >= client.ping_interval
                )
                if need_ping:
                    self.cond.release()
                    try:
                        client.ping_if_due(record_fn)
                    finally:
                        self.cond.acquire()

    def mark_submit_start(self):
        now = time.perf_counter()
        with self.cond:
            if self.first_submit_perf is None or now < self.first_submit_perf:
                self.first_submit_perf = now

    def mark_submit_done(self):
        now = time.perf_counter()
        with self.cond:
            if self.last_submit_done_perf is None or now > self.last_submit_done_perf:
                self.last_submit_done_perf = now


class LinuxProcessMonitor:
    """Đo % CPU, Peak RSS RAM (MB) và Peak Open FDs của Gateway C & Backend Node trên Linux/WSL qua /proc."""

    def __init__(self, interval_sec: float = 1.0):
        self.interval_sec = interval_sec
        self.stop_event = threading.Event()
        self.thread = None
        self.available = os.path.isdir("/proc") and hasattr(os, "sysconf")
        self.clk_tck = os.sysconf("SC_CLK_TCK") if self.available and "SC_CLK_TCK" in os.sysconf_names else 100
        self.stats = {}

    def _discover_targets(self):
        targets = {}
        if not self.available:
            return targets
        for entry in os.listdir("/proc"):
            if not entry.isdigit():
                continue
            pid = int(entry)
            if pid == os.getpid():
                continue
            try:
                with open(f"/proc/{pid}/cmdline", "rb") as f:
                    raw = f.read().replace(b"\x00", b" ").decode("utf-8", errors="ignore").strip()
                if not raw:
                    continue
                if ("gateway/server" in raw or raw.startswith("./server ")) and "python" not in raw:
                    targets["gateway_c"] = (pid, raw)
                elif "backend.js" in raw and ("node" in raw):
                    targets["backend_node"] = (pid, raw)
            except OSError:
                continue
        return targets

    def _read_proc_sample(self, pid: int):
        with open(f"/proc/{pid}/stat", "r", encoding="utf-8") as f:
            after_comm = f.read().rsplit(")", 1)[1].split()
        cpu_sec = (int(after_comm[11]) + int(after_comm[12])) / float(self.clk_tck)

        rss_mb = 0.0
        hwm_mb = 0.0
        with open(f"/proc/{pid}/status", "r", encoding="utf-8") as f:
            for line in f:
                if line.startswith("VmRSS:"):
                    rss_mb = int(line.split()[1]) / 1024.0
                elif line.startswith("VmHWM:"):
                    hwm_mb = int(line.split()[1]) / 1024.0

        open_fds = 0
        try:
            open_fds = len(os.listdir(f"/proc/{pid}/fd"))
        except OSError:
            pass
        return cpu_sec, rss_mb, hwm_mb, open_fds

    def _run(self):
        prev = {}
        targets = self._discover_targets()
        for name, (pid, cmd) in targets.items():
            try:
                c0, rss, hwm, fds = self._read_proc_sample(pid)
                prev[name] = (pid, c0, time.monotonic())
                self.stats[name] = {
                    "pid": pid,
                    "cmd": cmd,
                    "cpu_samples": [],
                    "peak_rss_mb": max(rss, hwm),
                    "last_rss_mb": rss,
                    "peak_open_fds": fds,
                }
            except OSError:
                pass

        while not self.stop_event.wait(self.interval_sec):
            if not prev:
                targets = self._discover_targets()
            for name, (pid, cmd) in list(targets.items()):
                try:
                    c1, rss, hwm, fds = self._read_proc_sample(pid)
                    now = time.monotonic()
                    if name in prev and prev[name][0] == pid:
                        _, c0, t0 = prev[name]
                        dt = max(0.001, now - t0)
                        cpu_pct = max(0.0, ((c1 - c0) / dt) * 100.0)
                        st = self.stats[name]
                        st["cpu_samples"].append(cpu_pct)
                        st["last_rss_mb"] = rss
                        st["peak_rss_mb"] = max(st["peak_rss_mb"], rss, hwm)
                        st["peak_open_fds"] = max(st["peak_open_fds"], fds)
                    else:
                        self.stats[name] = {
                            "pid": pid,
                            "cmd": cmd,
                            "cpu_samples": [],
                            "peak_rss_mb": max(rss, hwm),
                            "last_rss_mb": rss,
                            "peak_open_fds": fds,
                        }
                    prev[name] = (pid, c1, now)
                except OSError:
                    prev.pop(name, None)

    def start(self):
        if not self.available:
            return
        self.thread = threading.Thread(target=self._run, daemon=True)
        self.thread.start()

    def stop_and_summarize(self):
        if self.thread is not None:
            self.stop_event.set()
            self.thread.join(timeout=2.0)
        summary = {}
        for name, st in self.stats.items():
            samples = st["cpu_samples"]
            summary[name] = {
                "pid": st["pid"],
                "avg_cpu_pct": round(statistics.mean(samples), 2) if samples else 0.0,
                "peak_cpu_pct": round(max(samples), 2) if samples else 0.0,
                "peak_rss_mb": round(st["peak_rss_mb"], 2),
                "last_rss_mb": round(st["last_rss_mb"], 2),
                "peak_open_fds": st["peak_open_fds"],
            }
        return summary


def percentile(sorted_vals, pct: float) -> float:
    if not sorted_vals:
        return 0.0
    k = (len(sorted_vals) - 1) * pct
    f = int(k)
    c = min(f + 1, len(sorted_vals) - 1)
    return sorted_vals[f] + (sorted_vals[c] - sorted_vals[f]) * (k - f)


def jitter_sec(base_ms: int, rng: random.Random) -> float:
    if base_ms <= 0:
        return 0.0
    return (base_ms * rng.uniform(0.6, 1.4)) / 1000.0


def format_login(prefix: str, start: int, bot_idx: int) -> str:
    num = start + bot_idx
    if prefix:
        return f"{prefix}{num:03d}"
    return str(num)


def pick_option_ids(question: dict, rng: random.Random) -> list:
    options = question.get("options") or []
    opt_ids = [o.get("id") for o in options if isinstance(o, dict) and isinstance(o.get("id"), str)]
    if not opt_ids:
        return []
    qtype = question.get("questionType") or question.get("question_type") or "SINGLE_CHOICE"
    if qtype == "MULTIPLE_CHOICE" and len(opt_ids) >= 2:
        k = rng.choice([1, min(3, len(opt_ids)), 2])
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
        elif args.room_prefix:
            match = next(
                (
                    r for r in rooms
                    if str(r.get("roomCode") or "").startswith(args.room_prefix)
                    and r.get("status") == "RUNNING"
                    and r.get("myAttemptStatus") not in ("SUBMITTED", "AUTO_SUBMITTED")
                ),
                None,
            ) or next((r for r in rooms if str(r.get("roomCode") or "").startswith(args.room_prefix)), None)
        else:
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
        client.sleep_with_ping(1.0, record_fn)


def save_one_answer(client: FrameSocket, attempt_id: str, qid: str, chosen: list, flagged: bool, seq: int, record_fn):
    for _retry in range(4):
        rtype, resp, ms = client.request(
            MSG_ATTEMPT_SAVE_ANSWER,
            {
                "attemptId": attempt_id,
                "questionId": qid,
                "answerValue": {"optionIds": chosen},
                "flagged": flagged,
                "seq": seq,
            },
        )
        if rtype == MSG_ATTEMPT_SAVE_ANSWER_OK:
            record_fn("SAVE_ANSWER", True, ms)
            return True, resp
        code = resp.get("code") if isinstance(resp, dict) else None
        if code in ("ROOM_NOT_RUNNING", "ROOM_PAUSED"):
            client.sleep_with_ping(1.5, record_fn)
            continue
        record_fn("SAVE_ANSWER", False, ms)
        return False, resp
    return False, {"code": "RETRY_EXHAUSTED"}


def run_bot(
    bot_idx: int,
    args,
    barrier: PingAwareBarrier,
    hold_until_mono: float,
    results: list,
    lock: threading.Lock,
):
    login = format_login(args.prefix, args.start, bot_idx)
    rng = random.Random(args.seed + bot_idx)
    cmd_stats = defaultdict(lambda: {"ok": 0, "err": 0, "latencies": []})
    login_ok = False
    submitted_ok = False
    dropped_mid_exam = False
    score = None
    room_code = None
    room_id = None
    attempt_id = None
    attempt_ends_at_ms = None
    paper_req_perf = None
    paper_recv_perf = None
    fatal_error = None
    client = None
    reached_barrier = False
    needs_barrier = args.mode == "exam" and args.submit_mode == "sync" and (
        bot_idx < (args.bots - args.skip_submit_count)
    )
    expected_answers = {}

    def record(name: str, ok: bool, ms: float):
        entry = cmd_stats[name]
        entry["latencies"].append(ms)
        if ok:
            entry["ok"] += 1
        else:
            entry["err"] += 1

    try:
        if args.ramp_ms > 0:
            time.sleep((bot_idx * args.ramp_ms) / 1000.0)

        client = FrameSocket(
            args.host,
            args.port,
            timeout=args.timeout,
            ping_interval=args.ping_interval,
        )

        rtype, _, ms = client.request(MSG_HELLO, {"version": 1})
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
                time.sleep(max(0.01, jitter_sec(args.think_ms, rng)))
                rtype, _, ms = client.request(MSG_PING, {})
                record("PING", rtype == MSG_PONG, ms)
        else:
            room = find_target_room(client, args, record)
            if not room or room.get("status") != "RUNNING":
                fatal_error = "NO_RUNNING_ROOM"
                return

            room_id = room["id"]
            room_code = room.get("roomCode")

            paper_req_perf = time.perf_counter()
            rtype, data, ms = client.request(MSG_ATTEMPT_START, {"roomId": room_id})
            if rtype == MSG_ATTEMPT_START_OK:
                paper_recv_perf = time.perf_counter()
                record("ATTEMPT_START", True, ms)
                attempt = data.get("attempt") or {}
            else:
                record("ATTEMPT_START", False, ms)
                rtype2, data2, ms2 = client.request(MSG_ATTEMPT_STATE, {"roomId": room_id})
                paper_recv_perf = time.perf_counter()
                record("ATTEMPT_STATE", rtype2 == MSG_ATTEMPT_STATE_OK, ms2)
                if rtype2 != MSG_ATTEMPT_STATE_OK:
                    fatal_error = data2.get("code", data.get("code", "ATTEMPT_START_FAILED"))
                    return
                attempt = data2.get("attempt") or {}

            attempt_id = attempt.get("attemptId")
            attempt_ends_at_ms = attempt.get("endsAt")
            questions = attempt.get("paperQuestions") or []
            if not attempt_id or not questions:
                fatal_error = "EMPTY_PAPER"
                return

            seq_map = {}
            for s in attempt.get("savedAnswers") or []:
                qid = s.get("questionId")
                if qid:
                    seq_val = int(s.get("seq", 0))
                    seq_map[qid] = max(seq_map.get(qid, 0), seq_val)
                    ans_val = s.get("answerValue") or {}
                    if isinstance(ans_val.get("optionIds"), list):
                        expected_answers[qid] = {
                            "seq": seq_val,
                            "optionIds": sorted(ans_val["optionIds"]),
                            "flagged": bool(s.get("flagged")),
                        }

            answerable_questions = [q for q in questions if q.get("id") and pick_option_ids(q, rng)]

            # Vòng 1: làm tuần tự tất cả câu trong đề
            for q in answerable_questions:
                qid = q["id"]
                chosen = pick_option_ids(q, rng)
                if not chosen:
                    continue

                client.sleep_with_ping(jitter_sec(args.think_ms, rng), record)
                seq_map[qid] = seq_map.get(qid, 0) + 1
                flagged = rng.random() < 0.10

                ok_save, resp = save_one_answer(client, attempt_id, qid, chosen, flagged, seq_map[qid], record)
                if ok_save and not resp.get("ignored"):
                    expected_answers[qid] = {
                        "seq": int(resp.get("seq", seq_map[qid])),
                        "optionIds": sorted((resp.get("answerValue") or {}).get("optionIds") or chosen),
                        "flagged": bool(resp.get("flagged", flagged)),
                    }

                # Giả lập đổi đáp án ngay sau khi chọn (change_ratio)
                if ok_save and rng.random() < args.change_ratio:
                    new_chosen = pick_option_ids(q, rng)
                    if new_chosen and new_chosen != chosen:
                        client.sleep_with_ping(jitter_sec(max(50, args.think_ms // 2), rng), record)
                        seq_map[qid] = seq_map.get(qid, 0) + 1
                        ok2, resp2 = save_one_answer(client, attempt_id, qid, new_chosen, flagged, seq_map[qid], record)
                        if ok2 and not resp2.get("ignored"):
                            expected_answers[qid] = {
                                "seq": int(resp2.get("seq", seq_map[qid])),
                                "optionIds": sorted((resp2.get("answerValue") or {}).get("optionIds") or new_chosen),
                                "flagged": bool(resp2.get("flagged", flagged)),
                            }

            # Vòng 2 (tùy chọn --hold-sec, vd 900s = 15 phút): giữ kết nối sống bằng PING 10s + rà bài/đổi đáp án định kỳ
            if hold_until_mono > 0 and answerable_questions:
                while True:
                    now_m = time.monotonic()
                    # Chừa 3 giây trước mốc hold_until_mono để tất cả bot kịp tụ về Barrier nộp đồng loạt
                    remain_hold = (hold_until_mono - 3.0) - now_m
                    if remain_hold <= 0:
                        break
                    wait_review = min(remain_hold, args.review_every_sec * rng.uniform(0.7, 1.3))
                    client.sleep_with_ping(wait_review, record)
                    if (hold_until_mono - 3.0) - time.monotonic() <= 0:
                        break
                    q = rng.choice(answerable_questions)
                    qid = q["id"]
                    new_chosen = pick_option_ids(q, rng)
                    if new_chosen:
                        seq_map[qid] = seq_map.get(qid, 0) + 1
                        flagged = rng.random() < 0.15
                        ok_r, resp_r = save_one_answer(client, attempt_id, qid, new_chosen, flagged, seq_map[qid], record)
                        if ok_r and not resp_r.get("ignored"):
                            expected_answers[qid] = {
                                "seq": int(resp_r.get("seq", seq_map[qid])),
                                "optionIds": sorted((resp_r.get("answerValue") or {}).get("optionIds") or new_chosen),
                                "flagged": bool(resp_r.get("flagged", flagged)),
                            }

            # Vòng 3: Nộp bài theo chế độ (sync = 250 bài đồng loạt / staggered = ai xong nộp nấy / auto = không nộp tay)
            should_manual_submit = (
                args.submit_mode in ("sync", "staggered")
                and bot_idx < (args.bots - args.skip_submit_count)
            )

            if should_manual_submit:
                if args.submit_mode == "sync" and barrier is not None:
                    reached_barrier = True
                    barrier.arrive_and_wait(client, record, hold_until_mono=hold_until_mono)
                    barrier.mark_submit_start()

                rtype, resp, ms = client.request(MSG_ATTEMPT_SUBMIT, {"attemptId": attempt_id})
                if args.submit_mode == "sync" and barrier is not None:
                    barrier.mark_submit_done()

                submitted_ok = rtype == MSG_ATTEMPT_SUBMIT_OK
                record("SUBMIT", submitted_ok, ms)
                if submitted_ok:
                    att = resp.get("attempt") or resp or {}
                    raw_score = att.get("score")
                    if isinstance(raw_score, (int, float)):
                        score = float(raw_score)
                else:
                    fatal_error = resp.get("code", "SUBMIT_FAILED") if isinstance(resp, dict) else "SUBMIT_FAILED"
            elif hold_until_mono > time.monotonic():
                # Với auto-submit hoặc bot skip_submit mà vẫn còn thời gian hold
                client.sleep_with_ping(max(0.0, hold_until_mono - time.monotonic()), record)

        rtype, _, ms = client.request(MSG_BYE, {})
        record("BYE", rtype in (MSG_BYE_OK, MSG_PONG, MSG_BYE), ms)
    except (ConnectionError, TimeoutError, socket.timeout, OSError) as exc:
        if login_ok:
            dropped_mid_exam = True
        fatal_error = f"NETWORK_DROP:{exc}"
    except Exception as exc:
        fatal_error = str(exc)
    finally:
        if needs_barrier and not reached_barrier and barrier is not None:
            barrier.abort_participant()
        if client is not None:
            client.close()
        with lock:
            results.append(
                {
                    "login": login,
                    "roomId": room_id,
                    "roomCode": room_code,
                    "attemptId": attempt_id,
                    "attemptEndsAtMs": attempt_ends_at_ms,
                    "paperReqPerf": paper_req_perf,
                    "paperRecvPerf": paper_recv_perf,
                    "login_ok": login_ok,
                    "submitted_ok": submitted_ok,
                    "dropped_mid_exam": dropped_mid_exam,
                    "score": score,
                    "fatal_error": fatal_error,
                    "expectedAnswers": expected_answers,
                    "cmd_stats": {k: dict(v) for k, v in cmd_stats.items()},
                }
            )


def run_db_verification(results: list, args):
    repo_root = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
    verifier_script = os.path.join(repo_root, "backend", "scripts", "verify_load_test.js")
    env_path = args.env_file
    if not os.path.isabs(env_path):
        env_path = os.path.join(repo_root, env_path)

    node_bin = shutil.which("node")
    if not node_bin or not os.path.isfile(verifier_script):
        return {"ok": False, "error": "NODE_OR_VERIFIER_NOT_FOUND"}
    if not os.path.isfile(env_path):
        return {"ok": False, "error": f"ENV_FILE_NOT_FOUND:{env_path}"}

    ledger_payload = {
        "createdAt": time.time(),
        "submitMode": args.submit_mode,
        "bots": [
            {
                "login": r["login"],
                "roomId": r["roomId"],
                "roomCode": r["roomCode"],
                "attemptId": r["attemptId"],
                "submittedOk": r["submitted_ok"],
                "score": r["score"],
                "expectedAnswers": r["expectedAnswers"],
            }
            for r in results
            if r.get("attemptId")
        ],
    }

    fd, tmp_path = tempfile.mkstemp(prefix="chiiexam_ledger_", suffix=".json")
    try:
        with os.fdopen(fd, "w", encoding="utf-8") as f:
            json.dump(ledger_payload, f, ensure_ascii=False)

        cmd = [node_bin, f"--env-file={env_path}", verifier_script, tmp_path]
        wait_auto = args.auto_submit_wait_sec if (args.submit_mode == "auto" or args.skip_submit_count > 0) else 0
        if wait_auto > 0:
            cmd.extend(["--wait-auto-submit", str(wait_auto)])

        proc = subprocess.run(
            cmd,
            cwd=repo_root,
            capture_output=True,
            text=True,
            timeout=max(60, wait_auto + 45),
        )
        stdout = (proc.stdout or "").strip()
        if stdout:
            last_line = stdout.splitlines()[-1]
            return json.loads(last_line)
        return {"ok": False, "error": (proc.stderr or "EMPTY_VERIFIER_OUTPUT").strip()}
    except Exception as exc:
        return {"ok": False, "error": str(exc)}
    finally:
        try:
            os.remove(tmp_path)
        except OSError:
            pass


def main():
    p = argparse.ArgumentParser(description="CV-24 / CV-37 Student Exam Load Test Bot (250 Concurrent Students)")
    p.add_argument("--host", default="127.0.0.1")
    p.add_argument("--port", type=int, default=5500)
    p.add_argument("--bots", type=int, default=250)
    p.add_argument("--prefix", default="", help="Tiền tố tài khoản (mặc định '' cho dải 20230000..20230249; đặt 'sv' nếu dùng sv001..)")
    p.add_argument("--start", type=int, default=20230000, help="Số bắt đầu tài khoản (mặc định 20230000; đặt 1 nếu đi kèm --prefix sv)")
    p.add_argument("--password", default=os.environ.get("DEMO_PASSWORD", "123456"))
    p.add_argument("--mode", choices=["exam", "ping"], default="exam")
    p.add_argument(
        "--submit-mode",
        choices=["sync", "staggered", "auto"],
        default="sync",
        help="sync = chờ đủ 250 bot rồi nộp đồng loạt; staggered = ai xong nộp nấy; auto = để hết giờ server tự nộp (NFR-04)",
    )
    p.add_argument("--room-id", default=None, help="UUID phòng thi cụ thể (tùy chọn)")
    p.add_argument("--room-code", default=None, help="Mã phòng cụ thể (tùy chọn)")
    p.add_argument("--room-prefix", default="LOAD-250-", help="Ưu tiên phòng có mã bắt đầu bằng chuỗi này (đặt '' để bỏ lọc)")
    p.add_argument("--wait-open", type=float, default=5.0, help="Số giây chờ phòng WAITING chuyển sang RUNNING")
    p.add_argument("--duration", type=float, default=10.0, help="Thời gian giữ phiên ở chế độ --mode ping (giây)")
    p.add_argument("--hold-sec", type=float, default=0.0, help="Thời gian duy trì ca thi (giây), vd 900 = giữ tải 15 phút (NFR-01)")
    p.add_argument("--review-every-sec", type=float, default=25.0, help="Chu kỳ trung bình một SV đổi đáp án trong lúc --hold-sec")
    p.add_argument("--ping-interval", type=float, default=10.0, help="Chu kỳ gửi heartbeat PING giữ kết nối (giây, mặc định 10s < 30s)")
    p.add_argument("--think-ms", type=int, default=180, help="Khoảng nghỉ trung bình giữa mỗi câu (ms)")
    p.add_argument("--ramp-ms", type=int, default=6, help="Giãn cách mở kết nối TCP mỗi bot để tránh tràn backlog SYN (ms)")
    p.add_argument("--change-ratio", type=float, default=0.15, help="Tỷ lệ câu đổi đáp án lần 2 ngay sau khi lưu (0..1)")
    p.add_argument("--skip-submit-count", type=int, default=0, help="Số bot cuối bỏ nộp tay để kiểm tra kết hợp auto-submit")
    p.add_argument("--verify-db", action="store_true", help="Đối chiếu toàn vẹn 100%% đáp án đã lưu với PostgreSQL (NFR-05)")
    p.add_argument("--env-file", default=".env.demo", help="File env chứa DATABASE_URL dùng cho --verify-db (mặc định .env.demo)")
    p.add_argument("--auto-submit-wait-sec", type=int, default=95, help="Số giây tối đa chờ worker tự nộp khi --submit-mode auto")
    p.add_argument("--seed", type=int, default=2026)
    p.add_argument("--timeout", type=float, default=25.0)
    p.add_argument("--json-out", default=None, help="Xuất toàn bộ báo cáo chỉ số JSON ra file")
    args = p.parse_args()

    results = []
    lock = threading.Lock()
    sync_participants = max(0, args.bots - args.skip_submit_count) if (args.mode == "exam" and args.submit_mode == "sync") else 0
    barrier = PingAwareBarrier(sync_participants) if sync_participants > 0 else None

    proc_monitor = LinuxProcessMonitor(interval_sec=1.0)
    proc_monitor.start()

    t_start = time.perf_counter()
    hold_until_mono = (time.monotonic() + args.hold_sec) if args.hold_sec > 0 else 0.0

    threads = [
        threading.Thread(
            target=run_bot,
            args=(i, args, barrier, hold_until_mono, results, lock),
            daemon=True,
        )
        for i in range(args.bots)
    ]

    for t in threads:
        t.start()
    for t in threads:
        t.join()
    elapsed = time.perf_counter() - t_start
    server_resources = proc_monitor.stop_and_summarize()

    # Tổng hợp độ trễ theo lệnh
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
    paper_ok = sum(1 for r in results if r["attemptId"] is not None)
    submitted_ok = sum(1 for r in results if r["submitted_ok"])
    dropped_count = sum(1 for r in results if r["dropped_mid_exam"])
    total_confirmed_answers = sum(len(r["expectedAnswers"]) for r in results)
    scores = [r["score"] for r in results if r["score"] is not None]

    fatal_counts = defaultdict(int)
    for r in results:
        if r["fatal_error"]:
            fatal_counts[r["fatal_error"]] += 1

    # Đo thời gian cả phòng nhận xong đề (NFR-03: 50 SV/phòng nhận đề)
    room_delivery = {}
    by_room = defaultdict(list)
    for r in results:
        if r["roomCode"] and r["paperReqPerf"] is not None and r["paperRecvPerf"] is not None:
            by_room[r["roomCode"]].append((r["paperReqPerf"], r["paperRecvPerf"]))
    for rcode, spans in sorted(by_room.items()):
        t0_min = min(x[0] for x in spans)
        t1_max = max(x[1] for x in spans)
        lats = sorted((x[1] - x[0]) * 1000.0 for x in spans)
        room_delivery[rcode] = {
            "students": len(spans),
            "room_span_ms": round((t1_max - t0_min) * 1000.0, 2),
            "p95_start_ms": round(percentile(lats, 0.95), 2),
            "max_start_ms": round(lats[-1], 2),
        }

    # Đo đợt sóng 250 bài nộp đồng loạt (Burst Submit Wall Time)
    burst_submit_info = None
    if barrier is not None and barrier.first_submit_perf is not None and barrier.last_submit_done_perf is not None:
        wall_ms = (barrier.last_submit_done_perf - barrier.first_submit_perf) * 1000.0
        burst_submit_info = {
            "concurrent_bots": barrier.burst_participants,
            "wall_ms": round(wall_ms, 2),
            "wall_sec": round(wall_ms / 1000.0, 3),
            "Effective_submit_rps": round(barrier.burst_participants / max(0.001, wall_ms / 1000.0), 2),
        }

    # Đối chiếu PostgreSQL nếu bật --verify-db hoặc --submit-mode auto
    db_verification = None
    if args.verify_db or args.submit_mode == "auto":
        print("Đang đối chiếu toàn vẹn dữ liệu với PostgreSQL...")
        db_verification = run_db_verification(results, args)

    # Bảng thống kê từng lệnh
    summary_cmds = {}
    for name in ["HELLO", "AUTH_LOGIN", "ROOM_LIST", "ATTEMPT_START", "ATTEMPT_STATE", "SAVE_ANSWER", "SUBMIT", "PING", "BYE"]:
        st = agg.get(name)
        if not st:
            continue
        lats = sorted(st["latencies"])
        summary_cmds[name] = {
            "ok": st["ok"],
            "err": st["err"],
            "min_ms": round(lats[0], 2) if lats else 0.0,
            "avg_ms": round(statistics.mean(lats), 2) if lats else 0.0,
            "p50_ms": round(percentile(lats, 0.50), 2) if lats else 0.0,
            "p95_ms": round(percentile(lats, 0.95), 2) if lats else 0.0,
            "p99_ms": round(percentile(lats, 0.99), 2) if lats else 0.0,
            "max_ms": round(lats[-1], 2) if lats else 0.0,
        }

    # Đánh giá đạt chuẩn NFR
    save_st = summary_cmds.get("SAVE_ANSWER")
    nfr_checks = {
        "NFR-01_capacity_no_drop": {
            "target": f"{args.bots} kết nối ổn định, 0 rớt mạng",
            "actual": f"login={login_ok}/{args.bots}, paper={paper_ok}/{args.bots}, dropped={dropped_count}",
            "pass": login_ok == args.bots and paper_ok == args.bots and dropped_count == 0,
        },
        "NFR-02_save_answer_latency": {
            "target": "SAVE_ANSWER p95 < 300ms & p99 < 1000ms",
            "actual": (
                f"p95={save_st['p95_ms']}ms, p99={save_st['p99_ms']}ms, err={save_st['err']}"
                if save_st else "N/A"
            ),
            "pass": bool(save_st and save_st["p95_ms"] < 300.0 and save_st["p99_ms"] < 1000.0 and save_st["err"] == 0),
        },
        "NFR-03_room_paper_delivery": {
            "target": "50 SV mỗi phòng nhận đề <= 2000ms",
            "actual": (
                f"max_room_span={max(v['room_span_ms'] for v in room_delivery.values())}ms "
                f"({len(room_delivery)} phòng)"
                if room_delivery else "N/A"
            ),
            "pass": bool(room_delivery and all(v["room_span_ms"] <= 2000.0 for v in room_delivery.values())),
        },
    }

    if args.submit_mode == "sync" and burst_submit_info:
        nfr_checks["NFR-04_burst_submit_250"] = {
            "target": f"{args.bots} bài nộp đồng loạt hoàn tất <= 60s",
            "actual": (
                f"{submitted_ok}/{sync_participants} OK trong {burst_submit_info['wall_sec']}s "
                f"({burst_submit_info['Effective_submit_rps']} bài/giây)"
            ),
            "pass": submitted_ok == sync_participants and burst_submit_info["wall_sec"] <= 60.0,
        }
    elif db_verification and db_verification.get("autoSubmit"):
        auto_st = db_verification["autoSubmit"]
        lag = auto_st.get("maxLagAfterExpirySec")
        nfr_checks["NFR-04_auto_submit_250"] = {
            "target": "250 bài hết giờ tự nộp & chấm xong <= 60s",
            "actual": f"auto_submitted={auto_st.get('autoSubmittedCount')}/{auto_st.get('totalExpected')}, max_lag={lag}s",
            "pass": (
                auto_st.get("pendingCount") == 0
                and lag is not None
                and lag <= 60.0
            ),
        }

    if db_verification:
        if db_verification.get("error"):
            nfr_checks["NFR-05_zero_lost_answers"] = {
                "target": "0 mất đáp án, 0 ghi đè sai seq, 0 chấm 2 lần",
                "actual": f"verifier_error={db_verification['error']}",
                "pass": False,
            }
        else:
            nfr_checks["NFR-05_zero_lost_answers"] = {
                "target": "0 mất đáp án, 0 ghi đè sai seq, 0 chấm 2 lần",
                "actual": (
                    f"verified={db_verification.get('verifiedSavedExact')}/{db_verification.get('expectedSavedAnswers')}, "
                    f"lost={db_verification.get('lostAnswers')}, mismatch={db_verification.get('valueMismatches')}, "
                    f"dup_grade={db_verification.get('duplicateGradedCount')}"
                ),
                "pass": bool(db_verification.get("ok")),
            }

    # In báo cáo ra console
    print(f"\n=== BÁO CÁO KIỂM THỬ TẢI ({args.bots} BOT | mode={args.mode} | submit={args.submit_mode} | hold={args.hold_sec:.0f}s) ===")
    print(f"Tổng thời gian chạy : {elapsed:.2f}s")
    print(f"Đăng nhập / Nhận đề : Login {login_ok}/{args.bots} | Nhận đề {paper_ok}/{args.bots} | Rớt kết nối giữa ca: {dropped_count}")
    if args.mode == "exam":
        print(f"Đáp án đã xác nhận  : {total_confirmed_answers} câu (có lưu & đổi đáp án)")
        print(f"Nộp bài thủ công    : {submitted_ok}/{args.bots} (skip={args.skip_submit_count})")
        if burst_submit_info:
            print(
                f"Đợt nộp đồng loạt   : {burst_submit_info['concurrent_bots']} bài bắn cùng lúc -> "
                f"xong toàn bộ trong {burst_submit_info['wall_ms']:.1f}ms ({burst_submit_info['wall_sec']:.3f}s | "
                f"{burst_submit_info['Effective_submit_rps']:.1f} bài/s)"
            )
        if scores:
            print(f"Điểm chấm trên máy chủ: TB={statistics.mean(scores):.2f}/10 (min={min(scores):.2f}, max={max(scores):.2f})")

    print(
        f"Tổng thông điệp TCP : {total_ok + total_err} | OK={total_ok} | Lỗi={total_err} | "
        f"Thông lượng={((total_ok + total_err) / max(0.001, elapsed)):.1f} req/s"
    )
    if all_lat:
        print(
            f"Độ trễ chung        : min={all_lat[0]:.1f}ms | avg={statistics.mean(all_lat):.1f}ms | "
            f"p50={percentile(all_lat, 0.50):.1f}ms | p95={percentile(all_lat, 0.95):.1f}ms | "
            f"p99={percentile(all_lat, 0.99):.1f}ms | max={all_lat[-1]:.1f}ms"
        )

    print("\n--- Độ trễ chi tiết từng lệnh (ms) ---")
    for name, info in summary_cmds.items():
        print(
            f"{name:<14} ok={info['ok']:<6} err={info['err']:<4} "
            f"avg={info['avg_ms']:>6.1f}  p50={info['p50_ms']:>6.1f}  "
            f"p95={info['p95_ms']:>6.1f}  p99={info['p99_ms']:>6.1f}  max={info['max_ms']:>7.1f}"
        )

    if room_delivery:
        print("\n--- Thời gian phát đề theo từng phòng (NFR-03) ---")
        for rcode, rd in room_delivery.items():
            print(
                f"  {rcode:<14} SV={rd['students']:<3} | tổng_phòng={rd['room_span_ms']:>7.1f}ms | "
                f"p95={rd['p95_ms'] if 'p95_ms' in rd else rd['p95_start_ms']:>6.1f}ms | max={rd['max_start_ms']:>7.1f}ms"
            )

    if server_resources:
        print("\n--- Tài nguyên máy chủ trên Linux/WSL (/proc) ---")
        for proc_name, sr in server_resources.items():
            print(
                f"  {proc_name:<14} pid={sr['pid']:<7} | CPU TB={sr['avg_cpu_pct']:>5.1f}% (Đỉnh={sr['peak_cpu_pct']:>5.1f}%) | "
                f"Peak RAM={sr['peak_rss_mb']:>6.1f} MB | Peak FDs={sr['peak_open_fds']}"
            )

    print("\n--- Đánh giá chỉ tiêu phi chức năng (NFR Checklist) ---")
    for code, chk in nfr_checks.items():
        badge = "PASS" if chk["pass"] else "FAIL"
        print(f"  [{badge}] {code:<28} | {chk['actual']}  (Mục tiêu: {chk['target']})")

    if fatal_counts:
        print("\n--- Lỗi dừng bot (Fatal Errors) ---")
        for err, cnt in sorted(fatal_counts.items(), key=lambda x: -x[1]):
            print(f"  {err}: {cnt}")

    if args.json_out:
        report = {
            "mode": args.mode,
            "submit_mode": args.submit_mode,
            "bots": args.bots,
            "hold_sec": args.hold_sec,
            "elapsed_sec": round(elapsed, 3),
            "login_ok": login_ok,
            "paper_ok": paper_ok,
            "submitted_ok": submitted_ok,
            "dropped_mid_exam": dropped_count,
            "confirmed_saved_answers": total_confirmed_answers,
            "avg_score": round(statistics.mean(scores), 2) if scores else None,
            "total_ok": total_ok,
            "total_err": total_err,
            "throughput_rps": round((total_ok + total_err) / max(0.001, elapsed), 2),
            "burst_submit": burst_submit_info,
            "room_paper_delivery": room_delivery,
            "server_resources": server_resources,
            "db_verification": db_verification,
            "nfr_checks": nfr_checks,
            "commands": summary_cmds,
            "fatal_errors": dict(fatal_counts),
        }
        with open(args.json_out, "w", encoding="utf-8") as f:
            json.dump(report, f, ensure_ascii=False, indent=2)
        print(f"\nĐã lưu báo cáo JSON đầy đủ -> {args.json_out}")


if __name__ == "__main__":
    main()

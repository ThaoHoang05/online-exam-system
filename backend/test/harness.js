'use strict';
/*
 * Dựng đường thật cho kiểm thử: TCP -> gateway C -> backend -> PostgreSQL.
 * Cần DATABASE_URL (người dùng có quyền CREATE DATABASE) và gateway đã build (cd gateway && make).
 * Tự tạo một CSDL tạm rồi xóa, không đụng dữ liệu trong CSDL của DATABASE_URL.
 */
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const net = require('node:net');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { setTimeout: sleep } = require('node:timers/promises');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { MSG, encodeFrame, FrameDecoder } = require('../frame');
const { migrate } = require('../scripts/migrate');

const ROOT = path.join(__dirname, '..', '..');
const GATEWAY = path.join(ROOT, 'gateway', 'server');
const skip = !process.env.DATABASE_URL ? 'chua dat DATABASE_URL'
  : !fs.existsSync(GATEWAY) ? 'chua build gateway/server' : false;

const PW = 'matkhau123';
const TEST_RESULT_KEY = process.env.RESULT_KEY = 'ab'.repeat(32);   // test cũng mở kết quả trực tiếp từ CSDL
// Lệnh không bao giờ tồn tại: registry.js không cho đăng ký mã nhỏ hơn 0x10. Qua được cổng đăng nhập thì nhận UNKNOWN_TYPE
const NO_SUCH_CMD = 0x0a;
const sha256 = (hex) => crypto.createHash('sha256').update(Buffer.from(hex, 'hex')).digest();

class Client {
  static async open(port) {
    const c = new Client();
    c.waiting = new Map();
    c.pushed = [];             // tin đẩy (corrId 0): { type, body, at }
    c.nextCorr = 1;
    const decoder = new FrameDecoder();
    c.sock = net.connect(port, '127.0.0.1');
    c.sock.on('data', (d) => {
      for (const f of decoder.push(d)) {
        const msg = { type: f.type, body: JSON.parse(f.payload.toString()) };
        if (f.corrId === 0) c.pushed.push({ ...msg, at: performance.now() });
        c.waiting.get(f.corrId)?.(msg);
        c.waiting.delete(f.corrId);
      }
    });
    await new Promise((ok, fail) => c.sock.once('connect', ok).once('error', fail));
    return c;
  }
  request(type, body = {}) {
    const corrId = this.nextCorr++;
    return new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error(`no reply to 0x${type.toString(16)}`)), 15000);
      this.waiting.set(corrId, (r) => { clearTimeout(t); resolve(r); });
      this.sock.write(encodeFrame(type, corrId, typeof body === 'string' ? body : JSON.stringify(body)));
    });
  }
  login(login, password = PW) { return this.request(MSG.AUTH_LOGIN, { login, password }); }
  resume(token) { return this.request(MSG.AUTH_RESUME, { token }); }
  close() { this.sock.destroy(); }
}

// Chọn cổng dưới dải cổng tạm của kernel (32768+): xin cổng 0 rồi đóng thì kết nối ra ngoài của file test khác có thể
// chiếm mất trước khi gateway kịp bind. Mỗi file test là một tiến trình nên pid tách chúng ra.
let nextPort = 20000 + (process.pid * 10) % 12000;
const freePort = () => new Promise((resolve) => {
  const s = net.createServer();
  const tryNext = () => s.listen(nextPort++, '127.0.0.1');
  s.on('error', tryNext).on('listening', () => { const { port } = s.address(); s.close(() => resolve(port)); });
  tryNext();
});

const expectError = (r, code) => { assert.equal(r.type, MSG.ERROR, JSON.stringify(r)); assert.equal(r.body.code, code); };

/** Tạo CSDL tạm, bật backend và gateway; tự dọn khi test t kết thúc. env: biến thêm cho backend. */
async function setup(t, env = {}) {
  const dbName = `exam_test_${process.pid}`;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${dbName}`;
  const admin = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const db = new Pool({ connectionString: url.href });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-auth-'));
  const sock = path.join(dir, 'b.sock');
  const logFile = path.join(dir, 'out.log');
  const logFd = fs.openSync(logFile, 'a');
  const opened = [];
  const secrets = [PW];
  const port = await freePort();
  let backend, gateway;

  const run = (cmd, args) => spawn(cmd, args, {
    stdio: ['ignore', logFd, logFd], env: { ...process.env, DATABASE_URL: url.href, EXAM_TEST: '', RESULT_KEY: TEST_RESULT_KEY, ...env },
  });
  const stop = async (p) => {
    if (!p || p.exitCode !== null || p.signalCode !== null) return;
    const exited = new Promise((r) => p.once('exit', r));
    p.kill('SIGTERM');
    await exited;
  };
  const connect = async () => { const c = await Client.open(port); opened.push(c); return c; };
  const startBackend = async () => {
    backend = run(process.execPath, [path.join(ROOT, 'backend', 'backend.js'), '--socket', sock]);
    for (let k = 0; k < 100 && !fs.existsSync(sock); k++) await sleep(50);
  };
  const waitReady = async () => {   // chờ gateway nghe và nối được backend
    for (let k = 0; ; k++) {
      const hello = await Client.open(port).then(async (c) => { const r = await c.request(MSG.HELLO); c.close(); return r; }, () => null);
      if (hello?.body.backend) return;
      assert.ok(k < 100, 'gateway/backend khong khoi dong');
      await sleep(50);
    }
  };

  t.after(async () => {
    for (const c of opened) c.close();
    await stop(gateway);
    await stop(backend);
    const logs = fs.readFileSync(logFile, 'utf8');
    fs.closeSync(logFd);
    fs.rmSync(dir, { recursive: true });
    await db.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
    assert.doesNotMatch(logs, /audit: unknown action/, 'them ten hanh dong vao audit-actions.js');
  });

  await admin.query(`CREATE DATABASE ${dbName}`);
  await migrate(db);
  await startBackend();
  gateway = run(GATEWAY, ['-i', '0', '-b', sock, String(port)]);
  await waitReady();

  const hash = await bcrypt.hash(PW, 10);
  return {
    db, connect, opened, secrets,
    readLogs: () => fs.readFileSync(logFile, 'utf8'),
    restartBackend: async () => { await stop(backend); await startBackend(); await waitReady(); },
    one: async (sql, args) => (await db.query(sql, args)).rows[0],
    expectLogin: (r) => { assert.equal(r.type, MSG.AUTH_LOGIN_OK, JSON.stringify(r.body)); secrets.push(r.body.token); },
    addUser: async (name, cols = {}) => {
      const row = { login_name: name, display_name: name, role: 'STUDENT', password_hash: hash, ...cols };
      const keys = Object.keys(row);
      const { rows } = await db.query(
        `INSERT INTO users (${keys}) VALUES (${keys.map((_, k) => `$${k + 1}`)}) RETURNING id`, Object.values(row));
      return rows[0].id;
    },
    /** Cho user một bài thi IN_PROGRESS, trả id của attempt */
    startExam: async (userId) => {
      const { rows: [room] } = await db.query(
        `INSERT INTO exam_rooms (room_code, title, owner_id, duration_seconds) VALUES ($1, 'phong', $2, 60) RETURNING id`,
        [crypto.randomUUID(), userId]);
      await db.query('INSERT INTO room_participants (room_id, user_id) VALUES ($1, $2)', [room.id, userId]);
      const { rows: [a] } = await db.query(
        `INSERT INTO attempts (kind, room_id, user_id, status) VALUES ('EXAM', $1, $2, 'IN_PROGRESS') RETURNING id`, [room.id, userId]);
      return a.id;
    },
  };
}

module.exports = { setup, skip, expectError, sha256, sleep, PW, NO_SUCH_CMD };

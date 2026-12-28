'use strict';
/*
 * Đăng nhập qua đường thật: TCP -> gateway C -> backend -> PostgreSQL.
 * Cần DATABASE_URL (người dùng có quyền CREATE DATABASE) và gateway đã build (cd gateway && make).
 * Tự tạo một CSDL tạm rồi xóa, không đụng dữ liệu trong CSDL của DATABASE_URL.
 */
const test = require('node:test');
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

const ROOT = path.join(__dirname, '..', '..');
const GATEWAY = path.join(ROOT, 'gateway', 'server');
const skip = !process.env.DATABASE_URL ? 'chua dat DATABASE_URL'
  : !fs.existsSync(GATEWAY) ? 'chua build gateway/server' : false;

const PW = 'matkhau123';
const sha256 = (hex) => crypto.createHash('sha256').update(Buffer.from(hex, 'hex')).digest();

class Client {
  static async open(port) {
    const c = new Client();
    c.waiting = new Map();
    c.nextCorr = 1;
    const decoder = new FrameDecoder();
    c.sock = net.connect(port, '127.0.0.1');
    c.sock.on('data', (d) => {
      for (const f of decoder.push(d)) {
        c.waiting.get(f.corrId)?.({ type: f.type, body: JSON.parse(f.payload.toString()) });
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
  close() { this.sock.destroy(); }
}

const freePort = () => new Promise((resolve) => {
  const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); });
});

test('dang nhap, dang xuat, doi mat khau', { skip }, async (t) => {
  const dbName = `exam_test_${process.pid}`;
  const url = new URL(process.env.DATABASE_URL);
  url.pathname = `/${dbName}`;
  const admin = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const db = new Pool({ connectionString: url.href });
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-auth-'));
  const sock = path.join(dir, 'b.sock');
  const logFile = path.join(dir, 'out.log');
  const logFd = fs.openSync(logFile, 'a');
  const children = [];
  const opened = [];
  const secrets = [PW];
  let port;

  const run = (cmd, args) => children.push(spawn(cmd, args, {
    stdio: ['ignore', logFd, logFd], env: { ...process.env, DATABASE_URL: url.href, EXAM_TEST: '' },
  }));
  const connect = async () => { const c = await Client.open(port); opened.push(c); return c; };
  const expectError = (r, code) => { assert.equal(r.type, MSG.ERROR); assert.equal(r.body.code, code); };
  const expectLogin = (r) => { assert.equal(r.type, MSG.AUTH_LOGIN_OK, JSON.stringify(r.body)); secrets.push(r.body.token); };
  const hash = await bcrypt.hash(PW, 10);
  const addUser = async (name, cols = {}) => {
    const row = { login_name: name, display_name: name, role: 'STUDENT', password_hash: hash, ...cols };
    const keys = Object.keys(row);
    const { rows } = await db.query(
      `INSERT INTO users (${keys}) VALUES (${keys.map((_, k) => `$${k + 1}`)}) RETURNING id`, Object.values(row));
    return rows[0].id;
  };
  const one = async (sql, args) => (await db.query(sql, args)).rows[0];

  t.after(async () => {
    for (const c of opened) c.close();
    for (const p of children) p.kill('SIGTERM');
    await Promise.all(children.map((p) => p.exitCode ?? new Promise((r) => p.once('exit', r))));
    fs.closeSync(logFd);
    fs.rmSync(dir, { recursive: true });
    await db.end();
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.end();
  });

  await admin.query(`CREATE DATABASE ${dbName}`);
  const migrations = path.join(ROOT, 'database', 'migrations');
  for (const f of fs.readdirSync(migrations).sort()) {
    if (f === '006_seed_admin.sql') continue;   // dùng lệnh riêng của psql
    await db.query(fs.readFileSync(path.join(migrations, f), 'utf8'));
  }
  port = await freePort();
  run(process.execPath, [path.join(ROOT, 'backend', 'backend.js'), '--socket', sock]);
  for (let k = 0; k < 100 && !fs.existsSync(sock); k++) await sleep(50);
  run(GATEWAY, ['-i', '0', '-b', sock, String(port)]);
  for (let k = 0; ; k++) {   // chờ gateway nghe và nối được backend
    const hello = await Client.open(port).then(async (c) => { const r = await c.request(MSG.HELLO); c.close(); return r; }, () => null);
    if (hello?.body.backend) break;
    assert.ok(k < 60, 'gateway/backend khong khoi dong');
    await sleep(50);
  }

  await t.test('dung ten hoac email (khong phan biet hoa thuong); DB chi luu sha256(token)', async () => {
    const id = await addUser('an', { email: 'an@x.vn', role: 'TEACHER' });
    for (const login of ['AN', 'An@X.vn']) {
      const r = await (await connect()).login(login);
      expectLogin(r);
      assert.deepEqual(r.body.user, { id, loginName: 'an', displayName: 'an', role: 'TEACHER' });
      assert.equal(r.body.mustChangePassword, false);
      const s = await one('SELECT * FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [id]);
      assert.match(r.body.token, /^[0-9a-f]{64}$/);
      assert.deepEqual(s.token_hash, sha256(r.body.token));
      assert.equal(s.expires_at.toISOString(), r.body.expiresAt);
    }
    const old = await one('SELECT revoke_reason FROM user_sessions WHERE user_id = $1 AND revoked_at IS NOT NULL', [id]);
    assert.equal(old.revoke_reason, 'NEW_LOGIN');
    // Kết nối đầu mất quyền ngay khi máy khác đăng nhập
    expectError(await opened[0].request(0x30), 'UNAUTHENTICATED');
    expectError(await opened[1].request(0x30), 'UNKNOWN_TYPE');
  });

  await t.test('sai ten va sai mat khau tra cung mot loi; thieu truong -> BAD_REQUEST', async () => {
    await addUser('binh');
    const c = await connect();
    const a = await c.login('khong-co');
    const b = await c.login('binh', 'sai');
    expectError(a, 'INVALID_CREDENTIALS');
    assert.deepEqual(a, b);
    for (const body of [null, {}, { login: 'binh' }, { login: ['binh'], password: PW }, { login: 'a\0', password: PW }]) {
      expectError(await c.request(MSG.AUTH_LOGIN, body), 'BAD_REQUEST');
    }
  });

  await t.test('sai 5 lan -> TEMP_LOCKED ca khi dung mat khau; het 15 phut thi vao duoc', async () => {
    const id = await addUser('chi');
    const c = await connect();
    for (let k = 0; k < 5; k++) expectError(await c.login('chi', 'sai'), 'INVALID_CREDENTIALS');
    const r = await c.login('chi');
    expectError(r, 'TEMP_LOCKED');
    assert.ok(r.body.retryAfterSeconds > 890 && r.body.retryAfterSeconds <= 900, String(r.body.retryAfterSeconds));
    await db.query(`UPDATE users SET locked_until = locked_until - interval '15 minutes' WHERE id = $1`, [id]);
    expectLogin(await c.login('chi'));
  });

  await t.test('cua so 15 phut: 4 lan sai cu khong tinh; dang nhap dung xoa bo dem', async () => {
    const id = await addUser('dung');
    const c = await connect();
    const count = async () => (await one('SELECT failed_login_count n FROM users WHERE id = $1', [id])).n;
    for (let k = 0; k < 4; k++) await c.login('dung', 'sai');
    await db.query(`UPDATE users SET first_failed_at = first_failed_at - interval '15 minutes' WHERE id = $1`, [id]);
    expectError(await c.login('dung', 'sai'), 'INVALID_CREDENTIALS');
    assert.equal(await count(), 1);
    expectLogin(await c.login('dung'));
    assert.equal(await count(), 0);
  });

  await t.test('20 lan thu sai song song: khong lot qua khoa', async () => {
    await addUser('song');
    const cs = await Promise.all(Array.from({ length: 20 }, connect));
    const codes = (await Promise.all(cs.map((c) => c.login('song', 'sai')))).map((r) => r.body.code);
    assert.equal(codes.filter((x) => x === 'INVALID_CREDENTIALS').length, 5);
    assert.equal(codes.filter((x) => x === 'TEMP_LOCKED').length, 15);
  });

  await t.test('tai khoan LOCKED / DISABLED: chi lo ra khi dung mat khau', async () => {
    const c = await connect();
    for (const status of ['LOCKED', 'DISABLED']) {
      await addUser(`k-${status}`, { status });
      expectError(await c.login(`k-${status}`, 'sai'), 'INVALID_CREDENTIALS');
      expectError(await c.login(`k-${status}`), 'ACCOUNT_LOCKED');
    }
  });

  await t.test('chua dang nhap: moi lenh khac bi chan, PING van chay', async () => {
    const c = await connect();
    for (const type of [MSG.ECHO, MSG.AUTH_LOGOUT, MSG.AUTH_CHANGE_PW, 0x20, 0x4f]) expectError(await c.request(type), 'UNAUTHENTICATED');
    assert.equal((await c.request(MSG.PING)).type, MSG.PONG);
  });

  await t.test('khong mao danh duoc connId cua ket noi khac', async () => {
    await addUser('nan');
    const victim = await connect();
    const { connId } = (await victim.request(MSG.HELLO)).body;
    expectLogin(await victim.login('nan'));
    const evil = await connect();
    expectError(await evil.request(MSG.AUTH_LOGOUT, `1,"connId":${connId}`), 'BAD_REQUEST');
    expectError(await victim.request(0x30), 'UNKNOWN_TYPE');   // nạn nhân vẫn đang đăng nhập
  });

  await t.test('lan dau: bi chan toi khi doi mat khau; doi xong token cu mat hieu luc', async () => {
    const id = await addUser('moi', { must_change_password: true });
    const next = 'matkhaumoi9';
    secrets.push(next);
    const c = await connect();
    const change = (currentPassword, newPassword) => c.request(MSG.AUTH_CHANGE_PW, { currentPassword, newPassword });
    const r = await c.login('moi');
    expectLogin(r);
    assert.equal(r.body.mustChangePassword, true);
    for (const type of [MSG.ECHO, 0x30]) expectError(await c.request(type), 'PASSWORD_CHANGE_REQUIRED');
    assert.equal((await c.request(MSG.PING)).type, MSG.PONG);
    expectError(await change('sai', next), 'WRONG_CURRENT_PASSWORD');
    expectError(await change(PW, 'yeu'), 'WEAK_PASSWORD');
    expectError(await change(PW, PW), 'SAME_PASSWORD');
    assert.equal((await change(PW, next)).type, MSG.AUTH_CHANGE_PW_OK);

    const s = await one('SELECT revoke_reason FROM user_sessions WHERE token_hash = $1', [sha256(r.body.token)]);
    assert.equal(s.revoke_reason, 'PASSWORD_CHANGED');
    expectError(await c.request(0x30), 'UNAUTHENTICATED');
    expectError(await c.login('moi'), 'INVALID_CREDENTIALS');
    const again = await c.login('moi', next);
    expectLogin(again);
    assert.equal(again.body.mustChangePassword, false);
    assert.ok((await one('SELECT password_changed_at t FROM users WHERE id = $1', [id])).t);
  });

  await t.test('dang thi thi khong doi duoc mat khau', async () => {
    const id = await addUser('thi');
    const room = await one(`INSERT INTO exam_rooms (room_code, title, owner_id, duration_seconds) VALUES ('R1', 'R1', $1, 60) RETURNING id`, [id]);
    await db.query('INSERT INTO room_participants (room_id, user_id) VALUES ($1, $2)', [room.id, id]);
    await db.query(`INSERT INTO attempts (kind, room_id, user_id, status) VALUES ('EXAM', $1, $2, 'IN_PROGRESS')`, [room.id, id]);
    const c = await connect();
    expectLogin(await c.login('thi'));
    expectError(await c.request(MSG.AUTH_CHANGE_PW, { currentPassword: PW, newPassword: 'khacnhau1' }), 'IN_EXAM');
    expectError(await c.request(0x30), 'UNKNOWN_TYPE');   // vẫn còn đăng nhập
  });

  await t.test('dang xuat thu hoi phien; mat ket noi thi khong', async () => {
    await addUser('ra');
    const c = await connect();
    const a = await c.login('ra');
    expectLogin(a);
    assert.equal((await c.request(MSG.AUTH_LOGOUT)).type, MSG.AUTH_LOGOUT_OK);
    const reason = (tok) => one('SELECT revoked_at, revoke_reason FROM user_sessions WHERE token_hash = $1', [sha256(tok)]);
    assert.equal((await reason(a.body.token)).revoke_reason, 'LOGOUT');
    expectError(await c.request(0x30), 'UNAUTHENTICATED');
    const b = await c.login('ra');
    expectLogin(b);
    c.close();
    await sleep(200);
    assert.equal((await reason(b.body.token)).revoked_at, null);
  });

  await t.test('doi tai khoan tren cung ket noi: phien cu bi thu hoi', async () => {
    await addUser('u1');
    await addUser('u2');
    const c = await connect();
    const a = await c.login('u1');
    expectLogin(a);
    expectLogin(await c.login('u2'));
    assert.ok((await one('SELECT revoked_at FROM user_sessions WHERE token_hash = $1', [sha256(a.body.token)])).revoked_at);
  });

  await t.test('hash cost 12 (tu seed) duoc bam lai thanh cost 10', async () => {
    const id = await addUser('seed', { password_hash: (await bcrypt.hash(PW, 12)).replace('$2b$', '$2a$') });
    const c = await connect();
    expectLogin(await c.login('seed'));
    const { password_hash: h } = await one('SELECT password_hash FROM users WHERE id = $1', [id]);
    assert.equal(bcrypt.getRounds(h), 10);
    expectLogin(await c.login('seed'));
  });

  await t.test('tai: 250 client dang nhap cung luc <= 10 s, PING van duoc tra loi', async (tt) => {
    for (const c of opened.splice(0)) c.close();
    const N = 250;
    for (let k = 0; k < N; k++) await addUser(`load${k}`);
    const cs = await Promise.all(Array.from({ length: N }, connect));
    const pinger = await connect();
    let done = false;
    let worstPing = 0;
    let pings = 0;
    const pinging = (async () => {
      while (!done) {
        const t0 = performance.now();
        await pinger.request(MSG.PING);
        worstPing = Math.max(worstPing, performance.now() - t0);
        pings++;
        await sleep(20);
      }
    })();
    const t0 = performance.now();
    const rs = await Promise.all(cs.map((c, k) => c.login(`load${k}`)));
    const ms = performance.now() - t0;
    done = true;
    await pinging;
    tt.diagnostic(`250 dang nhap: ${ms.toFixed(0)} ms; ${pings} PING, cham nhat ${worstPing.toFixed(0)} ms`);
    rs.forEach(expectLogin);
    assert.ok(ms <= 10000);
    assert.ok(pings > 0 && worstPing < 1000);
  });

  await t.test('audit_logs va file log khong chua mat khau hay token', async () => {
    const { rows } = await db.query('SELECT action, result, count(*)::int n FROM audit_logs GROUP BY 1, 2');
    const seen = new Set(rows.map((r) => `${r.action}:${r.result}`));
    for (const k of ['LOGIN:SUCCESS', 'LOGIN:FAILURE', 'LOGIN:DENIED', 'LOGOUT:SUCCESS', 'CHANGE_PASSWORD:SUCCESS', 'CHANGE_PASSWORD:FAILURE']) {
      assert.ok(seen.has(k), k);
    }
    const audit = (await one(`SELECT string_agg(a::text, E'\\n') s FROM audit_logs a`)).s;
    const logs = fs.readFileSync(logFile, 'utf8');
    assert.match(logs, /0x10/);   // log gateway có thật
    for (const s of secrets) assert.ok(!audit.includes(s) && !logs.includes(s), 'lo mat khau hoac token');
  });
});

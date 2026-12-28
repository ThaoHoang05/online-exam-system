'use strict';
// Kiểm thử CV-14 qua gateway thật, với thời hạn phiên 3 giây; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { MSG } = require('../frame');
const { createAuth } = require('../auth');
const { setup, skip, expectError, sha256, sleep, PW } = require('./harness');

const IDLE_S = 3;
const CMD = 0x30;   // lệnh bất kỳ cần đăng nhập; được qua cổng thì nhận UNKNOWN_TYPE

test('phien: mot phien moi tai khoan, noi lai, het han', { skip, concurrency: true }, async (t) => {
  const { db, one, connect, secrets, addUser, startExam, expectLogin, readLogs, restartBackend } =
    await setup(t, { SESSION_IDLE_SECONDS: String(IDLE_S) });
  await db.query(`DELETE FROM system_settings WHERE setting_key = 'session_idle_minutes'`);   // để biến môi trường có hiệu lực
  await restartBackend();
  const alive = async (c) => expectError(await c.request(CMD), 'UNKNOWN_TYPE');
  const revoked = (reason) => ({ kind: 'SESSION_REVOKED', reason });
  const loggedIn = async (name, cols) => {
    const id = await addUser(name, cols);
    const c = await connect();
    const r = await c.login(name);
    expectLogin(r);
    return { id, c, token: r.body.token, body: r.body };
  };
  const waitPush = async (c) => { for (let k = 0; k < 100 && !c.pushed.length; k++) await sleep(20); return c.pushed[0]; };
  const row = (token) => one('SELECT * FROM user_sessions WHERE token_hash = $1', [sha256(token)]);

  await t.test('B dang nhap -> A nhan NOTICE NEW_LOGIN <= 2 s, lenh sau cua A bi chan', async () => {
    const a = await loggedIn('a1');
    const b = await connect();
    const t0 = performance.now();
    expectLogin(await b.login('a1'));
    const n = await waitPush(a.c);
    assert.equal(n.type, MSG.NOTICE);
    assert.deepEqual(n.body, revoked('NEW_LOGIN'));
    assert.ok(n.at - t0 <= 2000);
    expectError(await a.c.request(CMD), 'UNAUTHENTICATED');
    await alive(b);
    assert.equal(b.pushed.length, 0);
    // Đăng nhập lại chính tài khoản đó trên cùng kết nối: không tự báo cho mình
    expectLogin(await b.login('a1'));
    await alive(b);
    assert.equal(b.pushed.length, 0);
  });

  await t.test('A offline luc B dang nhap -> A resume nhan SESSION_REVOKED NEW_LOGIN', async () => {
    const a = await loggedIn('a2');
    a.c.close();
    await sleep(100);
    const b = await connect();
    expectLogin(await b.login('a2'));
    const r = await (await connect()).resume(a.token);
    expectError(r, 'SESSION_REVOKED');
    assert.equal(r.body.reason, 'NEW_LOGIN');
    await alive(b);
  });

  await t.test('dong TCP roi resume -> dung user, khong gui lai token', async () => {
    const a = await loggedIn('a3', { role: 'TEACHER', must_change_password: true });
    a.c.close();
    await sleep(100);
    const c = await connect();
    const r = await c.resume(a.token);
    assert.equal(r.type, MSG.AUTH_RESUME_OK);
    assert.deepEqual(r.body, { user: a.body.user, mustChangePassword: true, expiresAt: a.body.expiresAt });
    expectError(await c.request(CMD), 'PASSWORD_CHANGE_REQUIRED');
  });

  await t.test('token sai dang -> BAD_REQUEST; token la -> SESSION_EXPIRED; sau dang xuat -> SESSION_REVOKED', async () => {
    const a = await loggedIn('a4');
    await a.c.request(MSG.AUTH_LOGOUT);
    for (const token of [undefined, 'zz', 'A'.repeat(64), [a.token]]) expectError(await a.c.resume(token), 'BAD_REQUEST');
    expectError(await a.c.resume('0'.repeat(64)), 'SESSION_EXPIRED');
    const r = await a.c.resume(a.token);
    expectError(r, 'SESSION_REVOKED');
    assert.equal(r.body.reason, 'LOGOUT');
  });

  await t.test('ket noi nua mo: ket noi moi nhan tin day, ket noi cu khong; cu dong khong anh huong moi', async () => {
    const a = await loggedIn('a5');
    const fresh = await connect();
    assert.equal((await fresh.resume(a.token)).type, MSG.AUTH_RESUME_OK);
    expectError(await a.c.request(CMD), 'UNAUTHENTICATED');
    a.c.close();
    await sleep(100);
    await alive(fresh);
    const old = await connect();     // lại nối thêm lần nữa, rồi để máy khác đăng nhập
    assert.equal((await old.resume(a.token)).type, MSG.AUTH_RESUME_OK);
    expectLogin(await (await connect()).login('a5'));
    assert.deepEqual((await waitPush(old)).body, revoked('NEW_LOGIN'));
    await sleep(100);
    assert.equal(fresh.pushed.length, 0);
  });

  await t.test('backend khoi dong lai -> resume duoc, tren ket noi cu lan ket noi moi', async () => {
    const a = await loggedIn('a6');
    const b = await loggedIn('b6');
    b.c.close();
    await db.query(`UPDATE user_sessions SET expires_at = now() + interval '1 minute' WHERE revoked_at IS NULL`);
    await restartBackend();
    expectError(await a.c.request(CMD), 'UNAUTHENTICATED');   // TCP tới gateway vẫn mở
    assert.equal((await a.c.resume(a.token)).type, MSG.AUTH_RESUME_OK);
    await alive(a.c);
    const c = await connect();
    assert.equal((await c.resume(b.token)).body.user.loginName, 'b6');
    await alive(c);
  });

  // Các ca chờ hết hạn không phụ thuộc nhau: chạy song song cho nhanh
  await Promise.all([
    t.test('chi PING qua han -> SESSION_EXPIRED; resume cung SESSION_EXPIRED', async () => {
      const a = await loggedIn('p1');
      for (let k = 0; k < IDLE_S * 2 + 1; k++) { await sleep(500); await a.c.request(MSG.PING); }
      expectError(await a.c.request(CMD), 'SESSION_EXPIRED');
      expectError(await a.c.resume(a.token), 'SESSION_EXPIRED');
      assert.equal((await row(a.token)).revoke_reason, 'EXPIRED');
      expectLogin(await a.c.login('p1'));
      await alive(a.c);
    }),
    t.test('offline qua han -> resume nhan SESSION_EXPIRED', async () => {
      const a = await loggedIn('p2');
      a.c.close();
      await sleep(IDLE_S * 1000 + 300);
      expectError(await (await connect()).resume(a.token), 'SESSION_EXPIRED');
    }),
    t.test('co thao tac thi duoc gia han, ke ca khi vua rot mang; DB chi ghi 1 lan / phut', async () => {
      const a = await loggedIn('p3');
      const saved = (await row(a.token)).expires_at.getTime();
      for (let k = 0; k < 4; k++) { await sleep(1000); await alive(a.c); }   // 4 s > 3 s
      assert.equal((await row(a.token)).expires_at.getTime(), saved);
      a.c.close();
      await sleep(100);
      const c = await connect();
      assert.equal((await c.resume(a.token)).type, MSG.AUTH_RESUME_OK);
      await alive(c);
    }),
    t.test('dang thi thi khong het han; nop bai roi ranh qua han thi het', async () => {
      const a = await loggedIn('p4');
      const attempt = await startExam(a.id);
      await sleep(IDLE_S * 1000 + 300);
      a.c.close();
      await sleep(100);
      const c = await connect();
      assert.equal((await c.resume(a.token)).type, MSG.AUTH_RESUME_OK);
      await sleep(IDLE_S * 1000 + 300);
      await alive(c);
      await db.query(`UPDATE attempts SET status = 'SUBMITTED', submitted_at = now() WHERE id = $1`, [attempt]);
      await sleep(IDLE_S * 1000 + 300);
      expectError(await c.request(CMD), 'SESSION_EXPIRED');
    }),
  ]);

  await t.test('goi thang auth.js: sweep, setInExam, revokeSessions', async () => {
    const pushed = [];
    const idleMs = 400;
    const auth = createAuth({ pool: db, getSettings: () => ({ session_idle_minutes: idleMs / 60000, max_failed_logins: 5 }), log: assert.fail, push: (connId, type, body) => pushed.push({ connId, type, ...body }) });
    const login = async (name, connId) => {
      const userId = await addUser(name);
      const conn = auth.open(connId, '10.0.0.1');
      let r;
      await auth.handle(conn, MSG.AUTH_LOGIN, { login: name, password: PW }, (type, body) => { r = { type, body }; });
      expectLogin(r);
      return { userId, conn };
    };
    const idle = await login('s1', 1);
    const exam = await login('s2', 2);
    const other = await login('s3', 3);
    auth.setInExam(exam.userId, true);

    await auth.revokeSessions(other.userId, 'PASSWORD_CHANGED', other.conn.auth.id);
    assert.ok(other.conn.auth, 'phien duoc chua lai');
    await auth.revokeSessions(other.userId, 'PASSWORD_CHANGED');
    assert.equal(other.conn.auth, null);
    assert.deepEqual(pushed.splice(0), [{ connId: 3, type: MSG.NOTICE, ...revoked('PASSWORD_CHANGED') }]);

    await sleep(idleMs + 50);
    await auth.sweep();
    assert.deepEqual(pushed.splice(0), [{ connId: 1, type: MSG.NOTICE, ...revoked('EXPIRED') }]);
    assert.equal(await auth.check(idle.conn, CMD), 'SESSION_EXPIRED');
    assert.ok(exam.conn.auth);

    auth.setInExam(exam.userId, false);   // vừa nộp: đếm lại từ đầu
    await auth.sweep();
    assert.equal(pushed.length, 0);
    await sleep(idleMs + 50);
    await auth.sweep();
    assert.deepEqual(pushed, [{ connId: 2, type: MSG.NOTICE, ...revoked('EXPIRED') }]);
  });

  await t.test('doi mat khau: may giu token cu resume nhan PASSWORD_CHANGED', async () => {
    const a = await loggedIn('c1');
    secrets.push('matkhaumoi9');
    const r = await a.c.request(MSG.AUTH_CHANGE_PW, { currentPassword: PW, newPassword: 'matkhaumoi9' });
    assert.equal(r.type, MSG.AUTH_CHANGE_PW_OK);
    assert.equal(a.c.pushed.length, 0);   // máy vừa đổi đã có câu trả lời, không cần NOTICE
    const b = await (await connect()).resume(a.token);
    expectError(b, 'SESSION_REVOKED');
    assert.equal(b.body.reason, 'PASSWORD_CHANGED');
  });

  await t.test('tai: 250 client cung rot roi noi lai <= 5 s, khong ghi DB', async (tt) => {
    const users = await Promise.all(Array.from({ length: 250 }, async (_, k) => {
      const token = crypto.randomBytes(32).toString('hex');
      const id = await addUser(`load${k}`);
      await db.query(`INSERT INTO user_sessions (user_id, token_hash, expires_at) VALUES ($1, $2, now() + interval '1 hour')`, [id, sha256(token)]);
      secrets.push(token);
      return { id, token };
    }));
    const state = () => one(`SELECT md5(string_agg(s::text, '' ORDER BY id)) AS sessions, (SELECT count(*) FROM audit_logs) AS audits FROM user_sessions s`);
    const before = await state();
    const wave = async () => {
      const t0 = performance.now();
      const cs = await Promise.all(users.map(connect));
      const rs = await Promise.all(cs.map((c, k) => c.resume(users[k].token)));
      const ms = performance.now() - t0;
      rs.forEach((r, k) => { assert.equal(r.type, MSG.AUTH_RESUME_OK, JSON.stringify(r)); assert.equal(r.body.user.id, users[k].id); });
      assert.ok(ms <= 5000);
      for (const c of cs) c.close();
      await sleep(200);
      return ms.toFixed(0);
    };
    // Lượt 1 nạp phiên từ DB (như sau khi backend khởi động lại), lượt 2 phiên đã có trong bộ nhớ
    tt.diagnostic(`250 noi lai: ${await wave()} ms (nap tu DB), ${await wave()} ms (trong bo nho)`);
    assert.deepEqual(await state(), before);
  });

  await t.test('audit ghi moi lan thu hoi kem ly do; log va audit khong chua token', async () => {
    const { rows } = await db.query(`SELECT DISTINCT details->>'reason' r FROM audit_logs WHERE action = 'session.revoked'`);
    assert.deepEqual(rows.map((x) => x.r).sort(), ['EXPIRED', 'LOGOUT', 'NEW_LOGIN', 'PASSWORD_CHANGED']);
    const n = await one(`SELECT (SELECT count(*) FROM user_sessions WHERE revoked_at IS NOT NULL) AS sessions,
                                (SELECT count(*) FROM audit_logs WHERE action = 'session.revoked') AS audits`);
    assert.equal(n.audits, n.sessions);
    const text = readLogs() + (await one(`SELECT string_agg(a::text, E'\\n') s FROM audit_logs a`)).s;
    for (const s of secrets) assert.ok(!text.includes(s), 'lo mat khau hoac token');
  });
});

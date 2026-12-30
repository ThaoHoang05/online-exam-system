'use strict';
// Kiểm thử CV-13 qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const bcrypt = require('bcrypt');
const { MSG } = require('../frame');
const { setup, skip, expectError, sha256, sleep, PW, NO_SUCH_CMD } = require('./harness');

test('dang nhap, dang xuat, doi mat khau', { skip }, async (t) => {
  const { db, one, connect, opened, secrets, addUser, startExam, expectLogin, readLogs } = await setup(t);

  await t.test('dung ten hoac email (khong phan biet hoa thuong); DB chi luu sha256(token)', async () => {
    const id = await addUser('an', { email: 'an@x.vn', role: 'TEACHER' });
    for (const login of ['AN', 'An@X.vn']) {
      const r = await (await connect()).login(login);
      expectLogin(r);
      assert.deepEqual(r.body.user, { id, loginName: 'an', displayName: 'an', studentNo: null, email: 'an@x.vn', role: 'TEACHER' });
      assert.equal(r.body.mustChangePassword, false);
      const s = await one('SELECT * FROM user_sessions WHERE user_id = $1 AND revoked_at IS NULL', [id]);
      assert.match(r.body.token, /^[0-9a-f]{64}$/);
      assert.deepEqual(s.token_hash, sha256(r.body.token));
      assert.equal(s.expires_at.toISOString(), r.body.expiresAt);
    }
    const old = await one('SELECT revoke_reason FROM user_sessions WHERE user_id = $1 AND revoked_at IS NOT NULL', [id]);
    assert.equal(old.revoke_reason, 'NEW_LOGIN');
    // Kết nối đầu mất quyền ngay khi máy khác đăng nhập
    expectError(await opened[0].request(NO_SUCH_CMD), 'UNAUTHENTICATED');
    expectError(await opened[1].request(NO_SUCH_CMD), 'UNKNOWN_TYPE');
  });

  await t.test('thi sinh: dang nhap va noi lai deu tra MSSV, email', async () => {
    await addUser('hoa', { email: 'hoa@x.vn', student_no: '20229999' });
    const r = await (await connect()).login('hoa');
    expectLogin(r);
    const again = await (await connect()).resume(r.body.token);
    for (const { user } of [r.body, again.body]) assert.deepEqual([user.studentNo, user.email], ['20229999', 'hoa@x.vn']);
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
    expectError(await victim.request(NO_SUCH_CMD), 'UNKNOWN_TYPE');   // nạn nhân vẫn đang đăng nhập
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
    for (const type of [MSG.ECHO, NO_SUCH_CMD]) expectError(await c.request(type), 'PASSWORD_CHANGE_REQUIRED');
    assert.equal((await c.request(MSG.PING)).type, MSG.PONG);
    expectError(await change('sai', next), 'WRONG_CURRENT_PASSWORD');
    expectError(await change(PW, 'yeu'), 'WEAK_PASSWORD');
    expectError(await change(PW, PW), 'SAME_PASSWORD');
    assert.equal((await change(PW, next)).type, MSG.AUTH_CHANGE_PW_OK);

    const s = await one('SELECT revoke_reason FROM user_sessions WHERE token_hash = $1', [sha256(r.body.token)]);
    assert.equal(s.revoke_reason, 'PASSWORD_CHANGED');
    expectError(await c.request(NO_SUCH_CMD), 'UNAUTHENTICATED');
    expectError(await c.login('moi'), 'INVALID_CREDENTIALS');
    const again = await c.login('moi', next);
    expectLogin(again);
    assert.equal(again.body.mustChangePassword, false);
    assert.ok((await one('SELECT password_changed_at t FROM users WHERE id = $1', [id])).t);
  });

  await t.test('dang thi thi khong doi duoc mat khau', async () => {
    const id = await addUser('thi');
    await startExam(id);
    const c = await connect();
    expectLogin(await c.login('thi'));
    expectError(await c.request(MSG.AUTH_CHANGE_PW, { currentPassword: PW, newPassword: 'khacnhau1' }), 'IN_EXAM');
    expectError(await c.request(NO_SUCH_CMD), 'UNKNOWN_TYPE');   // vẫn còn đăng nhập
  });

  await t.test('dang xuat thu hoi phien; mat ket noi thi khong', async () => {
    await addUser('ra');
    const c = await connect();
    const a = await c.login('ra');
    expectLogin(a);
    assert.equal((await c.request(MSG.AUTH_LOGOUT)).type, MSG.AUTH_LOGOUT_OK);
    const reason = (tok) => one('SELECT revoked_at, revoke_reason FROM user_sessions WHERE token_hash = $1', [sha256(tok)]);
    assert.equal((await reason(a.body.token)).revoke_reason, 'LOGOUT');
    expectError(await c.request(NO_SUCH_CMD), 'UNAUTHENTICATED');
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
    for (const k of ['auth.login:SUCCESS', 'auth.login:FAILURE', 'auth.login:DENIED', 'auth.logout:SUCCESS', 'auth.change_password:SUCCESS', 'auth.change_password:FAILURE']) {
      assert.ok(seen.has(k), k);
    }
    const audit = (await one(`SELECT string_agg(a::text, E'\\n') s FROM audit_logs a`)).s;
    const logs = readLogs();
    assert.match(logs, /0x10/);   // log gateway có thật
    for (const s of secrets) assert.ok(!audit.includes(s) && !logs.includes(s), 'lo mat khau hoac token');
  });
});

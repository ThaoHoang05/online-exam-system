'use strict';
// Kiểm thử CV-34 qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { MSG } = require('../frame');
const { setup, skip, expectError, sleep } = require('./harness');

test('log hoat dong va cau hinh', { skip }, async (t) => {
  const { db, one, addUser, connect, expectLogin, restartBackend, readLogs } = await setup(t);
  const adminId = await addUser('admin', { role: 'ADMIN' });
  const signIn = async (login) => { const c = await connect(); expectLogin(await c.login(login)); return c; };
  let admin = await signIn('admin');
  const ok = async (type, body) => { const r = await admin.request(type, body); assert.equal(r.type, type + 1, JSON.stringify(r.body)); return r.body; };
  const query = (body) => ok(MSG.LOG_QUERY, body);
  const config = async (key, value) => (await ok(MSG.CONFIG_SET, { key, value })).setting;
  const addLog = (userId, at, action = 'auth.login') => db.query(
    `INSERT INTO audit_logs (actor_user_id, action, result, occurred_at) VALUES ($1, $2, 'SUCCESS', $3)`, [userId, action, at]);

  await t.test('loc mot nguoi trong mot ngay, tinh theo gio Viet Nam', async () => {
    const [an, binh] = [await addUser('an'), await addUser('binh')];
    const times = ['2026-01-04T23:30:00+07:00', '2026-01-05T00:00:00+07:00', '2026-01-05T00:30:00+07:00', '2026-01-05T23:30:00+07:00',
      '2026-01-05T23:59:59.999999+07:00', '2026-01-06T00:00:00+07:00', '2026-01-06T00:30:00+07:00'];
    for (const at of times) for (const id of [an, binh]) await addLog(id, at);
    await addLog(an, '2026-01-05T10:00:00+07:00', 'auth.logout');
    const day = { userId: an, from: '2026-01-05', to: '2026-01-05' };
    const r = await query({ ...day, action: 'auth.login' });
    assert.deepEqual(r.items.map((x) => x.at),
      ['2026-01-05T16:59:59.999Z', '2026-01-05T16:30:00.000Z', '2026-01-04T17:30:00.000Z', '2026-01-04T17:00:00.000Z']);
    assert.ok(r.items.every((x) => x.user.loginName === 'an'));
    assert.equal(r.nextCursor, null);
    assert.equal((await query(day)).items.length, 5);
    assert.equal((await query({ ...day, result: 'DENIED' })).items.length, 0);
  });

  await t.test('phan trang khi log moi van duoc chen, ke ca nhieu dong cung thoi diem: khong mat, khong lap', async () => {
    const id = await addUser('nhieu');
    for (let k = 0; k < 130; k++) await addLog(id, `2026-02-01T00:00:00.${String(Math.floor(k / 3)).padStart(6, '0')}Z`);   // cách nhau 1 micro giây
    const seen = [];
    let cursor = null;
    const sizes = [];
    do {
      const r = await query({ userId: id, cursor });
      seen.push(...r.items.map((x) => x.id));
      sizes.push(r.items.length);
      cursor = r.nextCursor;
      await addLog(id, new Date());
    } while (cursor);
    assert.deepEqual(sizes, [50, 50, 30]);
    assert.equal(new Set(seen).size, 130);
    assert.deepEqual(seen, [...seen].sort((a, b) => b - a));
  });

  await t.test('dong log du thoi gian, nguoi, IP, hanh dong, doi tuong, ket qua', async () => {
    const id = await addUser('khoa');
    await ok(MSG.ACCOUNT_UPDATE, { userId: id, op: 'lock' });
    const { items } = await query({ action: 'account.lock' });
    assert.equal(items.length, 1);
    const { id: logId, at, ...rest } = items[0];
    assert.ok(logId && Date.now() - new Date(at) < 10000);
    assert.deepEqual(rest, {
      user: { id: adminId, loginName: 'admin' }, ip: '127.0.0.1', action: 'account.lock',
      entityType: 'user', entityId: id, entityName: 'khoa', result: 'SUCCESS', details: {},
    });
  });

  await t.test('bo loc sai -> BAD_REQUEST', async () => {
    for (const body of [{ from: '2026-02-30' }, { to: '05/01/2026' }, { from: 5 }, { userId: 'x' }, { action: 'x' }, { result: 'x' },
      { cursor: 'x' }, { cursor: 5 }, { cursor: '2026-99-01T00:00:00.000000Z_1' }]) {
      expectError(await admin.request(MSG.LOG_QUERY, body), 'BAD_REQUEST');
    }
  });

  await t.test('khong ghi duoc audit_logs: thao tac chinh van thanh cong', async () => {
    const id = await addUser('khonglog');
    await db.query('ALTER TABLE audit_logs RENAME TO audit_logs_off');
    try {
      await signIn('khonglog');
      await ok(MSG.ACCOUNT_UPDATE, { userId: id, op: 'lock' });
      await config('min_room_gap_minutes', 45);
    } finally {
      await db.query('ALTER TABLE audit_logs_off RENAME TO audit_logs');
    }
    assert.equal((await one('SELECT status FROM users WHERE id = $1', [id])).status, 'LOCKED');
    assert.match(readLogs(), /audit log failed: account\.lock 42P01/);
  });

  await t.test('cau hinh: mac dinh, tran cung, ghi log cu -> moi', async () => {
    const { settings } = await ok(MSG.CONFIG_GET);
    assert.deepEqual(settings.max_students_per_batch.value, 250);
    assert.deepEqual([settings.session_idle_minutes.value, settings.max_failed_logins.value, settings.default_pass_score.value], [30, 5, 5]);
    const r = await admin.request(MSG.CONFIG_SET, { key: 'max_students_per_batch', value: 251 });
    expectError(r, 'OUT_OF_RANGE');
    assert.deepEqual([r.body.min, r.body.max], [1, 250]);
    expectError(await admin.request(MSG.CONFIG_SET, { key: 'max_students_per_room', value: 51 }), 'OUT_OF_RANGE');
    for (const [key, value] of [['max_students_per_batch', '3'], ['max_students_per_batch', 2.5], ['max_students_per_batch', null], ['max_students_per_batch', true], ['practice_enabled', 1], ['default_pass_score', 5.555], ['constructor', 1], [undefined, 1]]) {
      expectError(await admin.request(MSG.CONFIG_SET, { key, value }), 'BAD_REQUEST');
    }
    const s = await config('max_students_per_batch', 3);
    assert.deepEqual([s.key, s.value, s.updatedBy], ['max_students_per_batch', 3, 'admin']);
    assert.ok(Date.now() - new Date(s.updatedAt) < 10000);
    assert.equal((await ok(MSG.CONFIG_GET)).settings.max_students_per_batch.value, 3);
    assert.equal((await config('default_pass_score', 5.55)).value, 5.55);
    assert.equal((await config('practice_enabled', false)).value, false);
    const { items } = await query({ action: 'config.change' });
    assert.deepEqual(items.map((x) => x.details),
      [{ setting: 'practice_enabled', from: true, to: false }, { setting: 'default_pass_score', from: 5, to: 5.55 }, { setting: 'max_students_per_batch', from: 250, to: 3 }]);
  });

  await t.test('max_failed_logins va session_idle_minutes co hieu luc ngay', async () => {
    await config('max_failed_logins', 3);
    await addUser('sai3');
    const c = await connect();
    for (let k = 0; k < 3; k++) expectError(await c.login('sai3', 'sai'), 'INVALID_CREDENTIALS');
    expectError(await c.login('sai3'), 'TEMP_LOCKED');
    await config('session_idle_minutes', 5);
    await addUser('ngan');
    const r = await c.login('ngan');
    expectLogin(r);
    assert.ok(Math.abs(new Date(r.body.expiresAt) - Date.now() - 300000) < 5000);
  });

  await t.test('khoi dong lai: giu cau hinh da luu; DB bi sua tay vuot tran -> keo ve tran', async () => {
    await db.query(`UPDATE system_settings SET setting_value = '99' WHERE setting_key = 'max_students_per_room'`);
    await db.query(`UPDATE system_settings SET setting_value = '"abc"' WHERE setting_key = 'min_room_gap_minutes'`);
    await restartBackend();
    admin = await signIn('admin');
    const { settings } = await ok(MSG.CONFIG_GET);
    assert.deepEqual([settings.max_students_per_batch.value, settings.max_students_per_room.value, settings.min_room_gap_minutes.value, settings.practice_enabled.value], [3, 50, 30, false]);
  });

  await t.test('giang vien, thi sinh -> FORBIDDEN, gop thanh mot dong access.denied', async () => {
    for (const role of ['TEACHER', 'STUDENT']) {
      const id = await addUser(`cam-${role}`, { role });
      const c = await signIn(`cam-${role}`);
      for (const type of [MSG.LOG_QUERY, MSG.CONFIG_GET, MSG.CONFIG_SET]) {
        expectError(await c.request(type, { key: 'max_students_per_batch', value: 1 }), 'FORBIDDEN');
      }
      const { items } = await query({ userId: id, action: 'access.denied' });
      assert.deepEqual(items.map((x) => [x.result, x.details]), [['DENIED', { permission: 'log.view' }]]);
    }
  });

  await t.test('log:prune chi xoa dong cu hon so ngay', async () => {
    await db.query('DELETE FROM audit_logs WHERE occurred_at < now() - interval \'1 day\'');
    const keep = (await one('SELECT count(*)::int n FROM audit_logs')).n;
    await addLog(adminId, new Date(Date.now() - 101 * 86400000));
    await addLog(adminId, new Date(Date.now() - 99 * 86400000));
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${(await one('SELECT current_database() d')).d}`;
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'log-prune.js'), '--days', '100'],
      { env: { ...process.env, DATABASE_URL: url.href }, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /deleted 1 /);
    assert.equal((await one('SELECT count(*)::int n FROM audit_logs')).n, keep + 1);
  });
});

'use strict';
// Kiểm thử CV-19 qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { setup, skip, expectError, sleep, PW, NO_SUCH_CMD } = require('./harness');

const HEADER = 'login_name,display_name,student_no,email';
const csvOf = (...lines) => [HEADER, ...lines].join('\n');
const students = (n, prefix) => csvOf(...Array.from({ length: n }, (_, k) => `${prefix}${k},Sinh viên ${k},${prefix.toUpperCase()}${k},${prefix}${k}@x.vn`));

async function withAdmin(t, env) {
  const h = await setup(t, env);
  const adminId = await h.addUser('admin', { role: 'ADMIN' });
  const signIn = async (login, password) => { const c = await h.connect(); h.expectLogin(await c.login(login, password)); return c; };
  const admin = await signIn('admin');
  const ok = async (type, body, c = admin) => {
    const r = await c.request(type, body);
    assert.equal(r.type, type + 1, JSON.stringify(r.body));
    if (r.body.tempPassword) h.secrets.push(r.body.tempPassword);
    for (const x of r.body.created ?? []) if (x.tempPassword) h.secrets.push(x.tempPassword);
    return r.body;
  };
  return { ...h, adminId, admin, signIn, ok, importCsv: (csv, dryRun = false) => ok(MSG.ACCOUNT_IMPORT_STUDENTS, { csv, dryRun }) };
}

test('quan ly tai khoan', { skip }, async (t) => {
  const { db, one, addUser, startExam, connect, expectLogin, readLogs, secrets, admin, adminId, signIn, ok, importCsv } = await withAdmin(t);
  const count = async () => (await one('SELECT count(*)::int n FROM users')).n;
  const byName = (name) => one('SELECT * FROM users WHERE login_name = $1', [name]);
  const change = (userId, op, role) => ok(MSG.ACCOUNT_UPDATE, { userId, op, role });
  const changeError = async (body, code, c = admin) => expectError(await c.request(MSG.ACCOUNT_UPDATE, body), code);
  const audits = async (action, id) => (await db.query(
    `SELECT actor_user_id actor, host(client_ip) ip, result, details FROM audit_logs WHERE action = $1 AND entity_id IS NOT DISTINCT FROM $2`, [action, id])).rows;
  const byAdmin = (details = {}) => [{ actor: adminId, ip: '127.0.0.1', result: 'SUCCESS', details }];
  const waitPush = async (c) => { for (let k = 0; k < 100 && !c.pushed.length; k++) await sleep(20); return c.pushed.shift(); };

  await t.test('nhap 250 dong <= 10 s; dryRun khong ghi; dang nhap duoc va bi bat doi mat khau; nhap lai -> skipped', async (tt) => {
    const csv = students(250, 'sv');
    const before = await count();
    const dry = await importCsv(csv, true);
    assert.equal(dry.created.length, 250);
    assert.ok(dry.created.every((x) => x.tempPassword === undefined));
    assert.equal(await count(), before);
    assert.deepEqual(await audits('account.import', null), []);

    const t0 = performance.now();
    const r = await importCsv(csv);
    const ms = performance.now() - t0;
    tt.diagnostic(`nhap 250 dong: ${ms.toFixed(0)} ms`);
    assert.ok(ms <= 10000);
    assert.deepEqual([r.created.length, r.skipped.length, r.errors.length], [250, 0, 0]);
    assert.equal(new Set(r.created.map((x) => x.tempPassword)).size, 250);
    for (const x of r.created) assert.match(x.tempPassword, /^(?=.*[a-zA-Z])(?=.*\d)[a-zA-Z0-9]{10}$/);
    const u = await byName('sv7');
    assert.deepEqual([u.role, u.created_by, u.must_change_password, u.student_no], ['STUDENT', adminId, true, 'SV7']);

    await Promise.all(r.created.map(async (x) => {
      const c = await connect();
      const l = await c.login(x.loginName, x.tempPassword);
      expectLogin(l);
      assert.equal(l.body.mustChangePassword, true);
      expectError(await c.request(NO_SUCH_CMD), 'PASSWORD_CHANGE_REQUIRED');
    }));

    const again = await importCsv(csv);
    assert.deepEqual([again.created.length, again.skipped.length, again.errors.length], [0, 250, 0]);
    assert.equal(await count(), before + 250);
    assert.deepEqual((await audits('account.import', null)).map((a) => a.details),
      [{ created: 250, skipped: 0, errors: 0 }, { created: 0, skipped: 250, errors: 0 }]);
  });

  await t.test('dong loi bao dung so dong va ly do, dong hop le van duoc tao', async () => {
    const csv = csvOf(
      'tot1,Tốt Một,T1,t1@x.vn',            // 2
      'tot1,Trùng Tên,T2,',                 // 3: trùng dòng 2
      'loi1,Lỗi Email,T3,khong-phai-email', // 4
      'loi2,Thiếu Mã,,',                    // 5
      'sv0,Khác Mã,T6,',                    // 6: tên đã có, MSSV khác
      'loi3,Trùng Mã,SV1,sv1@x.vn',         // 7: MSSV và email đã có, tên khác
      'A b,,T8,',                           // 8
      'TOT.2,"Tốt, Hai",T9,');              // 9
    const expected = [
      [3, [{ field: 'loginName', code: 'DUPLICATE_IN_FILE', line: 2 }]],
      [4, [{ field: 'email', code: 'INVALID' }]],
      [5, [{ field: 'studentNo', code: 'REQUIRED' }]],
      [6, [{ field: 'loginName', code: 'DUPLICATE' }]],
      [7, [{ field: 'studentNo', code: 'DUPLICATE' }, { field: 'email', code: 'DUPLICATE' }]],
      [8, [{ field: 'loginName', code: 'INVALID' }, { field: 'displayName', code: 'REQUIRED' }]],
    ];
    for (const dryRun of [true, false]) {
      const r = await importCsv(csv, dryRun);
      assert.deepEqual(r.errors.map((e) => [e.line, e.errors]), expected);
      assert.deepEqual(r.created.map((x) => [x.line, x.loginName]), [[2, 'tot1'], [9, 'tot.2']]);
    }
    assert.equal((await byName('tot.2')).display_name, 'Tốt, Hai');
  });

  await t.test('BOM, CRLF, tieng Viet co dau', async () => {
    await importCsv(`\uFEFF${HEADER}\r\nbom1,Nguyễn Thị Ánh Tuyết,B1,\r\n`);
    const u = await byName('bom1');
    assert.deepEqual([u.display_name, u.email], ['Nguyễn Thị Ánh Tuyết', null]);
  });

  await t.test('file sai: tieu de, ngoac kep, qua 1000 dong', async () => {
    const bad = (body) => admin.request(MSG.ACCOUNT_IMPORT_STUDENTS, body);
    for (const body of [null, {}, { csv: csvOf('a,b,c,d') }, { csv: 5, dryRun: true }, { csv: '', dryRun: true }, { csv: 'x,y\n1,2', dryRun: true },
      { csv: csvOf('abc,"A,1,'), dryRun: true }]) expectError(await bad(body), 'BAD_REQUEST');
    expectError(await bad({ csv: students(1001, 'qq'), dryRun: false }), 'IMPORT_TOO_LARGE');
    assert.equal((await importCsv(students(1000, 'qq'), true)).created.length, 1000);
  });

  await t.test('hai lan nhap cung file song song: khong tao trung, khong bao loi may chu', async () => {
    const admin2 = await (async () => { await addUser('admin2', { role: 'ADMIN' }); return signIn('admin2'); })();
    const csv = students(20, 'dua');
    const rs = await Promise.all([admin, admin2].map((c) => ok(MSG.ACCOUNT_IMPORT_STUDENTS, { csv, dryRun: false }, c)));
    assert.equal(rs[0].created.length + rs[1].created.length, 20);
    assert.equal(rs[0].skipped.length + rs[1].skipped.length, 20);
    await db.query(`UPDATE users SET role = 'STUDENT' WHERE login_name = 'admin2'`);
  });

  let teacher;
  await t.test('tao giang vien; trung ten, email -> DUPLICATE; du lieu sai -> BAD_REQUEST', async () => {
    const r = await ok(MSG.ACCOUNT_CREATE_TEACHER, { loginName: 'GV.An', displayName: 'Cô An', email: 'an@x.vn' });
    teacher = { id: r.user.id, password: r.tempPassword };
    assert.deepEqual([r.user.loginName, r.user.role, r.user.mustChangePassword], ['gv.an', 'TEACHER', true]);
    const l = await (await connect()).login('gv.an', r.tempPassword);
    expectLogin(l);
    assert.equal(l.body.mustChangePassword, true);
    assert.deepEqual(await audits('account.create', teacher.id), byAdmin({ loginName: 'gv.an', role: 'TEACHER' }));
    for (const [body, field] of [[{ loginName: 'gv.AN' }, 'loginName'], [{ loginName: 'gvb', email: 'AN@x.vn' }, 'email']]) {
      const e = await admin.request(MSG.ACCOUNT_CREATE_TEACHER, { displayName: 'B', ...body });
      expectError(e, 'DUPLICATE');
      assert.equal(e.body.field, field);
    }
    for (const body of [null, {}, { loginName: 'ab', displayName: 'x' }, { loginName: ['abc'], displayName: 'x' }, { loginName: 'abc', displayName: 'a\0' }]) {
      expectError(await admin.request(MSG.ACCOUNT_CREATE_TEACHER, body), 'BAD_REQUEST');
    }
  });

  await t.test('doi vai tro, khoa: may dang dang nhap nhan NOTICE <= 2 s; mo khoa thi vao lai duoc', async () => {
    const id = await addUser('dangdung');
    for (const [op, role, reason] of [['setRole', 'TEACHER', 'ROLE_CHANGED'], ['lock', undefined, 'ACCOUNT_LOCKED']]) {
      const c = await signIn('dangdung');
      const t0 = performance.now();
      await change(id, op, role);
      const n = await waitPush(c);
      assert.deepEqual(n.body, { kind: 'SESSION_REVOKED', reason });
      assert.ok(n.at - t0 <= 2000);
      expectError(await c.request(NO_SUCH_CMD), 'UNAUTHENTICATED');
    }
    expectError(await (await connect()).login('dangdung'), 'ACCOUNT_LOCKED');
    await db.query(`UPDATE users SET locked_until = now() + interval '1 hour', failed_login_count = 3 WHERE id = $1`, [id]);
    const { user } = await change(id, 'unlock');
    assert.deepEqual([user.status, user.lockedUntil], ['ACTIVE', null]);
    const c = await signIn('dangdung');
    await change(id, 'setRole', 'TEACHER');      // vai trò không đổi: không đẩy ra, không ghi log
    expectError(await c.request(NO_SUCH_CMD), 'UNKNOWN_TYPE');

    assert.deepEqual(await audits('account.set_role', id), byAdmin({ from: 'STUDENT', to: 'TEACHER' }));
    assert.deepEqual(await audits('account.lock', id), byAdmin());
    assert.deepEqual(await audits('account.unlock', id), byAdmin());
    assert.deepEqual(await audits('session.revoked', id), [...byAdmin({ reason: 'ROLE_CHANGED' }), ...byAdmin({ reason: 'ACCOUNT_LOCKED' })]);
  });

  await t.test('giang vien PENDING: chua dang nhap duoc, loc ra duoc, unlock la duyet', async () => {
    const id = await addUser('choduyet', { role: 'TEACHER', status: 'PENDING' });
    expectError(await (await connect()).login('choduyet'), 'ACCOUNT_LOCKED');
    assert.deepEqual((await ok(MSG.ACCOUNT_LIST, { status: 'PENDING' })).items.map((u) => u.id), [id]);
    await change(id, 'unlock');
    await signIn('choduyet');
  });

  await t.test('dat lai mat khau: day ra, bo khoa tam, mat khau cu het dung; dang thi van doi duoc', async () => {
    const id = await addUser('quenpw', { locked_until: new Date(Date.now() - 1000) });
    await startExam(id);
    const c = await signIn('quenpw');
    await db.query(`UPDATE users SET locked_until = now() + interval '1 hour' WHERE id = $1`, [id]);
    const { tempPassword } = await ok(MSG.ACCOUNT_RESET_PW, { userId: id });
    assert.deepEqual((await waitPush(c)).body, { kind: 'SESSION_REVOKED', reason: 'PASSWORD_RESET' });
    expectError(await c.login('quenpw'), 'INVALID_CREDENTIALS');
    expectLogin(await c.login('quenpw', tempPassword));
    expectError(await c.request(NO_SUCH_CMD), 'PASSWORD_CHANGE_REQUIRED');
    secrets.push('matkhaumoi7');
    assert.equal((await c.request(MSG.AUTH_CHANGE_PW, { currentPassword: tempPassword, newPassword: 'matkhaumoi7' })).type, MSG.AUTH_CHANGE_PW_OK);
    assert.deepEqual(await audits('account.reset_password', id), byAdmin());
  });

  await t.test('xoa: chua co du lieu thi duoc, ke ca dang dang nhap; da vao phong -> HAS_HISTORY va khong bi day ra', async () => {
    const id = await addUser('xoaduoc');
    const c = await signIn('xoaduoc');
    await change(id, 'delete');
    assert.deepEqual((await waitPush(c)).body, { kind: 'SESSION_REVOKED', reason: 'ACCOUNT_DELETED' });
    assert.equal(await byName('xoaduoc'), undefined);
    expectError(await c.login('xoaduoc'), 'INVALID_CREDENTIALS');
    assert.deepEqual(await audits('account.delete', id), byAdmin({ loginName: 'xoaduoc', role: 'STUDENT' }));

    const used = await addUser('coroi');
    await startExam(used);
    const d = await signIn('coroi');
    await changeError({ userId: used, op: 'delete' }, 'HAS_HISTORY');
    expectError(await d.request(NO_SUCH_CMD), 'UNKNOWN_TYPE');
    assert.equal(d.pushed.length, 0);
    assert.deepEqual(await audits('account.delete', used), []);
  });

  await t.test('admin cuoi cung, tu thao tac, payload sai', async () => {
    for (const [op, role] of [['setRole', 'TEACHER'], ['lock'], ['delete']]) await changeError({ userId: adminId, op, role }, 'LAST_ADMIN');
    const other = await addUser('phu', { role: 'ADMIN' });
    for (const [op, role] of [['setRole', 'STUDENT'], ['lock'], ['delete']]) await changeError({ userId: adminId, op, role }, 'SELF_ACTION');
    await change(other, 'lock');
    await changeError({ userId: adminId, op: 'lock' }, 'LAST_ADMIN');   // admin bị khóa không được tính
    const missing = '00000000-0000-4000-8000-000000000000';
    await changeError({ userId: missing, op: 'lock' }, 'NOT_FOUND');
    expectError(await admin.request(MSG.ACCOUNT_RESET_PW, { userId: missing }), 'NOT_FOUND');
    for (const body of [null, { userId: 'x', op: 'lock' }, { userId: other }, { userId: other, op: 'toString' }, { userId: other, op: 'setRole', role: 'ROOT' }]) {
      await changeError(body, 'BAD_REQUEST');
    }
  });

  await t.test('hai admin ha quyen nhau cung luc: dung mot thanh cong', async () => {
    const ids = [await addUser('ad1', { role: 'ADMIN' }), await addUser('ad2', { role: 'ADMIN' })];
    await db.query(`UPDATE users SET status = 'LOCKED' WHERE role = 'ADMIN' AND id <> ALL($1)`, [ids]);
    for (let k = 0; k < 10; k++) {
      await db.query(`UPDATE users SET role = 'ADMIN' WHERE id = ANY($1)`, [ids]);
      const cs = [await signIn('ad1'), await signIn('ad2')];
      const rs = await Promise.all(cs.map((c, i) => c.request(MSG.ACCOUNT_UPDATE, { userId: ids[1 - i], op: 'setRole', role: 'TEACHER' })));
      assert.equal(rs.filter((r) => r.type === MSG.ACCOUNT_UPDATE_OK).length, 1, JSON.stringify(rs));
      assert.ok(['LAST_ADMIN', 'UNAUTHENTICATED'].includes(rs.find((r) => r.type === MSG.ERROR).body.code));
      assert.equal((await one(`SELECT count(*)::int n FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE'`)).n, 1);
    }
    await db.query(`UPDATE users SET status = 'ACTIVE' WHERE id = $1`, [adminId]);
  });

  await t.test('danh sach: tim, loc, phan trang, khong tra password_hash', async () => {
    const get = (body) => ok(MSG.ACCOUNT_LIST, body);
    const p1 = await get({ q: 'SINH VIÊN', role: 'STUDENT', page: 1 });
    assert.ok(p1.total >= 250);
    assert.equal(p1.items.length, 20);
    const all = [];
    for (let page = 1; page <= Math.ceil(p1.total / 20); page++) all.push(...(await get({ q: 'SINH VIÊN', role: 'STUDENT', page })).items);
    assert.equal(new Set(all.map((x) => x.id)).size, p1.total);
    assert.deepEqual(Object.keys(p1.items[0]).sort(),
      ['createdAt', 'displayName', 'email', 'id', 'lockedUntil', 'loginName', 'mustChangePassword', 'role', 'status', 'studentNo']);
    assert.ok(!/\$2[aby]\$/.test(JSON.stringify(all)));
    assert.deepEqual((await get({ q: 'sv249@X' })).items.map((x) => x.loginName), ['sv249']);
    assert.deepEqual((await get({ q: 'DUA19' })).items.map((x) => x.studentNo), ['DUA19']);
    assert.equal((await get({ q: '%' })).total, 0);      // % là ký tự thường, không phải "mọi thứ"
    assert.deepEqual((await get({ role: 'ADMIN', status: 'LOCKED' })).items.map((x) => x.loginName), ['phu']);
    await db.query(`UPDATE users SET locked_until = now() + interval '5 minutes' WHERE login_name = 'sv1'`);
    await db.query(`UPDATE users SET locked_until = now() - interval '5 minutes' WHERE login_name = 'sv2'`);
    assert.ok((await get({ q: 'sv1@' })).items[0].lockedUntil);
    assert.equal((await get({ q: 'sv2@' })).items[0].lockedUntil, null);
    for (const body of [{ page: 0 }, { page: '1' }, { q: 5 }, { q: 'a\0' }, { role: 'x' }, { status: 'x' }]) {
      expectError(await admin.request(MSG.ACCOUNT_LIST, body), 'BAD_REQUEST');
    }
  });

  await t.test('giang vien, thi sinh gui lenh ACCOUNT_* -> FORBIDDEN', async () => {
    for (const role of ['TEACHER', 'STUDENT']) {
      const id = await addUser(`cam-${role}`, { role });
      const c = await signIn(`cam-${role}`);
      for (const type of [MSG.ACCOUNT_LIST, MSG.ACCOUNT_CREATE_TEACHER, MSG.ACCOUNT_IMPORT_STUDENTS, MSG.ACCOUNT_UPDATE, MSG.ACCOUNT_RESET_PW]) {
        expectError(await c.request(type, { userId: id, op: 'setRole', role: 'ADMIN', csv: HEADER, dryRun: false }), 'FORBIDDEN');
      }
    }
  });

  await t.test('log va audit khong chua mat khau tam', async () => {
    assert.ok(secrets.length > 250);
    const text = readLogs() + (await one(`SELECT string_agg(a::text, E'\\n') s FROM audit_logs a`)).s;
    for (const s of secrets) assert.ok(!text.includes(s), 'lo mat khau hoac token');
    assert.ok(!text.includes(PW));
  });
});

// Mất câu trả lời là mất luôn mật khẩu ban đầu, nên gateway phải chờ quá 5 giây với riêng lệnh này
test('may cham: nhap lau hon 5 giay van nhan duoc mat khau', { skip }, async (t) => {
  const { importCsv } = await withAdmin(t, { UV_THREADPOOL_SIZE: '1' });
  const t0 = performance.now();
  const r = await importCsv(students(160, 'cham'));
  const ms = performance.now() - t0;
  assert.equal(r.created.length, 160);
  assert.ok(ms > 6200, `chi mat ${ms.toFixed(0)} ms, chua vuot han 5 giay: tang so dong`);
});

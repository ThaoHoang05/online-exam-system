'use strict';
// Kiểm tra vai trò theo bảng, không cần CSDL. Kỳ vọng chép riêng từ FR-01: sửa permissions.js mà quên sửa ở đây thì fail.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { MSG } = require('../frame');
const { PERMISSIONS } = require('../auth/permissions');
const { register, dispatch } = require('../auth/registry');

const NO = false;
const EXPECTED = {   //           ADMIN     TEACHER      STUDENT
  'account.manage':           [true,     NO,          NO],
  'catalog.manage':           ['unused', NO,          NO],
  'question.create':          [NO,       true,        NO],
  'question.edit':            [NO,       'own',       NO],
  'question.hide':            ['all',    'own',       NO],
  'question.delete':          ['unused', 'ownUnused', NO],
  'question.viewWithAnswers': [true,     true,        NO],
  'room.manage':              [NO,       'own',       NO],
  'room.forceClose':          ['all',    'own',       NO],
  'room.list':                ['all',    'all',       'joinable'],
  'exam.take':                [NO,       NO,          'own'],
  'practice.take':            [NO,       'own',       'own'],
  'result.view':              ['all',    'ownRoom',   'own'],
  'stats.view':               ['all',    'ownRoom',   'own'],
  'log.view':                 [true,     NO,          NO],
  'config.manage':            [true,     NO,          NO],
};

/** Gọi dispatch với phiên giả; trả { type, body, ctx, audits } (ctx undefined nếu handler không chạy) */
function harness() {
  const audits = [];
  let ctx;
  const auth = { check: async () => null, handles: () => false };
  const pool = { query: async (sql, args) => { audits.push(args); } };   // chỉ audit() dùng tới
  return {
    audits,
    handler: async (c) => { ctx = c; },
    async call(conn, type, body = {}) {
      ctx = undefined;
      let r;
      await dispatch({ auth, pool }, conn, type, body, (t, b) => { r = { type: t, body: b }; });
      return { ...r, ctx };
    },
  };
}

test('ma tran FR-01: 16 quyen x 3 vai tro', async () => {
  assert.deepEqual(Object.keys(PERMISSIONS).sort(), Object.keys(EXPECTED).sort());
  const h = harness();
  let cases = 0;
  for (const [k, [action, row]] of Object.entries(EXPECTED).entries()) {
    const type = 0x20 + k * 2;
    register(type, { action, handler: h.handler });
    for (const [i, role] of ['ADMIN', 'TEACHER', 'STUDENT'].entries()) {
      // Payload mạo danh không được ảnh hưởng tới danh tính trong ctx
      const r = await h.call({ auth: { userId: 'me', role } }, type, { userId: 'other', role: 'ADMIN' });
      const label = `${action} / ${role}`;
      if (row[i] === NO) {
        assert.deepEqual([r.type, r.body, r.ctx], [MSG.ERROR, { code: 'FORBIDDEN' }, undefined], label);
      } else {
        assert.equal(r.type, type + 1, label);
        assert.equal(r.ctx.scope, row[i], label);
        assert.deepEqual(r.ctx.user, { id: 'me', role }, label);
      }
      cases++;
    }
  }
  assert.equal(cases, 48);
  assert.equal(h.audits.length, Object.values(EXPECTED).flat().filter((x) => x === NO).length);
});

test('tu choi lien tuc: toi da 1 dong audit moi 10 giay cho moi ket noi', async (t) => {
  t.mock.timers.enable({ apis: ['Date'] });
  const h = harness();
  register(0x60, { action: 'log.view', handler: h.handler });
  const conn = { auth: { userId: 'sv', role: 'STUDENT' } };
  for (let k = 0; k < 5; k++) assert.equal((await h.call(conn, 0x60, { answer: 'bi-mat' })).body.code, 'FORBIDDEN');
  await h.call({ auth: conn.auth }, 0x60);   // kết nối khác có bộ đếm riêng
  assert.equal(h.audits.length, 2);
  t.mock.timers.tick(10000);
  await h.call(conn, 0x60);
  assert.deepEqual(h.audits.at(-1), ['sv', 'access.denied', null, null, 'DENIED', null, '{"permission":"log.view","skippedBefore":4}']);
  assert.ok(!JSON.stringify(h.audits).includes('bi-mat'));
});

test('dang ky sai thi nem loi ngay', () => {
  const ok = { action: 'room.list', handler: async () => {} };
  register(0x62, ok);
  assert.throws(() => register(0x62, ok), /already registered/);
  assert.throws(() => register(0x64), /not in permissions/);
  assert.throws(() => register(0x64, { handler: ok.handler }), /not in permissions/);
  assert.throws(() => register(0x64, { ...ok, action: 'toString' }), /not in permissions/);
  assert.throws(() => register(0x64, { action: 'room.list' }), /handler/);
  assert.throws(() => register(0x65, ok), /even/);
  for (const type of [undefined, 0x04, MSG.AUTH_LOGIN, MSG.AUTH_RESUME, 0x50, 0x5e, 0x7e, 0x80]) {
    assert.throws(() => register(type, ok), /outside/, String(type));
  }
});

test('lenh thieu khai bao quyen -> backend khong khoi dong', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-reg-'));
  try {
    const bad = path.join(dir, 'bad.js');
    const registry = JSON.stringify(require.resolve('../auth/registry'));
    fs.writeFileSync(bad, `require(${registry}).register(0x40, { handler: async () => {} });`);
    const sock = path.join(dir, 'b.sock');
    const r = spawnSync(process.execPath, ['-r', bad, path.join(__dirname, '..', 'backend.js'), '--socket', sock],
      { env: { ...process.env, EXAM_TEST: '1' }, encoding: 'utf8', timeout: 10000 });
    assert.equal(r.status, 1);
    assert.match(r.stderr, /command 0x40: action "undefined" is not in permissions\.js/);
    assert.ok(!fs.existsSync(sock));
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

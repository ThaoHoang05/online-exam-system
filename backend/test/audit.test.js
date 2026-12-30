'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const { audit } = require('../audit');
const log = require('../log');

const capture = async (t, query, ...args) => {
  const err = t.mock.method(log, 'error', () => {});
  await audit({ db: { query }, user: null, ip: null }, ...args);
  err.mock.restore();
  return err.mock.calls.map((c) => c.arguments[1]);
};

test('audit: che bi mat o moi cap; ghi loi thi khong nem va khong in details', async (t) => {
  let saved;
  const ok = async (sql, args) => { saved = JSON.parse(args.at(-1)); };
  const details = { password: 'x', token: 'y', newPassword: 'x', a: [{ answerKey: { b: 'y' }, token_hash: 'x', n: 1 }], from: 'A' };
  assert.deepEqual(await capture(t, ok, 'auth.login', { details }), []);
  assert.deepEqual(saved, {
    password: '[redacted]', token: '[redacted]', newPassword: '[redacted]',
    a: [{ answerKey: '[redacted]', token_hash: '[redacted]', n: 1 }], from: 'A',
  });
  const fail = async () => { throw Object.assign(new Error('bimat'), { code: '42501' }); };
  assert.deepEqual(await capture(t, fail, 'auth.login', { details: { ghiChu: 'bimat' } }), ['audit log failed: auth.login 42501']);
  assert.deepEqual(await capture(t, ok, 'auth.logn'), ['audit: unknown action auth.logn']);
});

test('log:prune tu choi duoi 90 ngay', () => {
  for (const args of [[], ['--days'], ['--days', '30'], ['--days', '89'], ['--days', '-180'], ['--days', '1e3']]) {
    const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'scripts', 'log-prune.js'), ...args],
      { env: { ...process.env, DATABASE_URL: 'postgres://x@127.0.0.1:1/x' }, encoding: 'utf8' });
    assert.equal(r.status, 1, args.join(' '));
    assert.match(r.stderr, /at least 90/, args.join(' '));
  }
});

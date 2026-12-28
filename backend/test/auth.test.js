'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { isStrongPassword, afterFailure, gateError } = require('../auth');
const { MSG } = require('../frame');

test('mat khau: >= 8 ky tu, co chu va so, <= 72 byte', () => {
  for (const ok of ['abcd1234', 'mậtkhẩu1', 'a1'.repeat(36)]) assert.equal(isStrongPassword(ok), true, ok);
  for (const bad of ['', 'abc1234', 'abcdefgh', '12345678', 'a1'.repeat(37)]) assert.equal(isStrongPassword(bad), false, bad);
});

test('sai mat khau: dem trong cua so 15 phut, lan thu 5 thi khoa 15 phut', () => {
  const t0 = new Date('2027-01-04T00:00:00Z');
  const at = (min) => new Date(t0.getTime() + min * 60000);
  let s = { count: 0, firstFailedAt: null };
  for (let k = 1; k <= 4; k++) {
    s = afterFailure(s, at(k - 1), 5);
    assert.deepEqual(s, { count: k, firstFailedAt: t0, lockedUntil: null });
  }
  assert.deepEqual(afterFailure(s, at(14.9), 5), { count: 0, firstFailedAt: null, lockedUntil: at(29.9) });
  assert.deepEqual(afterFailure(s, at(4), 6), { count: 5, firstFailedAt: t0, lockedUntil: null });   // ngưỡng lấy từ cấu hình
  assert.deepEqual(afterFailure(s, at(15), 5), { count: 1, firstFailedAt: at(15), lockedUntil: null });
});

test('chan theo trang thai dang nhap', () => {
  const gate = (auth, type, expired = false) => gateError({ auth, expired }, type);
  for (const type of [MSG.AUTH_LOGIN, MSG.AUTH_RESUME]) assert.equal(gate(null, type), null);
  assert.equal(gate(null, MSG.AUTH_LOGOUT), 'UNAUTHENTICATED');
  assert.equal(gate(null, 0x30), 'UNAUTHENTICATED');
  assert.equal(gate(null, 0x30, true), 'SESSION_EXPIRED');
  assert.equal(gate(null, MSG.AUTH_LOGIN, true), null);
  assert.equal(gate({ mustChange: true }, 0x30), 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(gate({ mustChange: true }, MSG.AUTH_LOGIN), 'PASSWORD_CHANGE_REQUIRED');
  assert.equal(gate({ mustChange: true }, MSG.AUTH_CHANGE_PW), null);
  assert.equal(gate({ mustChange: true }, MSG.AUTH_LOGOUT), null);
  assert.equal(gate({ mustChange: false }, 0x30), null);
});

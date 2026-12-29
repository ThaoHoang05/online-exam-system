'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { formatLine } = require('../log');

const now = new Date(2026, 11, 29, 22, 57, 49);

test('ghi ra file: co ngay, khong co ma mau', () => {
  assert.equal(formatLine('ok', 'CLIENT', '#1 online', { tty: false, color: false, now }), '2026-12-29 22:57:49  ✓ CLIENT   #1 online');
});

test('terminal: chi gio, co mau', () => {
  const line = formatLine('error', 'DB', 'mat ket noi', { tty: true, color: true, now });
  assert.match(line, /22:57:49/);
  assert.doesNotMatch(line, /2026/);
  assert.match(line, /\x1b\[31m/);
});

test('du lieu trong thong bao khong gia duoc dong log hay ma mau', () => {
  const line = formatLine('error', 'DB', 'loi\n2026-12-29 22:57:49  ✓ gia\x1b[31m', { tty: false, color: false, now });
  assert.doesNotMatch(line, /[\n\x1b]/);
});

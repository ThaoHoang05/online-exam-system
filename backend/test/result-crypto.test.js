'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { sealResult, openResult } = require('../result-crypto');

const KEY = 'ab'.repeat(32);
const row = ([result_enc, result_iv, result_tag]) => ({ result_enc, result_iv, result_tag });
const unreadable = (fn) => assert.throws(fn, { code: 'RESULT_UNREADABLE' });

test('ma hoa ket qua: mo dung, moi lan mot ban ma khac, do dai khong lo ket qua', () => {
  process.env.RESULT_KEY = KEY;
  const good = { correctCount: 40, score: 10, passed: true };
  const a = sealResult('bai-1', good), b = sealResult('bai-1', good);
  assert.deepEqual(openResult('bai-1', row(a)), good);
  assert.notDeepEqual(a[0], b[0]);
  assert.equal(a[0].length, sealResult('bai-1', { correctCount: 0, score: 0.25, passed: false })[0].length);
});

test('ma hoa ket qua: sai khoa, sua du lieu, chep sang bai khac deu bi tu choi', () => {
  process.env.RESULT_KEY = KEY;
  const sealed = sealResult('bai-1', { correctCount: 1, score: 5, passed: true });
  unreadable(() => openResult('bai-2', row(sealed)));
  for (let k = 0; k < 3; k++) {
    const bad = sealed.slice(0, 3).map((x) => Buffer.from(x));
    bad[k][0] ^= 1;
    unreadable(() => openResult('bai-1', row(bad)));
  }
  unreadable(() => openResult('bai-1', { ...row(sealed), result_tag: sealed[2].subarray(0, 4) }));
  process.env.RESULT_KEY = 'cd'.repeat(32);
  unreadable(() => openResult('bai-1', row(sealed)));
  process.env.RESULT_KEY = 'ngan';
  assert.throws(() => sealResult('bai-1', {}), /RESULT_KEY/);
});

test('bai chua cham va bai cu chua ma hoa', () => {
  assert.deepEqual(openResult(null, { correct_count: null, score: null, passed: null }), { correctCount: null, score: null, passed: null });
  assert.deepEqual(openResult('x', { correct_count: 3, score: '7.50', passed: true }), { correctCount: 3, score: 7.5, passed: true });
});

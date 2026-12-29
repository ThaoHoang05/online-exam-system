'use strict';
// Unit test FrameDecoder, cùng các trường hợp với test/test_frame.c. Chạy: node --test backend/test
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG, encodeFrame, FrameDecoder } = require('../frame');

test('tach goi: dua tung byte, chi ra frame khi du', () => {
  const data = encodeFrame(MSG.ECHO, 42, '{"a":1}');
  const d = new FrameDecoder();
  for (let k = 0; k < data.length - 1; k++) {
    assert.deepEqual(d.push(data.subarray(k, k + 1)), []);
  }
  const out = d.push(data.subarray(data.length - 1));
  assert.equal(out.length, 1);
  assert.equal(out[0].type, MSG.ECHO);
  assert.equal(out[0].corrId, 42);
  assert.equal(out[0].payload.toString(), '{"a":1}');
});

test('dinh goi: hai frame trong mot chunk', () => {
  const d = new FrameDecoder();
  const out = d.push(Buffer.concat([encodeFrame(MSG.ECHO, 1, '{}'), encodeFrame(MSG.PING, 7, '{}')]));
  assert.deepEqual(out.map((f) => [f.type, f.corrId]), [[MSG.ECHO, 1], [MSG.PING, 7]]);
});

test('vua dinh vua tach: frame 1 tron + nua frame 2', () => {
  const a = encodeFrame(MSG.ECHO, 1, '{"x":1}');
  const b = encodeFrame(MSG.ECHO, 2, '{"y":2}');
  const both = Buffer.concat([a, b]);
  const d = new FrameDecoder();
  assert.equal(d.push(both.subarray(0, a.length + 3)).length, 1);
  const rest = d.push(both.subarray(a.length + 3));
  assert.equal(rest.length, 1);
  assert.equal(rest[0].corrId, 2);
});

test('do dai gia 0x7FFFFFFF va 3 -> nem loi ngay khi co 4 byte', () => {
  assert.throws(() => new FrameDecoder().push(Buffer.from([0x7f, 0xff, 0xff, 0xff])));
  assert.throws(() => new FrameDecoder().push(Buffer.from([0, 0, 0, 3])));
});

test('payload rong hop le, frame 41 byte', () => {
  const data = encodeFrame(MSG.PING, 0, '');
  assert.equal(data.length, 41);
  const out = new FrameDecoder().push(data);
  assert.equal(out[0].payload.length, 0);
});

test('big-endian: corrId 0xA1B2C3D4 giong ban C', () => {
  const data = encodeFrame(MSG.ECHO, 0xa1b2c3d4, 'x');
  assert.deepEqual([...data.subarray(0, 9)], [0, 0, 0, 38, 0x05, 0xa1, 0xb2, 0xc3, 0xd4]);
  assert.equal(new FrameDecoder().push(data)[0].corrId, 0xa1b2c3d4);
});

test('SHA-256: gia tri mau giong ban C; sua 1 bit bat ky -> nem loi', () => {
  const data = encodeFrame(MSG.ECHO, 42, '{"a":1}');
  assert.equal(data.subarray(9, 17).toString('hex'), 'ab5a0e1ba80292da');
  for (let k = 4; k < data.length; k++) {
    const bad = Buffer.from(data);
    bad[k] ^= 1;
    assert.throws(() => new FrameDecoder().push(bad), /SHA-256/);
  }
});

test('gioi han payload theo tham so (client 1 MB)', () => {
  const header = Buffer.alloc(4);
  header.writeUInt32BE(37 + 1024 * 1024 + 1, 0);
  assert.throws(() => new FrameDecoder(1024 * 1024).push(header));
  header.writeUInt32BE(37 + 1024 * 1024, 0);
  assert.deepEqual(new FrameDecoder(1024 * 1024).push(header), []);
});

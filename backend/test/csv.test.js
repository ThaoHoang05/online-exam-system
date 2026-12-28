'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { parseCsv } = require('../csv');

const cells = (text) => parseCsv(text).map((r) => r.cells);

test('csv: BOM, CRLF, ngoac kep, dau cham phay, so dong', () => {
  assert.deepEqual(cells('\uFEFFa,b\r\n1, 2 \r\n'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(cells('a;b\n"x;y";"n ""q"""'), [['a', 'b'], ['x;y', 'n "q"']]);
  assert.deepEqual(cells('a,b\r1,2'), [['a', 'b'], ['1', '2']]);
  assert.deepEqual(parseCsv('a,b\n\n,\n"1\n1",2\n3,4').map((r) => r.line), [1, 4, 6]);   // bỏ dòng trống nhưng vẫn đếm
  assert.deepEqual(cells('a,b\n"",x'), [['a', 'b'], ['', 'x']]);
  assert.equal(parseCsv('a,b\n"1,2\n3,4'), null);
  assert.deepEqual(parseCsv(''), []);
});

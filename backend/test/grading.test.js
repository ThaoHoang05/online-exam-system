'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { gradePaper } = require('../grading');

test('FR-34: dung va du moi co diem; thieu, thua, bo trong deu sai; diem theo trong so', () => {
  const paper = [{ id: 'a', points: 1 }, { id: 'b', points: 2 }, { id: 'c', points: 1 }, { id: 'd', points: 1 }, { id: 'e', points: 1 }];
  const keys = { a: { optionIds: ['1'] }, b: { optionIds: ['1', '2'] }, c: { optionIds: ['1', '2'] }, d: { optionIds: ['1'] }, e: { optionIds: ['1'] } };
  const chosen = new Map([['a', ['1']], ['b', ['2', '1']], ['c', ['1']], ['d', ['1', '2']], ['e', []]]);
  assert.deepEqual(gradePaper(paper, keys, chosen), { answeredCount: 4, correctCount: 2, totalCount: 5, score: 5 });
  assert.equal(gradePaper(paper, keys, new Map()).score, 0);
});

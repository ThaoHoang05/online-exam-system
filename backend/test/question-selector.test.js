'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { normalizeMatrix, checkMatrix, selectQuestionsForPaper } = require('../question-selector');

const T1 = '11111111-1111-4111-8111-111111111111';
const T2 = '22222222-2222-4222-8222-222222222222';

test('normalizeMatrix: kiem tra hop le va loai bo dong 0 cau', () => {
  assert.throws(() => normalizeMatrix([]), /BAD_REQUEST/);
  assert.throws(() => normalizeMatrix([{ topicId: 'bad', easy: 1 }]), /BAD_REQUEST/);
  assert.throws(() => normalizeMatrix([{ topicId: T1, easy: 0, medium: 0, hard: 0 }]), /BAD_REQUEST/);
  assert.throws(() => normalizeMatrix([{ topicId: T1, easy: 1 }, { topicId: T1, medium: 1 }]), /BAD_REQUEST/);

  const res = normalizeMatrix([
    { topicId: T1, easy: 2, medium: 1, hard: 0 },
    { topicId: T2, easy: 0, medium: 0, hard: 0 },
  ]);
  assert.equal(res.totalRequested, 3);
  assert.deepEqual(res.matrix, [{ topicId: T1, easy: 2, medium: 1, hard: 0 }]);
});

test('checkMatrix: bao dung o thieu bao nhieu cau (FR-13)', async () => {
  const db = {
    async query(sql) {
      if (sql.includes('FROM topics')) {
        return { rows: [{ id: T1, name: 'Mạng máy tính', kind: 'TOPIC' }] };
      }
      return {
        rows: [
          { topic_id: T1, difficulty: 'EASY', available: 5 },
          { topic_id: T1, difficulty: 'HARD', available: 7 },
        ],
      };
    },
  };

  const r = await checkMatrix(db, {
    bank: 'EXAM',
    matrix: [{ topicId: T1, easy: 5, medium: 2, hard: 10 }],
  });

  assert.equal(r.ok, false);
  assert.equal(r.totalRequested, 17);
  assert.deepEqual(r.shortages, [
    { topicId: T1, topicName: 'Mạng máy tính', difficulty: 'MEDIUM', needed: 2, available: 0, missing: 2 },
    { topicId: T1, topicName: 'Mạng máy tính', difficulty: 'HARD', needed: 10, available: 7, missing: 3 },
  ]);
});

test('selectQuestionsForPaper: rut du cau, xao va khong lo answerKey/explanation (FR-27)', async () => {
  const pool = [
    {
      id: 'q1', topic_id: T1, difficulty: 'EASY', question_type: 'SINGLE_CHOICE', version: 1,
      content_blocks: [{ type: 'text', value: 'Cau 1' }],
      options: [{ id: 'o1', content: [{ type: 'text', value: 'A1' }] }, { id: 'o2', content: [{ type: 'text', value: 'B1' }] }],
      answer_key: { optionIds: ['o1'] },
    },
    {
      id: 'q2', topic_id: T1, difficulty: 'EASY', question_type: 'MULTIPLE_CHOICE', version: 2,
      content_blocks: [{ type: 'text', value: 'Cau 2' }],
      options: [{ id: 'o1', content: [{ type: 'text', value: 'A2' }] }, { id: 'o2', content: [{ type: 'text', value: 'B2' }] }],
      answer_key: { optionIds: ['o1', 'o2'] },
    },
  ];

  let markedIds = null;
  const tx = {
    async query(sql, params) {
      if (sql.includes('FROM topics')) return { rows: [{ id: T1, name: 'TCP', kind: 'TOPIC' }] };
      if (sql.includes('GROUP BY topic_id')) return { rows: [{ topic_id: T1, difficulty: 'EASY', available: 2 }] };
      if (sql.includes('FROM questions')) return { rows: pool };
      if (sql.includes('UPDATE questions')) {
        markedIds = params[0];
        return { rowCount: params[0].length };
      }
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  const out = await selectQuestionsForPaper(tx, {
    bank: 'EXAM',
    matrix: [{ topicId: T1, easy: 2, medium: 0, hard: 0 }],
    markUsedInExam: true,
    rng: () => 0.25,
  });

  assert.equal(out.paperQuestions.length, 2);
  assert.deepEqual(markedIds.sort(), ['q1', 'q2']);
  assert.deepEqual(out.gradingKeys, {
    q1: { optionIds: ['o1'] },
    q2: { optionIds: ['o1', 'o2'] },
  });
  for (const q of out.paperQuestions) {
    assert.equal(q.answerKey, undefined);
    assert.equal(q.answer_key, undefined);
    assert.equal(q.explanation, undefined);
    assert.deepEqual(q.options.map((o) => o.label), ['A', 'B']);
  }
  assert.match(out.paperFingerprint, /^[0-9a-f]{64}$/);
});

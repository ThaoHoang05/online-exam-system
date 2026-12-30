'use strict';
// Kiểm thử CV-33 (FR-14 → FR-16) qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { setup, skip, expectError } = require('./harness');

test('luyen tap: tao luot, lam, cham, lich su', { skip }, async (t) => {
  const { db, one, addUser, connect, expectLogin, startExam } = await setup(t);
  const signIn = async (login) => { const c = await connect(); expectLogin(await c.login(login)); return c; };
  const ok = async (c, type, body) => { const r = await c.request(type, body); assert.equal(r.type, type + 1, JSON.stringify(r.body)); return r.body; };
  const teacherId = await addUser('gv', { role: 'TEACHER' });
  const anId = await addUser('an');
  await addUser('binh');
  await addUser('ad', { role: 'ADMIN' });
  const [an, binh, admin, gv] = await Promise.all(['an', 'binh', 'ad', 'gv'].map(signIn));

  const topic = async (kind, name, parent = null) =>
    (await one('INSERT INTO topics (kind, name, parent_id) VALUES ($1, $2, $3) RETURNING id', [kind, name, parent])).id;
  const mang = await topic('SUBJECT', 'Mạng');
  const ch = await topic('CHAPTER', 'Tầng 4', mang);
  const [tcp, udp] = [await topic('TOPIC', 'TCP', ch), await topic('TOPIC', 'UDP', ch)];
  const csdl = await topic('SUBJECT', 'CSDL');
  const sql = await topic('TOPIC', 'SQL', await topic('CHAPTER', 'Chương 1', csdl));
  const addQuestion = (topicId, { difficulty = 'EASY', bank = 'PRACTICE', visibility = 'VISIBLE', type = 'SINGLE_CHOICE', key = ['o1'] } = {}) => db.query(
    `INSERT INTO questions (topic_id, author_id, bank, difficulty, visibility, question_type, options, answer_key, explanation)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'vi-sao-dung')`,
    [topicId, teacherId, bank, difficulty, visibility, type,
      JSON.stringify(['o1', 'o2', 'o3'].map((id) => ({ id, content: [{ type: 'text', value: id }] }))), JSON.stringify({ optionIds: key })]);
  for (let k = 0; k < 6; k++) await addQuestion(tcp);
  for (let k = 0; k < 4; k++) await addQuestion(udp, { difficulty: 'HARD', type: 'MULTIPLE_CHOICE', key: ['o1', 'o2'] });
  await addQuestion(tcp, { bank: 'EXAM' });
  await addQuestion(tcp, { visibility: 'HIDDEN' });

  const save = (c, a, q, optionIds, seq, extra) =>
    c.request(MSG.PRACTICE_SAVE_ANSWER, { attemptId: a.attemptId, questionId: q.id, answerValue: { optionIds }, seq, ...extra });

  await t.test('danh muc chi dem cau luyen tap dang hien; admin khong duoc luyen tap', async () => {
    const r = await ok(an, MSG.PRACTICE_OVERVIEW);
    const [topicTcp] = r.subjects.find((s) => s.id === mang).chapters[0].topics;
    assert.deepEqual([topicTcp.name, topicTcp.available], ['TCP', { EASY: 6, MEDIUM: 0, HARD: 0 }]);
    assert.deepEqual([r.enabled, r.current, r.history], [true, null, []]);
    expectError(await admin.request(MSG.PRACTICE_OVERVIEW), 'FORBIDDEN');
    await ok(gv, MSG.PRACTICE_OVERVIEW);
  });

  await t.test('dau vao sai, thieu cau: bao ro va khong tao luot', async () => {
    const good = { topicIds: [tcp], count: 5 };
    for (const bad of [null, {}, { ...good, topicIds: [] }, { ...good, topicIds: ['x'] }, { ...good, count: 4 }, { ...good, count: 51 },
      { ...good, count: '5' }, { ...good, difficulty: 'x' }, { ...good, topicIds: [tcp, sql] }]) {
      expectError(await an.request(MSG.PRACTICE_START, bad), 'BAD_REQUEST');
    }
    expectError(await an.request(MSG.PRACTICE_START, { ...good, topicIds: [ch] }), 'NOT_FOUND');   // chương, không phải chủ đề
    const r = await an.request(MSG.PRACTICE_START, { topicIds: [tcp, udp], difficulty: 'HARD', count: 5 });
    expectError(r, 'INSUFFICIENT_QUESTIONS');
    assert.deepEqual([r.body.needed, r.body.available, r.body.missing], [5, 4, 1]);
    assert.equal((await one('SELECT count(*)::int n FROM attempts')).n, 0);
  });

  let a;
  await t.test('bam tao hai lan cung luc: chi mot luot; de khong lap cau, khong lo dap an', async () => {
    const both = await Promise.all([an, an].map((c) => c.request(MSG.PRACTICE_START, { topicIds: [tcp, udp], count: 10 })));
    const second = await binh.request(MSG.PRACTICE_START, { topicIds: [tcp], count: 5 });
    assert.equal(second.type, MSG.PRACTICE_START_OK);   // lượt của người khác không cản
    const made = both.find((r) => r.type === MSG.PRACTICE_START_OK);
    const refused = both.find((r) => r.type === MSG.ERROR);
    expectError(refused, 'PRACTICE_IN_PROGRESS');
    a = made.body.attempt;
    assert.equal(refused.body.attemptId, a.attemptId);
    assert.deepEqual([a.title, a.subjectId, a.status, a.totalCount], ['Mạng', mang, 'IN_PROGRESS', 10]);
    assert.equal(new Set(a.paperQuestions.map((q) => q.id)).size, 10);
    for (const body of [made.body, await ok(an, MSG.PRACTICE_GET, { attemptId: a.attemptId })]) {
      assert.doesNotMatch(JSON.stringify(body), /vi-sao-dung|answerKey|grading|explanation/i);
    }
  });

  await t.test('luu: seq cu khong ghi de; cau mot dap an khong nhan hai; nguoi khac khong dung vao duoc', async () => {
    const single = a.paperQuestions.find((q) => q.questionType === 'SINGLE_CHOICE');
    const multi = a.paperQuestions.find((q) => q.questionType === 'MULTIPLE_CHOICE');
    assert.equal((await save(an, a, single, ['o1'], 2, { flagged: true })).body.ignored, false);
    assert.equal((await save(an, a, single, ['o2'], 1)).body.ignored, true);
    for (const [q, picked, seq, extra] of [[single, ['o1', 'o2'], 3], [single, ['o9'], 3], [multi, ['o1', 'o1'], 3], [multi, 'o1', 3],
      [multi, ['o1'], 0], [multi, ['o1'], 3, { flagged: 1 }], [{ id: 'la' }, ['o1'], 3]]) {
      expectError(await save(an, a, q, picked, seq, extra), 'BAD_REQUEST');
    }
    for (const [type, body] of [[MSG.PRACTICE_GET], [MSG.PRACTICE_SUBMIT], [MSG.PRACTICE_SAVE_ANSWER, { questionId: single.id, answerValue: { optionIds: [] }, seq: 9 }]]) {
      expectError(await binh.request(type, { attemptId: a.attemptId, ...body }), 'FORBIDDEN');
      expectError(await gv.request(type, { attemptId: a.attemptId, ...body }), 'FORBIDDEN');
    }
    // Đóng app rồi mở lại
    const again = await signIn('an');
    const { current } = await ok(again, MSG.PRACTICE_OVERVIEW);
    assert.equal(current.attemptId, a.attemptId);
    const { attempt } = await ok(again, MSG.PRACTICE_GET, { attemptId: a.attemptId });
    assert.deepEqual(attempt.savedAnswers, [{ questionId: single.id, answerValue: { optionIds: ['o1'] }, flagged: true, seq: 2 }]);
    assert.deepEqual(attempt.paperQuestions, a.paperQuestions);
    a.conn = again;
  });

  await t.test('nop: cham dung, tra dap an va giai thich; nop lai khong cham lai; het sua duoc', async () => {
    const c = a.conn;
    const multi = a.paperQuestions.filter((q) => q.questionType === 'MULTIPLE_CHOICE');
    await save(c, a, multi[0], ['o2', 'o1'], 1);
    await save(c, a, multi[1], ['o1'], 1);   // thiếu một đáp án: sai
    const { attempt: r } = await ok(c, MSG.PRACTICE_SUBMIT, { attemptId: a.attemptId });
    assert.deepEqual([r.status, r.answeredCount, r.correctCount, r.totalCount, r.score], ['SUBMITTED', 3, 2, 10, 2]);
    assert.deepEqual(r.answerKeys[multi[0].id], { optionIds: ['o1', 'o2'], explanation: 'vi-sao-dung' });
    expectError(await save(c, a, multi[1], ['o1', 'o2'], 2), 'PRACTICE_SUBMITTED');
    assert.deepEqual((await ok(c, MSG.PRACTICE_SUBMIT, { attemptId: a.attemptId })).attempt, r);

    await db.query('DELETE FROM questions WHERE id = $1', [multi[0].id]);   // xóa câu gốc: lượt cũ vẫn xem được
    assert.deepEqual((await ok(c, MSG.PRACTICE_GET, { attemptId: a.attemptId })).attempt, r);
    const { current, history } = await ok(c, MSG.PRACTICE_OVERVIEW);
    assert.equal(current, null);
    assert.deepEqual(history.map((h) => [h.attemptId, h.score, h.subjectId]), [[a.attemptId, 2, mang]]);
  });

  await t.test('bai thi khong mo duoc bang lenh luyen tap; tat luyen tap thi khong tao luot moi', async () => {
    const exam = await startExam(anId);
    for (const type of [MSG.PRACTICE_GET, MSG.PRACTICE_SUBMIT]) expectError(await a.conn.request(type, { attemptId: exam }), 'NOT_FOUND');
    assert.equal((await one('SELECT status FROM attempts WHERE id = $1', [exam])).status, 'IN_PROGRESS');
    await ok(admin, MSG.CONFIG_SET, { key: 'practice_enabled', value: false });
    expectError(await a.conn.request(MSG.PRACTICE_START, { topicIds: [tcp], count: 5 }), 'PRACTICE_DISABLED');
  });
});

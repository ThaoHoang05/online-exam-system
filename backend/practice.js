'use strict';
/*
 * Luyện tập (CV-33, FR-14 → FR-16): chọn chủ đề, làm không tính giờ, nộp thì thấy đáp án và giải thích.
 *
 * Mỗi lượt là một dòng attempts với kind = 'PRACTICE', không gắn phòng nào. Đề, đáp án đúng và giải thích được chép
 * vào lượt lúc tạo, nên sửa hay xóa câu gốc không làm đổi lượt đã làm. Mỗi người có tối đa một lượt đang dở.
 * Đáp án đúng (grading_keys) chỉ được gửi đi sau khi nộp: xem view().
 */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { register } = require('./auth/registry');
const { assertUuid, assertAttemptOwner } = require('./auth/scope');
const { DIFFICULTIES, VALID_QUESTION_SQL, selectQuestionsForPaper } = require('./question-selector');
const { gradePaper } = require('./grading');
const { getSettings } = require('./settings');

const MIN_QUESTIONS = 5;
const MAX_QUESTIONS = 50;
const MAX_TOPICS = 100;
const HISTORY_LIMIT = 200;   // shortcut: chỉ trả 200 lượt nộp gần nhất, cần phân trang khi có người làm nhiều hơn

const badRequest = (field) => new RequestError('BAD_REQUEST', { field });

/** topic_id của lượt là chủ đề (chọn một) hoặc môn (chọn nhiều), nên phải suy ra môn từ cây danh mục */
const ATTEMPT_SQL = `
  SELECT a.*, t.name AS title, CASE t.kind WHEN 'SUBJECT' THEN t.id WHEN 'CHAPTER' THEN t.parent_id ELSE c.parent_id END AS subject_id
  FROM attempts a LEFT JOIN topics t ON t.id = a.topic_id LEFT JOIN topics c ON c.id = t.parent_id
  WHERE a.kind = 'PRACTICE'`;

const describe = (a) => ({
  attemptId: a.id, status: a.status, title: a.title, subjectId: a.subject_id,
  startedAt: a.started_at, submittedAt: a.submitted_at,
  answeredCount: a.answered_count, correctCount: a.correct_count, totalCount: a.total_count,
  score: a.score === null ? null : Number(a.score),
});

/* ---------- Danh mục, lượt đang dở, lịch sử ---------- */

async function listSubjects(db) {
  const { rows } = await db.query(
    `SELECT t.id, t.kind, t.name, t.parent_id,
            count(q.id) FILTER (WHERE q.difficulty = 'EASY')::int AS "EASY",
            count(q.id) FILTER (WHERE q.difficulty = 'MEDIUM')::int AS "MEDIUM",
            count(q.id) FILTER (WHERE q.difficulty = 'HARD')::int AS "HARD"
     FROM topics t LEFT JOIN questions q ON q.topic_id = t.id AND q.bank = 'PRACTICE' AND q.visibility = 'VISIBLE' AND ${VALID_QUESTION_SQL}
     GROUP BY t.id ORDER BY t.sort_order, t.name, t.id`);
  const childrenOf = (id, kind) => rows.filter((r) => r.parent_id === id && r.kind === kind);
  return rows.filter((r) => r.kind === 'SUBJECT').map((s) => ({
    id: s.id, name: s.name,
    chapters: childrenOf(s.id, 'CHAPTER').map((c) => ({
      id: c.id, name: c.name,
      topics: childrenOf(c.id, 'TOPIC').map(({ id, name, EASY, MEDIUM, HARD }) => ({ id, name, available: { EASY, MEDIUM, HARD } })),
    })),
  }));
}

async function overview(ctx) {
  const [subjects, { rows: open }, { rows: history }] = await Promise.all([
    listSubjects(ctx.db),
    ctx.db.query(`${ATTEMPT_SQL} AND a.user_id = $1 AND a.status = 'IN_PROGRESS'`, [ctx.user.id]),
    ctx.db.query(`${ATTEMPT_SQL} AND a.user_id = $1 AND a.status = 'SUBMITTED' ORDER BY a.submitted_at DESC LIMIT ${HISTORY_LIMIT}`, [ctx.user.id]),
  ]);
  return { enabled: getSettings().practice_enabled, subjects, current: open[0] ? describe(open[0]) : null, history: history.map(describe) };
}

/* ---------- Tạo lượt ---------- */

/** Chia count câu ngẫu nhiên vào các ô chủ đề × mức độ, để mọi câu trong các chủ đề đã chọn có cơ hội như nhau */
async function drawMatrix(tx, topicIds, levels, count) {
  const { rows } = await tx.query(
    `SELECT topic_id, difficulty FROM questions
     WHERE bank = 'PRACTICE' AND visibility = 'VISIBLE' AND topic_id = ANY($1::uuid[]) AND difficulty = ANY($2) AND ${VALID_QUESTION_SQL}
     ORDER BY random() LIMIT $3`, [topicIds, levels, count]);
  if (rows.length < count) {
    throw new RequestError('INSUFFICIENT_QUESTIONS', { needed: count, available: rows.length, missing: count - rows.length });
  }
  const cells = new Map(topicIds.map((topicId) => [topicId, { topicId, easy: 0, medium: 0, hard: 0 }]));
  for (const r of rows) cells.get(r.topic_id)[r.difficulty.toLowerCase()]++;
  return [...cells.values()];
}

async function start(ctx, body) {
  const { topicIds, difficulty = null, count } = body ?? {};
  if (!Array.isArray(topicIds) || topicIds.length === 0 || topicIds.length > MAX_TOPICS) throw badRequest('topicIds');
  topicIds.forEach(assertUuid);
  const ids = [...new Set(topicIds.map((id) => id.toLowerCase()))];
  if (difficulty !== null && !DIFFICULTIES.includes(difficulty)) throw badRequest('difficulty');
  if (!Number.isInteger(count) || count < MIN_QUESTIONS || count > MAX_QUESTIONS) throw badRequest('count');
  if (!getSettings().practice_enabled) throw new RequestError('PRACTICE_DISABLED');

  const attemptId = await ctx.transaction(async (tx) => {
    // Khóa dòng user: bấm hai lần liền nhau không tạo ra hai lượt (kèm lấy student_no cho câu hỏi tham số MSSV)
    const { rows: [userRow] } = await tx.query('SELECT student_no FROM users WHERE id = $1 FOR NO KEY UPDATE', [ctx.user.id]);
    const { rows: [open] } = await tx.query(
      `SELECT id FROM attempts WHERE kind = 'PRACTICE' AND user_id = $1 AND status = 'IN_PROGRESS'`, [ctx.user.id]);
    if (open) throw new RequestError('PRACTICE_IN_PROGRESS', { attemptId: open.id });

    const { rows: topics } = await tx.query(
      `SELECT t.id, c.parent_id AS subject_id FROM topics t JOIN topics c ON c.id = t.parent_id
       WHERE t.id = ANY($1::uuid[]) AND t.kind = 'TOPIC' FOR KEY SHARE OF t`, [ids]);
    if (topics.length !== ids.length) throw new RequestError('NOT_FOUND', { field: 'topicIds' });
    if (topics.some((t) => t.subject_id !== topics[0].subject_id)) throw badRequest('topicIds');   // mỗi lượt thuộc đúng một môn

    const matrix = await drawMatrix(tx, ids, difficulty ? [difficulty] : DIFFICULTIES, count);
    const { paperQuestions, gradingKeys, paperFingerprint, selectedIds, paramValues, explanations } = await selectQuestionsForPaper(tx, {
      bank: 'PRACTICE',
      matrix,
      studentNo: userRow?.student_no ?? null,
      userId: ctx.user.id,
    });
    for (const id of selectedIds) {
      gradingKeys[id] = { ...gradingKeys[id], explanation: explanations[id] ?? null };
    }

    const { rows: [a] } = await tx.query(
      `INSERT INTO attempts (kind, user_id, topic_id, status, started_at, total_count, paper_questions, grading_keys, paper_fingerprint, param_values)
       VALUES ('PRACTICE', $1, $2, 'IN_PROGRESS', now(), $3, $4, $5, $6, $7::jsonb) RETURNING id`,
      [ctx.user.id, ids.length === 1 ? ids[0] : topics[0].subject_id, count,
        JSON.stringify(paperQuestions), JSON.stringify(gradingKeys), paperFingerprint, JSON.stringify(paramValues ?? {})]);
    return a.id;
  });
  return view(ctx.db, attemptId);
}

/* ---------- Làm bài, nộp, xem lại ---------- */

/** Đề và các lựa chọn đã lưu; thêm đáp án đúng và giải thích CHỈ KHI đã nộp */
async function view(db, attemptId) {
  const { rows: [a] } = await db.query(`${ATTEMPT_SQL} AND a.id = $1`, [attemptId]);
  if (!a) throw new RequestError('NOT_FOUND');   // là bài thi, không phải lượt luyện tập
  const { rows: saved } = await db.query(
    'SELECT question_id, answer_value, flagged, last_seq FROM attempt_answers WHERE attempt_id = $1', [attemptId]);
  const attempt = {
    ...describe(a),
    paperQuestions: a.paper_questions,
    savedAnswers: saved.map((r) => ({ questionId: r.question_id, answerValue: r.answer_value, flagged: r.flagged, seq: Number(r.last_seq) })),
  };
  if (a.status === 'SUBMITTED') attempt.answerKeys = a.grading_keys;
  return { attempt };
}

async function get(ctx, body) {
  await assertAttemptOwner(ctx, body?.attemptId);
  return view(ctx.db, body.attemptId);
}

/** Khóa lượt để lưu và nộp không chen vào nhau: không đáp án nào được ghi sau khi đã chấm */
async function lockAttempt(tx, attemptId) {
  const { rows: [a] } = await tx.query(
    `SELECT status, paper_questions, grading_keys FROM attempts WHERE id = $1 AND kind = 'PRACTICE' FOR UPDATE`, [attemptId]);
  if (!a) throw new RequestError('NOT_FOUND');
  return a;
}

async function saveAnswer(ctx, body) {
  const { attemptId, questionId, answerValue, flagged = false, seq } = body ?? {};
  await assertAttemptOwner(ctx, attemptId);
  const picked = answerValue?.optionIds;
  if (!Array.isArray(picked) || new Set(picked).size !== picked.length) throw badRequest('answerValue');
  if (typeof flagged !== 'boolean') throw badRequest('flagged');
  if (!Number.isSafeInteger(seq) || seq <= 0) throw badRequest('seq');

  return ctx.transaction(async (tx) => {
    const a = await lockAttempt(tx, attemptId);
    if (a.status !== 'IN_PROGRESS') throw new RequestError('PRACTICE_SUBMITTED');
    const question = a.paper_questions.find((q) => q.id === questionId);
    if (!question) throw badRequest('questionId');
    if (!picked.every((id) => question.options.some((o) => o.id === id))) throw badRequest('answerValue');
    if (question.questionType === 'SINGLE_CHOICE' && picked.length > 1) throw badRequest('answerValue');

    // Lần lưu cũ đến muộn (seq nhỏ hơn) không được ghi đè lựa chọn mới hơn
    const { rowCount } = await tx.query(
      `INSERT INTO attempt_answers AS old (attempt_id, question_id, answer_value, flagged, last_seq) VALUES ($1, $2, $3, $4, $5)
       ON CONFLICT (attempt_id, question_id) DO UPDATE
         SET answer_value = $3, flagged = $4, last_seq = $5, change_count = old.change_count + 1, saved_at = now()
         WHERE old.last_seq < $5`,
      [attemptId, questionId, JSON.stringify({ optionIds: picked }), flagged, seq]);
    return { questionId, seq, ignored: rowCount === 0 };
  });
}

async function submit(ctx, body) {
  await assertAttemptOwner(ctx, body?.attemptId);
  await ctx.transaction(async (tx) => {
    const a = await lockAttempt(tx, body.attemptId);
    if (a.status !== 'IN_PROGRESS') return;   // bấm nộp hai lần: trả lại kết quả cũ
    const { rows } = await tx.query('SELECT question_id, answer_value FROM attempt_answers WHERE attempt_id = $1', [body.attemptId]);
    const g = gradePaper(a.paper_questions, a.grading_keys, new Map(rows.map((r) => [r.question_id, r.answer_value.optionIds])));
    await tx.query(
      `UPDATE attempts SET status = 'SUBMITTED', submitted_at = now(), answered_count = $2, correct_count = $3, score = $4 WHERE id = $1`,
      [body.attemptId, g.answeredCount, g.correctCount, g.score]);
  });
  return view(ctx.db, body.attemptId);
}

for (const [type, handler] of [
  [MSG.PRACTICE_OVERVIEW, overview],
  [MSG.PRACTICE_START, start],
  [MSG.PRACTICE_GET, get],
  [MSG.PRACTICE_SAVE_ANSWER, saveAnswer],
  [MSG.PRACTICE_SUBMIT, submit],
]) register(type, { action: 'practice.take', handler });

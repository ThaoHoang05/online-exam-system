'use strict';
/*
 * CV-20: Quản lý ngân hàng câu hỏi có phiên bản, tìm kiếm & lọc (FR-10, FR-11, FR-12).
 * CV-21: Kiểm tra đủ câu theo cơ cấu chủ đề × mức độ (FR-13).
 */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { audit } = require('./audit');
const { register } = require('./auth/registry');
const { assertUuid, assertQuestionOwner, assertQuestionUnused } = require('./auth/scope');
const { DIFFICULTIES, OPTION_LABELS, VALID_QUESTION_SQL, checkMatrix } = require('./question-selector');
const { isParameterizedSpec, normalizeParamSpec, validateParameterizedQuestion } = require('./param-engine');

const PAGE_SIZE = 20;
const BANKS = ['EXAM', 'PRACTICE'];
const VISIBILITIES = ['VISIBLE', 'HIDDEN'];
const MAX_BATCH_CREATE = 200;

const badRequest = (extra) => new RequestError('BAD_REQUEST', extra);

function checkContentBlocks(rawBlocks) {
  if (!Array.isArray(rawBlocks) || rawBlocks.length === 0) {
    throw badRequest({ errors: [{ field: 'contentBlocks', code: 'REQUIRED' }] });
  }
  const blocks = [];
  let textLen = 0;
  for (const b of rawBlocks) {
    if (!b || typeof b !== 'object' || typeof b.value !== 'string') {
      throw badRequest({ errors: [{ field: 'contentBlocks', code: 'INVALID' }] });
    }
    const val = b.value.trim();
    if (!val) continue;
    if (b.type === 'text') {
      textLen += [...val].length;
      blocks.push({ type: 'text', value: val });
    } else if (b.type === 'code') {
      if ([...val].length > 4000) throw badRequest({ errors: [{ field: 'contentBlocks', code: 'TOO_LONG' }] });
      const lang = typeof b.lang === 'string' && b.lang.trim() ? b.lang.trim().slice(0, 24) : 'text';
      blocks.push({ type: 'code', lang, value: val });
    } else {
      throw badRequest({ errors: [{ field: 'contentBlocks', code: 'INVALID' }] });
    }
  }
  if (textLen < 1 || textLen > 2000) {
    throw badRequest({ errors: [{ field: 'contentBlocks', code: textLen < 1 ? 'REQUIRED' : 'TOO_LONG' }] });
  }
  return blocks;
}

function checkOptionsAndKey(rawOptions, rawAnswerKey) {
  if (!Array.isArray(rawOptions) || rawOptions.length < 2 || rawOptions.length > 6) {
    throw badRequest({ errors: [{ field: 'options', code: 'COUNT_2_TO_6' }] });
  }
  const options = [];
  const seenText = new Set();
  const validIds = new Set();

  for (let i = 0; i < rawOptions.length; i++) {
    const raw = rawOptions[i];
    let text = '';
    let id = `o${i + 1}`;
    if (typeof raw === 'string') {
      text = raw.trim();
    } else if (raw && typeof raw === 'object') {
      if (typeof raw.id === 'string' && raw.id.trim()) id = raw.id.trim().slice(0, 32);
      if (typeof raw.text === 'string') text = raw.text.trim();
      else if (Array.isArray(raw.content)) {
        text = raw.content.map((c) => (typeof c?.value === 'string' ? c.value : '')).join(' ').trim();
      }
    }
    const len = [...text].length;
    if (len < 1 || len > 500) {
      throw badRequest({ errors: [{ field: 'options', index: i, code: len < 1 ? 'REQUIRED' : 'TOO_LONG' }] });
    }
    const norm = text.toLowerCase();
    if (seenText.has(norm)) {
      throw badRequest({ errors: [{ field: 'options', index: i, code: 'DUPLICATE_OPTION' }] });
    }
    if (validIds.has(id)) id = `o${i + 1}`;
    seenText.add(norm);
    validIds.add(id);
    options.push({ id, content: [{ type: 'text', value: text }] });
  }

  const rawIds = rawAnswerKey?.optionIds;
  if (!Array.isArray(rawIds) || rawIds.length === 0) {
    throw badRequest({ errors: [{ field: 'answerKey', code: 'REQUIRED' }] });
  }
  const uniqueIds = [...new Set(rawIds.filter((id) => typeof id === 'string' && validIds.has(id)))];
  if (uniqueIds.length === 0 || uniqueIds.length !== rawIds.length) {
    throw badRequest({ errors: [{ field: 'answerKey', code: 'INVALID' }] });
  }

  const questionType = uniqueIds.length > 1 ? 'MULTIPLE_CHOICE' : 'SINGLE_CHOICE';
  return { options, answerKey: { optionIds: uniqueIds }, questionType };
}

function validateQuestionPayload(body) {
  assertUuid(body?.topicId);
  const bank = body?.bank ?? 'EXAM';
  if (!BANKS.includes(bank)) throw badRequest({ errors: [{ field: 'bank', code: 'INVALID' }] });
  const difficulty = body?.difficulty ?? 'MEDIUM';
  if (!DIFFICULTIES.includes(difficulty)) throw badRequest({ errors: [{ field: 'difficulty', code: 'INVALID' }] });

  const contentBlocks = checkContentBlocks(body?.contentBlocks);
  const { options, answerKey, questionType } = checkOptionsAndKey(body?.options, body?.answerKey);

  let explanation = null;
  if (body?.explanation !== undefined && body?.explanation !== null) {
    if (typeof body.explanation !== 'string') throw badRequest({ errors: [{ field: 'explanation', code: 'INVALID' }] });
    const trimmed = body.explanation.trim();
    if ([...trimmed].length > 2000) throw badRequest({ errors: [{ field: 'explanation', code: 'TOO_LONG' }] });
    explanation = trimmed || null;
  }

  let paramSpec = {};
  if (body?.paramSpec !== undefined && body?.paramSpec !== null) {
    if (typeof body.paramSpec !== 'object' || Array.isArray(body.paramSpec)) {
      throw badRequest({ errors: [{ field: 'paramSpec', code: 'INVALID' }] });
    }
    if (isParameterizedSpec(body.paramSpec)) {
      const check = validateParameterizedQuestion({
        contentBlocks,
        options,
        explanation,
        paramSpec: body.paramSpec,
      });
      if (!check.ok) {
        throw new RequestError('INVALID_PARAM_QUESTION', {
          message: check.error,
          sampleMssv: check.sampleMssv ?? null,
        });
      }
      paramSpec = check.spec;
    }
  }

  return { topicId: body.topicId, bank, difficulty, questionType, contentBlocks, options, answerKey, explanation, paramSpec };
}

async function assertIsLeafTopic(db, topicId) {
  const { rows: [t] } = await db.query('SELECT kind FROM topics WHERE id = $1', [topicId]);
  if (!t) throw new RequestError('NOT_FOUND', { field: 'topicId' });
  if (t.kind !== 'TOPIC') throw badRequest({ errors: [{ field: 'topicId', code: 'NOT_A_TOPIC' }] });
}

const QUESTION_SELECT = `
  q.id, q.topic_id, q.author_id, q.bank, q.difficulty, q.question_type,
  q.content_blocks, q.options, q.answer_key, q.param_spec, q.explanation, q.visibility,
  q.used_in_exam, q.version, q.replaces_id, q.created_at, q.updated_at,
  u.display_name AS author_name, u.login_name AS author_login,
  t.name AS topic_name, ch.id AS chapter_id, ch.name AS chapter_name,
  sb.id AS subject_id, sb.name AS subject_name`;

const QUESTION_JOINS = `
  FROM questions q
  JOIN users u ON u.id = q.author_id
  JOIN topics t ON t.id = q.topic_id
  LEFT JOIN topics ch ON ch.id = t.parent_id
  LEFT JOIN topics sb ON sb.id = ch.parent_id`;

function formatQuestion(r) {
  return {
    id: r.id,
    topicId: r.topic_id,
    topicName: r.topic_name,
    chapterId: r.chapter_id,
    chapterName: r.chapter_name,
    subjectId: r.subject_id,
    subjectName: r.subject_name,
    authorId: r.author_id,
    authorName: r.author_name,
    authorLogin: r.author_login,
    bank: r.bank,
    difficulty: r.difficulty,
    questionType: r.question_type,
    contentBlocks: r.content_blocks,
    options: (r.options ?? []).map((o, idx) => ({
      id: o.id,
      label: OPTION_LABELS[idx] ?? String(idx + 1),
      content: o.content,
    })),
    answerKey: r.answer_key,
    paramSpec: (() => {
      if (!isParameterizedSpec(r.param_spec)) return null;
      try {
        return normalizeParamSpec(r.param_spec);
      } catch {
        return null;
      }
    })(),
    explanation: r.explanation,
    visibility: r.visibility,
    usedInExam: r.used_in_exam,
    version: r.version,
    replacesId: r.replaces_id,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  };
}

async function fetchFormattedById(db, id) {
  const { rows: [r] } = await db.query(`SELECT ${QUESTION_SELECT} ${QUESTION_JOINS} WHERE q.id = $1`, [id]);
  return r ? formatQuestion(r) : null;
}

/* ---------- 1. Tìm kiếm & lọc câu hỏi (FR-12) ---------- */

async function listQuestions(ctx, body) {
  const {
    q = '', bank = null, subjectId = null, chapterId = null, topicId = null,
    difficulty = null, authorId = null, visibility = null, page = 1,
  } = body ?? {};

  if (typeof q !== 'string' || q.length > 200 || q.includes('\0')
    || !Number.isInteger(page) || page < 1 || page > 1e6
    || (bank !== null && !BANKS.includes(bank))
    || (difficulty !== null && !DIFFICULTIES.includes(difficulty))
    || (visibility !== null && !VISIBILITIES.includes(visibility))) {
    throw badRequest();
  }
  if (subjectId !== null) assertUuid(subjectId);
  if (chapterId !== null) assertUuid(chapterId);
  if (topicId !== null) assertUuid(topicId);
  if (authorId !== null) assertUuid(authorId);

  const pattern = `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const args = [pattern, bank, subjectId, chapterId, topicId, difficulty, authorId, visibility];
  const where = `
    q.${VALID_QUESTION_SQL}
    AND ($1 = '%%' OR q.content_blocks::text ILIKE $1)
    AND ($2::text IS NULL OR q.bank = $2)
    AND ($3::uuid IS NULL OR sb.id = $3)
    AND ($4::uuid IS NULL OR ch.id = $4)
    AND ($5::uuid IS NULL OR q.topic_id = $5)
    AND ($6::text IS NULL OR q.difficulty = $6)
    AND ($7::uuid IS NULL OR q.author_id = $7)
    AND ($8::text IS NULL OR q.visibility = $8)`;

  const { rows: [{ total }] } = await ctx.db.query(
    `SELECT count(*)::int AS total ${QUESTION_JOINS} WHERE ${where}`,
    args,
  );
  const { rows } = await ctx.db.query(
    `SELECT ${QUESTION_SELECT} ${QUESTION_JOINS}
     WHERE ${where}
     ORDER BY q.created_at DESC, q.id DESC
     LIMIT ${PAGE_SIZE} OFFSET $9`,
    [...args, (page - 1) * PAGE_SIZE],
  );

  return { items: rows.map(formatQuestion), total, page, pageSize: PAGE_SIZE };
}

/* ---------- 2. Thêm câu hỏi (FR-10) ---------- */

async function createQuestions(ctx, body) {
  const isBatch = Array.isArray(body?.items);
  const rawItems = isBatch ? body.items : [body];
  if (rawItems.length === 0 || rawItems.length > MAX_BATCH_CREATE) {
    throw badRequest({ field: 'items' });
  }

  const parsed = rawItems.map(validateQuestionPayload);
  const uniqueTopics = [...new Set(parsed.map((p) => p.topicId))];
  for (const tid of uniqueTopics) await assertIsLeafTopic(ctx.db, tid);

  const insertedIds = await ctx.transaction(async (tx) => {
    const ids = [];
    for (const p of parsed) {
      const { rows: [row] } = await tx.query(
        `INSERT INTO questions (topic_id, author_id, bank, difficulty, question_type, content_blocks, options, answer_key, explanation, param_spec)
         VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10::jsonb)
         RETURNING id`,
        [
          p.topicId, ctx.user.id, p.bank, p.difficulty, p.questionType,
          JSON.stringify(p.contentBlocks), JSON.stringify(p.options), JSON.stringify(p.answerKey),
          p.explanation, JSON.stringify(p.paramSpec),
        ],
      );
      ids.push(row.id);
    }
    return ids;
  });

  if (isBatch) {
    await audit(ctx, 'question.create', { entityType: 'question', details: { count: insertedIds.length } });
    return { createdCount: insertedIds.length, ids: insertedIds };
  }

  const question = await fetchFormattedById(ctx.db, insertedIds[0]);
  await audit(ctx, 'question.create', {
    entityType: 'question',
    entityId: insertedIds[0],
    details: { bank: question.bank, difficulty: question.difficulty },
  });
  return { question };
}

/* ---------- 3. Sửa câu hỏi có phiên bản (FR-11) ---------- */

async function updateQuestion(ctx, body) {
  assertUuid(body?.questionId);
  await assertQuestionOwner(ctx, body.questionId);
  const p = validateQuestionPayload(body);
  await assertIsLeafTopic(ctx.db, p.topicId);

  const { newId, versioned } = await ctx.transaction(async (tx) => {
    const { rows: [cur] } = await tx.query(
      'SELECT id, author_id, used_in_exam, version FROM questions WHERE id = $1 FOR UPDATE',
      [body.questionId],
    );
    if (!cur) throw new RequestError('NOT_FOUND');

    if (!cur.used_in_exam) {
      await tx.query(
        `UPDATE questions
         SET topic_id = $2, bank = $3, difficulty = $4, question_type = $5,
             content_blocks = $6::jsonb, options = $7::jsonb, answer_key = $8::jsonb,
             explanation = $9, param_spec = $10::jsonb, updated_at = now()
         WHERE id = $1`,
        [
          cur.id, p.topicId, p.bank, p.difficulty, p.questionType,
          JSON.stringify(p.contentBlocks), JSON.stringify(p.options), JSON.stringify(p.answerKey),
          p.explanation, JSON.stringify(p.paramSpec),
        ],
      );
      return { newId: cur.id, versioned: false };
    }

    await tx.query(`UPDATE questions SET visibility = 'HIDDEN', updated_at = now() WHERE id = $1`, [cur.id]);
    const { rows: [next] } = await tx.query(
      `INSERT INTO questions (
         topic_id, author_id, bank, difficulty, question_type,
         content_blocks, options, answer_key, explanation, param_spec,
         visibility, used_in_exam, version, replaces_id
       )
       VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9, $10::jsonb, 'VISIBLE', false, $11, $12)
       RETURNING id`,
      [
        p.topicId, cur.author_id, p.bank, p.difficulty, p.questionType,
        JSON.stringify(p.contentBlocks), JSON.stringify(p.options), JSON.stringify(p.answerKey),
        p.explanation, JSON.stringify(p.paramSpec),
        cur.version + 1, cur.id,
      ],
    );
    return { newId: next.id, versioned: true };
  });

  const question = await fetchFormattedById(ctx.db, newId);
  await audit(ctx, 'question.edit', {
    entityType: 'question',
    entityId: newId,
    details: { versioned, replacesId: versioned ? body.questionId : null, version: question.version },
  });
  return { question, versioned };
}

/* ---------- 4. Ẩn / Hiện câu hỏi (FR-11) ---------- */

async function setVisibility(ctx, body) {
  assertUuid(body?.questionId);
  const visibility = body?.visibility;
  if (!VISIBILITIES.includes(visibility)) throw badRequest({ field: 'visibility' });
  await assertQuestionOwner(ctx, body.questionId);

  const { rowCount } = await ctx.db.query(
    'UPDATE questions SET visibility = $2, updated_at = now() WHERE id = $1',
    [body.questionId, visibility],
  );
  if (rowCount === 0) throw new RequestError('NOT_FOUND');

  const question = await fetchFormattedById(ctx.db, body.questionId);
  await audit(ctx, 'question.hide', {
    entityType: 'question',
    entityId: body.questionId,
    details: { visibility },
  });
  return { question };
}

/* ---------- 5. Xóa câu hỏi chưa dùng trong bài thi (FR-11) ---------- */

async function deleteQuestion(ctx, body) {
  assertUuid(body?.questionId);
  await assertQuestionOwner(ctx, body.questionId);

  await ctx.transaction(async (tx) => {
    await assertQuestionUnused(tx, body.questionId);
    await tx.query('DELETE FROM questions WHERE id = $1', [body.questionId]);
  });

  await audit(ctx, 'question.delete', { entityType: 'question', entityId: body.questionId });
  return { deletedId: body.questionId };
}

/* ---------- 6. Kiểm tra đủ câu theo cơ cấu (FR-13 / CV-21) ---------- */

async function handleMatrixCheck(ctx, body) {
  return checkMatrix(ctx.db, { bank: body?.bank ?? 'EXAM', matrix: body?.matrix });
}

register(MSG.QUESTION_LIST, { action: 'question.viewWithAnswers', handler: listQuestions });
register(MSG.QUESTION_CREATE, { action: 'question.create', handler: createQuestions });
register(MSG.QUESTION_UPDATE, { action: 'question.edit', handler: updateQuestion });
register(MSG.QUESTION_VISIBILITY, { action: 'question.hide', handler: setVisibility });
register(MSG.QUESTION_DELETE, { action: 'question.delete', handler: deleteQuestion });
register(MSG.MATRIX_CHECK, { action: 'question.viewWithAnswers', handler: handleMatrixCheck });

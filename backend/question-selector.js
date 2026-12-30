'use strict';
/*
 * CV-21: Kiểm tra đủ câu theo ma trận chủ đề × mức độ (FR-13)
 * và hàm rút câu ngẫu nhiên dùng chung cho CV-25 (bắt đầu phòng) & CV-33 (luyện tập).
 */
const crypto = require('node:crypto');
const { RequestError } = require('./errors');
const { assertUuid } = require('./auth/scope');
const { isParameterizedSpec, renderParameterizedQuestion } = require('./param-engine');

const BANKS = ['EXAM', 'PRACTICE'];
const DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD'];
const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];
const VALID_QUESTION_SQL = `question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE') AND jsonb_array_length(options) BETWEEN 2 AND 6`;

function shuffleArray(arr, rng = Math.random) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

function normalizeMatrix(rawMatrix) {
  if (!Array.isArray(rawMatrix) || rawMatrix.length === 0) {
    throw new RequestError('BAD_REQUEST', { field: 'matrix', detail: 'matrix must be a non-empty array' });
  }
  const seen = new Set();
  const normalized = [];
  let totalRequested = 0;

  for (const row of rawMatrix) {
    if (!row || typeof row !== 'object') throw new RequestError('BAD_REQUEST', { field: 'matrix' });
    assertUuid(row.topicId);
    if (seen.has(row.topicId)) throw new RequestError('BAD_REQUEST', { field: 'matrix', detail: 'duplicate topicId' });
    seen.add(row.topicId);

    const easy = row.easy ?? 0;
    const medium = row.medium ?? 0;
    const hard = row.hard ?? 0;
    for (const [k, v] of [['easy', easy], ['medium', medium], ['hard', hard]]) {
      if (!Number.isInteger(v) || v < 0 || v > 100) {
        throw new RequestError('BAD_REQUEST', { field: `matrix.${k}` });
      }
    }
    const rowSum = easy + medium + hard;
    if (rowSum === 0) continue;
    totalRequested += rowSum;
    normalized.push({ topicId: row.topicId, easy, medium, hard });
  }

  if (totalRequested === 0) {
    throw new RequestError('BAD_REQUEST', { field: 'matrix', detail: 'total requested questions must be > 0' });
  }
  return { matrix: normalized, totalRequested };
}

/**
 * Kiểm tra số lượng câu hỏi VISIBLE có sẵn theo từng ô (chủ đề × mức độ).
 * Trả { ok, bank, totalRequested, cells, shortages }.
 */
async function checkMatrix(db, { bank = 'EXAM', matrix: rawMatrix }) {
  if (!BANKS.includes(bank)) throw new RequestError('BAD_REQUEST', { field: 'bank' });
  const { matrix, totalRequested } = normalizeMatrix(rawMatrix);
  const topicIds = matrix.map((m) => m.topicId);

  const [{ rows: topicRows }, { rows: countRows }] = await Promise.all([
    db.query('SELECT id, name, kind FROM topics WHERE id = ANY($1::uuid[])', [topicIds]),
    db.query(
      `SELECT topic_id, difficulty, count(*)::int AS available
       FROM questions
       WHERE bank = $1
         AND visibility = 'VISIBLE'
         AND topic_id = ANY($2::uuid[])
         AND ${VALID_QUESTION_SQL}
       GROUP BY topic_id, difficulty`,
      [bank, topicIds],
    ),
  ]);

  const topicMap = new Map(topicRows.map((t) => [t.id, t]));
  const availMap = new Map();
  for (const r of countRows) {
    availMap.set(`${r.topic_id}:${r.difficulty}`, r.available);
  }

  const cells = [];
  const shortages = [];

  for (const rule of matrix) {
    const topic = topicMap.get(rule.topicId);
    if (!topic) throw new RequestError('NOT_FOUND', { field: 'topicId', topicId: rule.topicId });
    if (topic.kind !== 'TOPIC') throw new RequestError('BAD_REQUEST', { field: 'topicId', topicId: rule.topicId });

    for (const [diff, field] of [['EASY', 'easy'], ['MEDIUM', 'medium'], ['HARD', 'hard']]) {
      const needed = rule[field];
      if (needed <= 0) continue;
      const available = availMap.get(`${rule.topicId}:${diff}`) ?? 0;
      const missing = Math.max(0, needed - available);
      cells.push({ topicId: rule.topicId, topicName: topic.name, difficulty: diff, needed, available, missing });
      if (missing > 0) {
        shortages.push({ topicId: rule.topicId, topicName: topic.name, difficulty: diff, needed, available, missing });
      }
    }
  }

  return { ok: shortages.length === 0, bank, totalRequested, cells, shortages };
}

/**
 * Rút ngẫu nhiên bộ câu hỏi cho 1 bài thi / lượt luyện tập bên trong transaction `tx`.
 * - Không bao giờ đưa `answer_key` hay `explanation` vào `paperQuestions`.
 * - Nếu `markUsedInExam = true`, đánh dấu `used_in_exam = true` trong cùng transaction để chặn xóa câu hỏi.
 */
async function selectQuestionsForPaper(
  tx,
  {
    bank = 'EXAM',
    matrix: rawMatrix,
    markUsedInExam = false,
    shuffleQuestions = true,
    shuffleOptions = true,
    rng = Math.random,
    studentNo = null,
    userId = null,
  },
) {
  const check = await checkMatrix(tx, { bank, matrix: rawMatrix });
  if (!check.ok) {
    throw new RequestError('INSUFFICIENT_QUESTIONS', { shortages: check.shortages });
  }

  const { matrix } = normalizeMatrix(rawMatrix);
  const topicIds = matrix.map((m) => m.topicId);

  const { rows: poolRows } = await tx.query(
    `SELECT id, topic_id, difficulty, question_type, content_blocks, options, answer_key, param_spec, explanation, version, points
     FROM questions
     WHERE bank = $1
       AND visibility = 'VISIBLE'
       AND topic_id = ANY($2::uuid[])
       AND ${VALID_QUESTION_SQL}
     ORDER BY id ASC`,
    [bank, topicIds],
  );

  const buckets = new Map();
  for (const row of poolRows) {
    const key = `${row.topic_id}:${row.difficulty}`;
    let list = buckets.get(key);
    if (!list) {
      list = [];
      buckets.set(key, list);
    }
    list.push(row);
  }

  const selected = [];
  for (const rule of matrix) {
    for (const [diff, field] of [['EASY', 'easy'], ['MEDIUM', 'medium'], ['HARD', 'hard']]) {
      const needed = rule[field];
      if (needed <= 0) continue;
      const candidates = buckets.get(`${rule.topicId}:${diff}`) ?? [];
      if (candidates.length < needed) {
        throw new RequestError('INSUFFICIENT_QUESTIONS', {
          shortages: [{ topicId: rule.topicId, difficulty: diff, needed, available: candidates.length, missing: needed - candidates.length }],
        });
      }
      selected.push(...shuffleArray(candidates, rng).slice(0, needed));
    }
  }

  const selectedIds = selected.map((q) => q.id);
  if (markUsedInExam && selectedIds.length > 0) {
    const { rowCount } = await tx.query(
      `UPDATE questions
       SET used_in_exam = true, updated_at = now()
       WHERE id = ANY($1::uuid[]) AND visibility = 'VISIBLE'`,
      [selectedIds],
    );
    if (rowCount !== selectedIds.length) {
      throw new RequestError('INSUFFICIENT_QUESTIONS');
    }
  }

  const ordered = shuffleQuestions ? shuffleArray(selected, rng) : selected;
  const gradingKeys = {};
  const paramValues = {};
  const explanations = {};

  const paperQuestions = ordered.map((q) => {
    let contentBlocks = q.content_blocks;
    let rawOptions = q.options;
    let renderedExplanation = q.explanation ?? null;

    if (isParameterizedSpec(q.param_spec)) {
      const rendered = renderParameterizedQuestion(
        {
          contentBlocks: q.content_blocks,
          options: q.options,
          explanation: q.explanation,
          paramSpec: q.param_spec,
        },
        studentNo,
        userId,
      );
      contentBlocks = rendered.contentBlocks;
      rawOptions = rendered.options;
      renderedExplanation = rendered.explanation;
      if (rendered.resolvedVars) {
        paramValues[q.id] = rendered.resolvedVars;
      }
    }

    explanations[q.id] = renderedExplanation;
    const opts = shuffleOptions ? shuffleArray(rawOptions, rng) : rawOptions.slice();
    gradingKeys[q.id] = q.answer_key;
    return {
      id: q.id,
      version: q.version,
      topicId: q.topic_id,
      difficulty: q.difficulty,
      points: Number(q.points ?? 1),
      questionType: q.question_type,
      contentBlocks,
      options: opts.map((opt, idx) => ({
        id: opt.id,
        label: OPTION_LABELS[idx] ?? String(idx + 1),
        content: opt.content,
      })),
    };
  });

  const fingerprintBase = selected
    .map((q) => (paramValues[q.id] ? `${q.id}:${q.version}:${JSON.stringify(paramValues[q.id])}` : `${q.id}:${q.version}`))
    .sort()
    .join('|');
  const paperFingerprint = crypto.createHash('sha256').update(fingerprintBase).digest('hex');

  return { paperQuestions, gradingKeys, paperFingerprint, selectedIds, paramValues, explanations };
}

module.exports = {
  DIFFICULTIES,
  OPTION_LABELS,
  VALID_QUESTION_SQL,
  normalizeMatrix,
  checkMatrix,
  selectQuestionsForPaper,
};

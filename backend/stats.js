'use strict';
/*
 * Thống kê & biểu đồ (CV-35, FR-36, FR-38):
 *   - STATS_STUDENT (0x7a): thống kê cá nhân của thí sinh, tách riêng hoàn toàn Thi chính thức & Luyện tập.
 *     Chỉ tính bài thi chính thức đã nộp thuộc phòng đã kết thúc (r.status IN ('FINISHED', 'CLOSED')).
 *   - STATS_ROOM    (0x7c):
 *       + Có { roomId }: phân bố điểm, điểm TB/cao/thấp/tỷ lệ đạt, và tỷ lệ đúng từng câu của phòng.
 *         Kiểm tra assertRoomOwner để chặn giảng viên A xem phòng của giảng viên B.
 *       + Không có roomId (chỉ ADMIN scope='all'): tổng quan số liệu toàn hệ thống.
 *
 * Mọi tính toán đọc từ snapshot bất biến `attempts.paper_questions`, `attempts.grading_keys`
 * và `attempt_answers` (đúng chuẩn FR-39).
 */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { register } = require('./auth/registry');
const { openResult } = require('./result-crypto');
const { assertUuid, assertRoomOwner } = require('./auth/scope');

function round2(n) {
  return Math.round((Number(n) || 0) * 100) / 100;
}

function sameOptionSet(picked, correct) {
  if (!Array.isArray(picked) || !Array.isArray(correct)) return false;
  if (picked.length === 0 || picked.length !== correct.length) return false;
  const setA = new Set(picked);
  if (setA.size !== picked.length) return false;
  return correct.every((id) => setA.has(id));
}

function extractQuestionPreview(contentBlocks) {
  if (!Array.isArray(contentBlocks)) return '';
  const text = contentBlocks
    .filter((b) => b && (b.type === 'text' || b.type === 'code') && typeof b.value === 'string')
    .map((b) => b.value.trim())
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ');
  return text.length > 140 ? `${text.slice(0, 140)}…` : text;
}

async function loadTopicMetaMap(db, topicIds) {
  const unique = [...new Set(topicIds.filter((id) => typeof id === 'string' && id.length > 0))];
  if (unique.length === 0) return new Map();
  const { rows } = await db.query(
    `SELECT t.id, t.name AS topic_name,
            COALESCE(sb.id, CASE t.kind WHEN 'SUBJECT' THEN t.id WHEN 'CHAPTER' THEN t.parent_id ELSE NULL END) AS subject_id,
            COALESCE(sb.name, CASE t.kind WHEN 'SUBJECT' THEN t.name ELSE ch.name END, 'Khác') AS subject_name
     FROM topics t
     LEFT JOIN topics ch ON ch.id = t.parent_id
     LEFT JOIN topics sb ON sb.id = ch.parent_id
     WHERE t.id = ANY($1::uuid[])`,
    [unique],
  );
  return new Map(rows.map((r) => [r.id, r]));
}

async function loadAnswersByAttempt(db, attemptIds) {
  const map = new Map();
  if (attemptIds.length === 0) return map;
  const { rows } = await db.query(
    `SELECT attempt_id, question_id, answer_value
     FROM attempt_answers
     WHERE attempt_id = ANY($1::uuid[])`,
    [attemptIds],
  );
  for (const r of rows) {
    let inner = map.get(r.attempt_id);
    if (!inner) {
      inner = new Map();
      map.set(r.attempt_id, inner);
    }
    const optionIds = Array.isArray(r.answer_value?.optionIds) ? r.answer_value.optionIds : [];
    inner.set(r.question_id, optionIds);
  }
  return map;
}

function computeTopicAccuracy(attempts, answersMap, topicMetaMap) {
  const acc = new Map();
  for (const a of attempts) {
    const paper = Array.isArray(a.paper_questions) ? a.paper_questions : [];
    const keys = a.grading_keys && typeof a.grading_keys === 'object' ? a.grading_keys : {};
    const ansForAttempt = answersMap.get(a.id) ?? new Map();

    for (const q of paper) {
      const tid = q?.topicId;
      if (!tid) continue;
      const meta = topicMetaMap.get(tid);
      let bucket = acc.get(tid);
      if (!bucket) {
        bucket = {
          topicId: tid,
          topicName: meta?.topic_name ?? 'Chủ đề',
          subjectId: meta?.subject_id ?? null,
          subjectName: meta?.subject_name ?? 'Khác',
          correctCount: 0,
          totalCount: 0,
        };
        acc.set(tid, bucket);
      }
      bucket.totalCount += 1;
      const picked = ansForAttempt.get(q.id) ?? [];
      const correct = keys[q.id]?.optionIds ?? [];
      if (sameOptionSet(picked, correct)) bucket.correctCount += 1;
    }
  }

  return [...acc.values()]
    .map((b) => ({
      ...b,
      accuracyPct: b.totalCount > 0 ? Math.round((b.correctCount / b.totalCount) * 100) : 0,
    }))
    .sort((a, b) => a.accuracyPct - b.accuracyPct || a.topicName.localeCompare(b.topicName, 'vi'));
}

/* ---------- 1. Thống kê cá nhân thí sinh (STATS_STUDENT 0x7a) ---------- */

async function getStudentStats(ctx) {
  const userId = ctx.user.id;

  const [{ rows: sealedRows }, { rows: practiceRows }] = await Promise.all([
    ctx.db.query(
      `SELECT a.id, a.room_id, a.status, a.submitted_at, a.score, a.passed,
              a.answered_count, a.correct_count, a.total_count, a.result_enc, a.result_iv, a.result_tag,
              a.paper_questions, a.grading_keys,
              r.room_code, r.title AS room_title, r.subject_id,
              COALESCE(sb.name, 'Khác') AS subject_name
       FROM attempts a
       JOIN exam_rooms r ON r.id = a.room_id
       LEFT JOIN topics sb ON sb.id = r.subject_id
       WHERE a.kind = 'EXAM'
         AND a.user_id = $1
         AND a.status IN ('SUBMITTED', 'AUTO_SUBMITTED')
         AND r.status IN ('FINISHED', 'CLOSED')
       ORDER BY a.submitted_at ASC NULLS LAST, a.created_at ASC`,
      [userId],
    ),
    ctx.db.query(
      `SELECT a.id, a.topic_id, a.status, a.submitted_at, a.score,
              a.answered_count, a.correct_count, a.total_count,
              a.paper_questions, a.grading_keys,
              COALESCE(t.name, 'Luyện tập') AS title,
              CASE t.kind WHEN 'SUBJECT' THEN t.id WHEN 'CHAPTER' THEN t.parent_id ELSE ch.parent_id END AS subject_id,
              COALESCE(
                CASE t.kind WHEN 'SUBJECT' THEN t.name WHEN 'CHAPTER' THEN ch.name ELSE sb.name END,
                'Khác'
              ) AS subject_name
       FROM attempts a
       LEFT JOIN topics t ON t.id = a.topic_id
       LEFT JOIN topics ch ON ch.id = t.parent_id
       LEFT JOIN topics sb ON sb.id = ch.parent_id
       WHERE a.kind = 'PRACTICE'
         AND a.user_id = $1
         AND a.status = 'SUBMITTED'
       ORDER BY a.submitted_at ASC NULLS LAST, a.created_at ASC`,
      [userId],
    ),
  ]);

  const examRows = sealedRows.map((r) => ({ ...r, ...openResult(r.id, r) }));
  const allAttempts = [...examRows, ...practiceRows];
  const allAttemptIds = allAttempts.map((a) => a.id);
  const allTopicIds = [];
  for (const a of allAttempts) {
    const paper = Array.isArray(a.paper_questions) ? a.paper_questions : [];
    for (const q of paper) {
      if (q?.topicId) allTopicIds.push(q.topicId);
    }
  }

  const [answersMap, topicMetaMap] = await Promise.all([
    loadAnswersByAttempt(ctx.db, allAttemptIds),
    loadTopicMetaMap(ctx.db, allTopicIds),
  ]);

  // EXAM summary
  const examScores = examRows.map((r) => Number(r.score ?? 0));
  const examPassCount = examRows.filter((r) => r.passed === true).length;
  const examKpi = {
    attemptCount: examRows.length,
    avgScore: examScores.length ? round2(examScores.reduce((s, x) => s + x, 0) / examScores.length) : 0,
    maxScore: examScores.length ? round2(Math.max(...examScores)) : 0,
    minScore: examScores.length ? round2(Math.min(...examScores)) : 0,
    passCount: examPassCount,
    passRatePct: examRows.length ? Math.round((examPassCount / examRows.length) * 100) : 0,
  };

  // PRACTICE summary
  const practiceScores = practiceRows.map((r) => Number(r.score ?? 0));
  const practiceKpi = {
    attemptCount: practiceRows.length,
    avgScore: practiceScores.length ? round2(practiceScores.reduce((s, x) => s + x, 0) / practiceScores.length) : 0,
    maxScore: practiceScores.length ? round2(Math.max(...practiceScores)) : 0,
  };

  return {
    exam: {
      kpi: examKpi,
      timeline: examRows.map((r) => ({
        attemptId: r.id,
        roomId: r.room_id,
        roomCode: r.room_code,
        roomTitle: r.room_title,
        subjectId: r.subject_id,
        subjectName: r.subject_name,
        status: r.status,
        submittedAt: r.submitted_at,
        score: round2(r.score ?? 0),
        passed: Boolean(r.passed),
        correctCount: r.correctCount ?? 0,
        totalCount: Number(r.total_count ?? 0),
      })),
      topicAccuracy: computeTopicAccuracy(examRows, answersMap, topicMetaMap),
    },
    practice: {
      kpi: practiceKpi,
      timeline: practiceRows.map((r) => ({
        attemptId: r.id,
        title: r.title,
        subjectId: r.subject_id,
        subjectName: r.subject_name,
        submittedAt: r.submitted_at,
        score: round2(r.score ?? 0),
        correctCount: Number(r.correct_count ?? 0),
        totalCount: Number(r.total_count ?? 0),
      })),
      topicAccuracy: computeTopicAccuracy(practiceRows, answersMap, topicMetaMap),
    },
  };
}

/* ---------- 2. Thống kê phòng / tổng quan Admin (STATS_ROOM 0x7c) ---------- */

async function getSystemOverview(db) {
  const [
    { rows: userCounts },
    { rows: questionCounts },
    { rows: roomCounts },
    { rows: submitted },
  ] = await Promise.all([
    db.query(`SELECT role, count(*)::int AS cnt FROM users GROUP BY role`),
    db.query(`SELECT bank, count(*)::int AS cnt FROM questions WHERE visibility = 'VISIBLE' GROUP BY bank`),
    db.query(`SELECT status, count(*)::int AS cnt FROM exam_rooms GROUP BY status`),
    db.query(
      `SELECT id, score, correct_count, passed, result_enc, result_iv, result_tag
       FROM attempts
       WHERE kind = 'EXAM' AND status IN ('SUBMITTED', 'AUTO_SUBMITTED')`,
    ),
  ]);

  // shortcut: điểm đã mã hóa nên không dùng AVG của SQL được, phải giải mã mọi bài; quá vài chục nghìn bài thì lưu sẵn tổng
  const scores = submitted.map((a) => openResult(a.id, a).score).filter((s) => s !== null);

  const byRole = { ADMIN: 0, TEACHER: 0, STUDENT: 0 };
  for (const r of userCounts) byRole[r.role] = r.cnt;

  const byBank = { EXAM: 0, PRACTICE: 0 };
  for (const r of questionCounts) byBank[r.bank] = r.cnt;

  const byRoomStatus = { WAITING: 0, RUNNING: 0, PAUSED: 0, FINISHED: 0, CLOSED: 0 };
  for (const r of roomCounts) byRoomStatus[r.status] = r.cnt;

  return {
    usersByRole: byRole,
    questionsByBank: byBank,
    roomsByStatus: byRoomStatus,
    totalSubmittedExamAttempts: submitted.length,
    avgExamScore: scores.length ? round2(scores.reduce((s, x) => s + x, 0) / scores.length) : 0,
  };
}

async function getRoomStats(ctx, body) {
  const roomId = body?.roomId ?? null;

  // Admin gọi không truyền roomId => trả thống kê tổng quan toàn hệ thống.
  if (roomId === null || roomId === undefined || roomId === '') {
    if (ctx.scope !== 'all') throw new RequestError('FORBIDDEN');
    return { overview: await getSystemOverview(ctx.db) };
  }

  assertUuid(roomId);
  // Chỉ chủ phòng (ownRoom) hoặc ADMIN (all) mới xem được thống kê phòng.
  await assertRoomOwner(ctx, roomId);

  const [{ rows: [roomInfo] }, { rows: sealedRows }] = await Promise.all([
    ctx.db.query(
      `SELECT r.id, r.room_code, r.title, r.status,
              (SELECT count(*)::int FROM room_participants rp WHERE rp.room_id = r.id AND rp.status <> 'KICKED') AS participant_count
       FROM exam_rooms r
       WHERE r.id = $1`,
      [roomId],
    ),
    ctx.db.query(
      `SELECT a.id, a.score, a.correct_count, a.passed, a.result_enc, a.result_iv, a.result_tag, a.paper_questions, a.grading_keys
       FROM attempts a
       WHERE a.kind = 'EXAM'
         AND a.room_id = $1
         AND a.status IN ('SUBMITTED', 'AUTO_SUBMITTED')`,
      [roomId],
    ),
  ]);

  if (!roomInfo) throw new RequestError('NOT_FOUND');

  const attemptRows = sealedRows.map((a) => ({ ...a, ...openResult(a.id, a) }));
  const scores = attemptRows.map((a) => Number(a.score ?? 0));
  const passCount = attemptRows.filter((a) => a.passed === true).length;

  const kpi = {
    participantCount: roomInfo.participant_count,
    submittedCount: attemptRows.length,
    avgScore: scores.length ? round2(scores.reduce((s, x) => s + x, 0) / scores.length) : 0,
    maxScore: scores.length ? round2(Math.max(...scores)) : 0,
    minScore: scores.length ? round2(Math.min(...scores)) : 0,
    passCount,
    passRatePct: attemptRows.length ? Math.round((passCount / attemptRows.length) * 100) : 0,
  };

  const scoreDistribution = [
    { label: '< 5.0', count: scores.filter((s) => s < 5).length, color: '#e05666' },
    { label: '5.0 – 6.4', count: scores.filter((s) => s >= 5 && s < 6.5).length, color: '#f0be38' },
    { label: '6.5 – 7.9', count: scores.filter((s) => s >= 6.5 && s < 8).length, color: '#2f96cc' },
    { label: '8.0 – 10', count: scores.filter((s) => s >= 8).length, color: '#2f9e71' },
  ];

  // Thống kê độ khó / tỷ lệ đúng từng câu hỏi trong phòng
  const attemptIds = attemptRows.map((a) => a.id);
  const allTopicIds = [];
  for (const a of attemptRows) {
    const paper = Array.isArray(a.paper_questions) ? a.paper_questions : [];
    for (const q of paper) {
      if (q?.topicId) allTopicIds.push(q.topicId);
    }
  }

  const [answersMap, topicMetaMap] = await Promise.all([
    loadAnswersByAttempt(ctx.db, attemptIds),
    loadTopicMetaMap(ctx.db, allTopicIds),
  ]);

  const qAgg = new Map();
  for (const a of attemptRows) {
    const paper = Array.isArray(a.paper_questions) ? a.paper_questions : [];
    const keys = a.grading_keys && typeof a.grading_keys === 'object' ? a.grading_keys : {};
    const ansForAttempt = answersMap.get(a.id) ?? new Map();

    for (const q of paper) {
      if (!q?.id) continue;
      let bucket = qAgg.get(q.id);
      if (!bucket) {
        const meta = q.topicId ? topicMetaMap.get(q.topicId) : null;
        bucket = {
          questionId: q.id,
          preview: extractQuestionPreview(q.contentBlocks),
          topicName: meta?.topic_name ?? 'Chủ đề',
          difficulty: q.difficulty ?? 'MEDIUM',
          assignedCount: 0,
          answeredCount: 0,
          correctCount: 0,
        };
        qAgg.set(q.id, bucket);
      }
      bucket.assignedCount += 1;
      const picked = ansForAttempt.get(q.id) ?? [];
      if (picked.length > 0) bucket.answeredCount += 1;
      const correct = keys[q.id]?.optionIds ?? [];
      if (sameOptionSet(picked, correct)) bucket.correctCount += 1;
    }
  }

  const questionStats = [...qAgg.values()]
    .map((q) => ({
      ...q,
      correctPct: q.assignedCount > 0 ? Math.round((q.correctCount / q.assignedCount) * 100) : 0,
    }))
    .sort((a, b) => a.correctPct - b.correctPct || b.assignedCount - a.assignedCount);

  return {
    roomId: roomInfo.id,
    roomCode: roomInfo.room_code,
    roomTitle: roomInfo.title,
    roomStatus: roomInfo.status,
    kpi,
    scoreDistribution,
    questionStats,
  };
}

register(MSG.STATS_STUDENT, { action: 'stats.view', handler: getStudentStats });
register(MSG.STATS_ROOM, { action: 'stats.view', handler: getRoomStats });

module.exports = { getStudentStats, getRoomStats };

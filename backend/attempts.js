'use strict';

const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { register } = require('./auth/registry');
const { assertUuid } = require('./auth/scope');
const { audit } = require('./audit');

function badRequest() {
  throw new RequestError('BAD_REQUEST');
}

function forbidden() {
  throw new RequestError('FORBIDDEN');
}

function notFound() {
  throw new RequestError('NOT_FOUND');
}

function conflict(code = 'INVALID_ATTEMPT_STATE') {
  throw new RequestError(code);
}

function toMillis(value) {
  if (!value) return null;
  const result = new Date(value).getTime();
  return Number.isFinite(result) ? result : null;
}

function normalizeOptionIds(value) {
  if (!value || !Array.isArray(value.optionIds)) badRequest();

  const ids = value.optionIds;
  if (
    ids.some((id) => typeof id !== 'string' || !id.trim()) ||
    new Set(ids).size !== ids.length
  ) {
    badRequest();
  }

  return [...ids].sort();
}

function getQuestionId(question) {
  return question?.id ?? question?.questionId ?? question?.question_id ?? null;
}

function getOptionIds(question) {
  const options = Array.isArray(question?.options) ? question.options : [];
  return new Set(
    options
      .map((option) => option?.id ?? option?.optionId ?? option?.option_id)
      .filter((id) => typeof id === 'string')
  );
}

function sameOptionSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (left.length !== right.length) return false;

  const a = new Set(left);
  const b = new Set(right);

  if (a.size !== left.length || b.size !== right.length) return false;
  return [...a].every((id) => b.has(id));
}

function formatAttempt(row, extra = {}) {
  const now = Date.now();
  const endsAt = toMillis(row.ends_at);
  const pausedAt = row.paused_at ? new Date(row.paused_at).toISOString() : null;

  let remainingSeconds = Number(row.remaining_seconds ?? 0);

  if (row.status === 'IN_PROGRESS' && row.room_status === 'RUNNING' && endsAt) {
    remainingSeconds = Math.max(0, Math.ceil((endsAt - now) / 1000));
  }

  return {
    attemptId: row.id,
    roomId: row.room_id,
    roomStatus: row.room_status,
    attemptStatus: row.status,
    serverNow: now,
    startedAt: toMillis(row.started_at),
    endsAt,
    remainingSeconds,
    pausedAt,
    ...extra,
  };
}

async function getStudentAttempt(tx, roomId, userId, { lock = false } = {}) {
  const result = await tx.query(
    `SELECT
       a.*,
       r.status AS room_status,
       r.started_at AS room_started_at,
       r.scheduled_start_at,
       r.scheduled_close_at,
       r.duration_seconds AS room_duration_seconds,
       r.pass_score AS room_pass_score,
       r.paused_at,
       r.allow_review,
       rp.status AS participant_status
     FROM public.attempts a
     JOIN public.exam_rooms r ON r.id = a.room_id
     JOIN public.room_participants rp
       ON rp.room_id = a.room_id AND rp.user_id = a.user_id
     WHERE a.kind = 'EXAM'
       AND a.room_id = $1
       AND a.user_id = $2
       AND rp.status <> 'KICKED'
     ${lock ? 'FOR UPDATE OF a, r' : ''}`,
    [roomId, userId]
  );

  return result.rows[0] ?? null;
}

async function getSavedAnswers(db, attemptId) {
  const { rows } = await db.query(
    `SELECT question_id, answer_value, flagged, last_seq
     FROM public.attempt_answers
     WHERE attempt_id = $1
     ORDER BY question_id`,
    [attemptId],
  );

  return rows.map((row) => ({
    questionId: row.question_id,
    answerValue: row.answer_value,
    flagged: Boolean(row.flagged),
    seq: Number(row.last_seq),
  }));
}

async function startAttempt(ctx, payload) {
  const roomId = payload?.roomId;
  assertUuid(roomId);

  const result = await ctx.transaction(async (tx) => {
    // Khóa phòng trước rồi mới khóa bài thi, cùng thứ tự với lưu, nộp bài và điều khiển phòng.
    await tx.query('SELECT 1 FROM public.exam_rooms WHERE id = $1 FOR UPDATE', [roomId]);

    const attempt = await getStudentAttempt(tx, roomId, ctx.user.id, {
      lock: true,
    });

    if (!attempt) notFound();

    if (attempt.room_status !== 'RUNNING') {
      conflict('ROOM_NOT_RUNNING');
    }

    if (attempt.status === 'IN_PROGRESS') {
      return attempt;
    }

    if (attempt.status !== 'READY') {
      conflict('ATTEMPT_NOT_READY');
    }

    const startedAt = toMillis(attempt.room_started_at);
    const closeAt = toMillis(attempt.scheduled_close_at);
    const duration = Number(
      attempt.duration_seconds_snapshot ?? attempt.room_duration_seconds
    );

    if (!startedAt || !closeAt || !Number.isFinite(duration) || duration <= 0) {
      conflict('INVALID_ATTEMPT_TIMER');
    }

    const endsAt = Math.min(startedAt + duration * 1000, closeAt);

    if (endsAt <= Date.now()) {
      conflict('ATTEMPT_TIME_EXPIRED');
    }

    const updated = await tx.query(
      `UPDATE public.attempts
       SET status = 'IN_PROGRESS',
           started_at = $2,
           ends_at = $3,
           duration_seconds_snapshot = $4,
           remaining_seconds = GREATEST(
             0,
             CEIL(EXTRACT(EPOCH FROM ($3::timestamptz - now())))::integer
           ),
           last_timer_updated_at = now()
       WHERE id = $1 AND status = 'READY'
       RETURNING *`,
      [attempt.id, new Date(startedAt), new Date(endsAt), duration]
    );

    if (!updated.rows[0]) conflict();

    return {
      ...attempt,
      ...updated.rows[0],
      room_status: attempt.room_status,
      paused_at: attempt.paused_at,
    };
  });

  const savedAnswers = await getSavedAnswers(ctx.db, result.id);

  return {
    attempt: formatAttempt(result, {
      paperQuestions: result.paper_questions,
      savedAnswers,
    }),
  };
}

async function getAttemptState(ctx, payload) {
  const roomId = payload?.roomId;
  assertUuid(roomId);

  const attempt = await getStudentAttempt(
    ctx.db,
    roomId,
    ctx.user.id
  );

  if (!attempt) notFound();

  // Phòng đã kết thúc hoặc đóng vẫn phải trả lời, màn thi dựa vào đó để chuyển sang kết quả.
  if (!['IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED'].includes(attempt.status)) {
    conflict('ATTEMPT_NOT_STARTED');
  }

  const extra = {
    submittedAt: toMillis(attempt.submitted_at),
    score: attempt.score == null ? null : Number(attempt.score),
    passed: attempt.passed,
  };

  // Chỉ trả đề khi bài chưa nộp hoặc phòng cho phép xem lại.
  if (
    ['READY', 'IN_PROGRESS'].includes(attempt.status) ||
    attempt.allow_review
  ) {
    extra.paperQuestions = attempt.paper_questions;
  }

  extra.savedAnswers = await getSavedAnswers(ctx.db, attempt.id);

  return {
    attempt: formatAttempt(attempt, extra),
  };
}

async function saveAnswer(ctx, payload) {
  const attemptId = payload?.attemptId;
  const questionId = payload?.questionId;
  const seq = payload?.seq;
  const flagged = payload?.flagged ?? false;

  assertUuid(attemptId);

  if (
    typeof questionId !== 'string' ||
    !questionId ||
    !Number.isSafeInteger(seq) ||
    seq <= 0 ||
    typeof flagged !== 'boolean'
  ) {
    badRequest();
  }

  const answerValue = {
    optionIds: normalizeOptionIds(payload?.answerValue),
  };

  const result = await ctx.transaction(async (tx) => {
    const roomRef = await tx.query(
      `SELECT a.room_id
       FROM public.attempts a
       JOIN public.room_participants rp
         ON rp.room_id = a.room_id AND rp.user_id = a.user_id
       WHERE a.id = $1
         AND a.user_id = $2
         AND a.kind = 'EXAM'
         AND rp.status <> 'KICKED'`,
      [attemptId, ctx.user.id]
    );

    if (!roomRef.rows[0]) notFound();

    const roomLock = await tx.query(
      `SELECT id, status
       FROM public.exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomRef.rows[0].room_id]
    );

    if (!roomLock.rows[0]) notFound();

    const query = await tx.query(
      `SELECT a.*, r.status AS room_status, r.scheduled_close_at
       FROM public.attempts a
       JOIN public.exam_rooms r ON r.id = a.room_id
       JOIN public.room_participants rp
         ON rp.room_id = a.room_id AND rp.user_id = a.user_id
       WHERE a.id = $1
         AND a.user_id = $2
         AND a.kind = 'EXAM'
         AND rp.status <> 'KICKED'
       FOR UPDATE OF a`,
      [attemptId, ctx.user.id]
    );

    const attempt = query.rows[0];
    if (!attempt) notFound();

    if (attempt.status !== 'IN_PROGRESS') {
      conflict('ATTEMPT_NOT_IN_PROGRESS');
    }

    if (attempt.room_status !== 'RUNNING') {
      conflict('ROOM_NOT_RUNNING');
    }

    if (!attempt.ends_at || toMillis(attempt.ends_at) <= Date.now()) {
      conflict('ATTEMPT_TIME_EXPIRED');
    }

    const paper = Array.isArray(attempt.paper_questions)
      ? attempt.paper_questions
      : [];

    const question = paper.find(
      (item) => getQuestionId(item) === questionId
    );

    if (!question) badRequest();

    const allowedOptions = getOptionIds(question);
    if (answerValue.optionIds.some((id) => !allowedOptions.has(id))) {
      badRequest();
    }

    const questionType = question.questionType ?? question.question_type;
    if (
      questionType === 'SINGLE_CHOICE'
      && answerValue.optionIds.length > 1
    ) {
      badRequest();
    }

    const existing = await tx.query(
      `SELECT last_seq, answer_value, flagged, saved_at
       FROM public.attempt_answers
       WHERE attempt_id = $1 AND question_id = $2`,
      [attemptId, questionId]
    );

    const current = existing.rows[0];

    // Bỏ qua request cũ đến muộn, không cho ghi đè đáp án mới hơn.
    if (current && seq <= Number(current.last_seq)) {
      return {
        saved: true,
        ignored: true,
        questionId,
        seq: Number(current.last_seq),
        answerValue: current.answer_value,
        flagged: current.flagged,
        savedAt: current.saved_at,
      };
    }

    const saved = await tx.query(
      `INSERT INTO public.attempt_answers
         (attempt_id, question_id, answer_value, flagged, last_seq, change_count, saved_at)
       VALUES ($1, $2, $3::jsonb, $4, $5, 1, now())
       ON CONFLICT (attempt_id, question_id)
       DO UPDATE SET
         answer_value = EXCLUDED.answer_value,
         flagged = EXCLUDED.flagged,
         last_seq = EXCLUDED.last_seq,
         change_count = public.attempt_answers.change_count + 1,
         saved_at = now()
       WHERE EXCLUDED.last_seq > public.attempt_answers.last_seq
       RETURNING last_seq, answer_value, flagged, saved_at`,
      [
        attemptId,
        questionId,
        JSON.stringify(answerValue),
        flagged,
        seq,
      ]
    );

    const row = saved.rows[0];

    return {
      saved: Boolean(row),
      ignored: !row,
      questionId,
      seq: row ? Number(row.last_seq) : seq,
      answerValue: row?.answer_value ?? answerValue,
      flagged: row?.flagged ?? flagged,
      savedAt: row?.saved_at ?? null,
    };
  });

  return result;
}

async function submitAttempt(ctx, payload) {
  const attemptId = payload?.attemptId;
  assertUuid(attemptId);

  const result = await ctx.transaction(async (tx) => {
    const roomRef = await tx.query(
      `SELECT a.room_id
       FROM public.attempts a
       JOIN public.room_participants rp
         ON rp.room_id = a.room_id AND rp.user_id = a.user_id
       WHERE a.id = $1
         AND a.user_id = $2
         AND a.kind = 'EXAM'
         AND rp.status <> 'KICKED'`,
      [attemptId, ctx.user.id]
    );

    if (!roomRef.rows[0]) notFound();

    const roomLock = await tx.query(
      `SELECT id, status, pass_score
       FROM public.exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomRef.rows[0].room_id]
    );

    if (!roomLock.rows[0]) notFound();

    const query = await tx.query(
      `SELECT a.*, r.status AS room_status,
              r.pass_score AS room_pass_score
       FROM public.attempts a
       JOIN public.exam_rooms r ON r.id = a.room_id
       JOIN public.room_participants rp
         ON rp.room_id = a.room_id AND rp.user_id = a.user_id
       WHERE a.id = $1
         AND a.user_id = $2
         AND a.kind = 'EXAM'
         AND rp.status <> 'KICKED'
       FOR UPDATE OF a`,
      [attemptId, ctx.user.id]
    );

    const attempt = query.rows[0];
    if (!attempt) notFound();

    if (['SUBMITTED', 'AUTO_SUBMITTED'].includes(attempt.status)) {
      return {
        alreadySubmitted: true,
        attemptId: attempt.id,
        status: attempt.status,
        score: attempt.score == null ? null : Number(attempt.score),
        passed: attempt.passed,
        answeredCount: attempt.answered_count,
        correctCount: attempt.correct_count,
        totalCount: attempt.total_count,
      };
    }

    if (attempt.status !== 'IN_PROGRESS') {
      conflict('ATTEMPT_NOT_IN_PROGRESS');
    }

    if (attempt.room_status !== 'RUNNING') {
      conflict('ROOM_NOT_RUNNING');
    }

    const answersResult = await tx.query(
      `SELECT question_id, answer_value
       FROM public.attempt_answers
       WHERE attempt_id = $1`,
      [attemptId]
    );

    const savedAnswers = new Map(
      answersResult.rows.map((row) => [
        row.question_id,
        row.answer_value,
      ])
    );

    const paper = Array.isArray(attempt.paper_questions)
      ? attempt.paper_questions
      : [];

    const gradingKeys = attempt.grading_keys ?? {};
    let totalPoints = 0;
    let earnedPoints = 0;
    let answeredCount = 0;
    let correctCount = 0;

    for (const question of paper) {
      const questionId = getQuestionId(question);
      const points = Number(question.points ?? 0);

      if (!questionId || !Number.isFinite(points) || points < 0) {
        conflict('INVALID_PAPER_DATA');
      }

      totalPoints += points;

      const savedAnswer = savedAnswers.get(questionId);
      if (!savedAnswer) continue;

      const selectedIds = savedAnswer.optionIds;
      if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
        continue;
      }

      answeredCount += 1;

      const correctIds =
        gradingKeys[questionId]?.optionIds ??
        gradingKeys[questionId]?.answerKey?.optionIds;

      if (
        Array.isArray(correctIds) &&
        sameOptionSet(selectedIds, correctIds)
      ) {
        correctCount += 1;
        earnedPoints += points;
      }
    }

    const score = totalPoints > 0
      ? Math.round((earnedPoints / totalPoints) * 1000) / 100
      : 0;

    const passScore = Number(
      attempt.pass_score_snapshot ?? attempt.room_pass_score
    );

    if (!Number.isFinite(passScore) || passScore < 0 || passScore > 10) {
      conflict('INVALID_ATTEMPT_DATA');
    }

    const passed = score >= passScore;

    const updated = await tx.query(
      `UPDATE public.attempts
       SET status = 'SUBMITTED',
           submitted_at = now(),
           answered_count = $2,
           correct_count = $3,
           total_count = $4,
           score = $5,
           passed = $6,
           remaining_seconds = 0,
           last_timer_updated_at = now()
       WHERE id = $1
       RETURNING id, status, score, passed,
                 answered_count, correct_count, total_count, submitted_at`,
      [
        attemptId,
        answeredCount,
        correctCount,
        paper.length,
        score,
        passed,
      ]
    );

    const completion = await tx.query(
      `UPDATE public.exam_rooms r
       SET status = 'FINISHED',
           finished_at = now(),
           updated_at = now()
       WHERE r.id = $1
         AND r.status = 'RUNNING'
         AND EXISTS (
           SELECT 1
           FROM public.room_participants rp
           WHERE rp.room_id = r.id
             AND rp.status <> 'KICKED'
         )
         AND NOT EXISTS (
           SELECT 1
           FROM public.room_participants rp
           LEFT JOIN public.attempts a
             ON a.room_id = rp.room_id
            AND a.user_id = rp.user_id
            AND a.kind = 'EXAM'
           WHERE rp.room_id = r.id
             AND rp.status <> 'KICKED'
             AND (
               a.id IS NULL
               OR a.status NOT IN ('SUBMITTED', 'AUTO_SUBMITTED')
             )
         )
       RETURNING r.id`,
      [attempt.room_id],
    );

    return {
      ...updated.rows[0],
      score: Number(updated.rows[0].score),
      submittedAt: toMillis(updated.rows[0].submitted_at),
      roomFinished: completion.rowCount > 0,
    };
  });

  if (!result.alreadySubmitted) {
    await audit(ctx, 'exam.submit', {
      entityType: 'attempt',
      entityId: attemptId,
      result: 'SUCCESS',
      details: {
        answeredCount: result.answered_count,
        correctCount: result.correct_count,
        totalCount: result.total_count,
        score: result.score,
        passed: result.passed,
      },
    });
  }

  return {
    attempt: {
      attemptId: result.id ?? result.attemptId,
      status: result.status,
      score: result.score,
      passed: result.passed,
      answeredCount: result.answered_count ?? result.answeredCount,
      correctCount: result.correct_count ?? result.correctCount,
      totalCount: result.total_count ?? result.totalCount,
      submittedAt: result.submittedAt ?? null,
      alreadySubmitted: Boolean(result.alreadySubmitted),
    },
  };
}

async function getAttemptResult(ctx, payload) {
  const attemptId = payload?.attemptId;
  assertUuid(attemptId);

  const result = await ctx.db.query(
    `SELECT
       a.id,
       a.room_id,
       a.user_id,
       a.status,
       a.submitted_at,
       a.answered_count,
       a.correct_count,
       a.total_count,
       a.score,
       a.passed,
       a.paper_questions,
       r.owner_id,
       r.allow_review,
       u.display_name
     FROM public.attempts a
     JOIN public.exam_rooms r ON r.id = a.room_id
     JOIN public.users u ON u.id = a.user_id
     WHERE a.id = $1
       AND a.kind = 'EXAM'`,
    [attemptId]
  );

  const row = result.rows[0];
  if (!row) notFound();

  const isStudent = ctx.user.role === 'STUDENT';
  const isTeacherOwner =
    ctx.user.role === 'TEACHER' &&
    row.owner_id === ctx.user.id;
  const isAdmin = ctx.user.role === 'ADMIN';

  if (isStudent && row.user_id !== ctx.user.id) forbidden();
  if (!isStudent && !isTeacherOwner && !isAdmin) forbidden();

  if (!['SUBMITTED', 'AUTO_SUBMITTED'].includes(row.status)) {
    conflict('RESULT_NOT_AVAILABLE');
  }

  const response = {
    attemptId: row.id,
    roomId: row.room_id,
    status: row.status,
    submittedAt: toMillis(row.submitted_at),
    answeredCount: row.answered_count,
    correctCount: row.correct_count,
    totalCount: row.total_count,
    score: row.score == null ? null : Number(row.score),
    passed: row.passed,
  };

  // Chỉ trả nội dung đề khi phòng cho phép xem lại.
  if (row.allow_review) {
    response.paperQuestions = row.paper_questions;
  }

  return { result: response };
}

register(MSG.ATTEMPT_START, {
  action: 'exam.take',
  handler: startAttempt,
});

register(MSG.ATTEMPT_STATE, {
  action: 'exam.take',
  handler: getAttemptState,
});

register(MSG.ATTEMPT_SAVE_ANSWER, {
  action: 'exam.take',
  handler: saveAnswer,
});

register(MSG.ATTEMPT_SUBMIT, {
  action: 'exam.take',
  handler: submitAttempt,
});

register(MSG.ATTEMPT_RESULT, {
  action: 'result.view',
  handler: getAttemptResult,
});

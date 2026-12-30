'use strict';

const { inTransaction } = require('./db');
const { audit } = require('./audit');

function getQuestionId(question) {
  return question?.id ?? question?.questionId ?? question?.question_id ?? null;
}

function sameOptionSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (left.length !== right.length) return false;

  const a = new Set(left);
  const b = new Set(right);

  if (a.size !== left.length || b.size !== right.length) return false;
  return [...a].every((id) => b.has(id));
}

async function autoSubmitExpiredAttempts(pool, log = console.log) {
  const submitted = await inTransaction(pool, async (tx) => {
    const { rows: attempts } = await tx.query(
      `SELECT a.*, r.pass_score AS room_pass_score
       FROM public.attempts a
       JOIN public.exam_rooms r ON r.id = a.room_id
       WHERE a.kind = 'EXAM'
         AND a.status = 'IN_PROGRESS'
         AND r.status = 'RUNNING'
         AND a.ends_at IS NOT NULL
         AND a.ends_at <= now()
       ORDER BY a.ends_at ASC
       LIMIT 100
       FOR UPDATE OF a SKIP LOCKED`,
    );

    const results = [];

    for (const attempt of attempts) {
      const { rows: answers } = await tx.query(
        `SELECT question_id, answer_value
         FROM public.attempt_answers
         WHERE attempt_id = $1`,
        [attempt.id],
      );

      const savedAnswers = new Map(
        answers.map((row) => [row.question_id, row.answer_value]),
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
          throw new Error(`INVALID_PAPER_DATA: ${attempt.id}`);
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
          Array.isArray(correctIds)
          && sameOptionSet(selectedIds, correctIds)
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
        throw new Error(`INVALID_PASS_SCORE: ${attempt.id}`);
      }

      const passed = score >= passScore;

      const { rows } = await tx.query(
        `UPDATE public.attempts
         SET status = 'AUTO_SUBMITTED',
             submitted_at = now(),
             answered_count = $2,
             correct_count = $3,
             total_count = $4,
             score = $5,
             passed = $6,
             remaining_seconds = 0,
             last_timer_updated_at = now()
         WHERE id = $1
           AND status = 'IN_PROGRESS'
         RETURNING id, answered_count, correct_count,
                   total_count, score, passed`,
        [
          attempt.id,
          answeredCount,
          correctCount,
          paper.length,
          score,
          passed,
        ],
      );

      if (rows[0]) {
        results.push({
          attemptId: attempt.id,
          roomId: attempt.room_id,
          ...rows[0],
          score: Number(rows[0].score),
        });
      }
    }

    const completedRoomIds = [...new Set(
      results.map((result) => result.roomId),
    )];

    for (const roomId of completedRoomIds) {
      await tx.query(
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
           )`,
        [roomId],
      );
    }

    return results;
  });

  for (const result of submitted) {
    await audit(
      { db: pool, user: null, ip: null },
      'exam.auto_submit',
      {
        entityType: 'attempt',
        entityId: result.attemptId,
        result: 'SUCCESS',
        details: {
          source: 'auto_submit',
          answeredCount: result.answered_count,
          correctCount: result.correct_count,
          totalCount: result.total_count,
          score: result.score,
          passed: result.passed,
        },
      },
    );

    log(`attempt ${result.attemptId} automatically submitted`);
  }

  return submitted.length;
}

module.exports = { autoSubmitExpiredAttempts };

'use strict';
/**
 * Đối chiếu sổ cái (ledger) từ gateway/test/load_bot.py với dữ liệu thật trong PostgreSQL:
 *  - NFR-05: 0 đáp án đã nhận SAVE_ANSWER_OK bị mất; seq và optionIds khớp 100%; không bài nào chấm 2 lần.
 *  - NFR-04 (khi truyền --wait-auto-submit <timeoutSec>): chờ tất cả bài trong ledger hết giờ & được
 *    attempt-expiry-worker tự nộp (AUTO_SUBMITTED), đo thời gian hoàn tất chấm sau ends_at (mục tiêu <= 60s).
 *
 * Cách dùng (load_bot.py tự gọi, hoặc gọi tay):
 *   node --env-file=.env.demo backend/scripts/verify_load_test.js <ledger.json> [--wait-auto-submit 90]
 */
const fs = require('node:fs');
const { createPool } = require('../db');

function parseArgs(argv) {
  const opts = { ledgerPath: null, waitAutoSubmitSec: 0 };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--wait-auto-submit' && argv[i + 1]) {
      opts.waitAutoSubmitSec = Number(argv[++i]);
    } else if (!a.startsWith('--') && !opts.ledgerPath) {
      opts.ledgerPath = a;
    }
  }
  return opts;
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function sameSortedArray(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length) return false;
  const sa = [...a].sort();
  const sb = [...b].sort();
  return sa.every((v, idx) => v === sb[idx]);
}

async function main() {
  const opts = parseArgs(process.argv);
  if (!opts.ledgerPath || !fs.existsSync(opts.ledgerPath)) {
    console.error(JSON.stringify({ ok: false, error: 'MISSING_LEDGER_FILE' }));
    process.exit(1);
  }

  const ledger = JSON.parse(fs.readFileSync(opts.ledgerPath, 'utf8'));
  const entries = (ledger.bots || []).filter((b) => b && b.attemptId);
  const attemptIds = entries.map((b) => b.attemptId);

  if (attemptIds.length === 0) {
    console.log(JSON.stringify({
      ok: false,
      checkedAttempts: 0,
      error: 'NO_ATTEMPTS_IN_LEDGER',
    }));
    return;
  }

  const pool = createPool();
  try {
    let autoSubmitStats = null;

    if (opts.waitAutoSubmitSec > 0) {
      const pollStart = Date.now();
      let deadline = pollStart + opts.waitAutoSubmitSec * 1000;
      let deadlineAnchoredToEndsAt = false;

      while (true) {
        const { rows: stRows } = await pool.query(
          `SELECT status,
                  count(*)::int AS cnt,
                  max(ends_at) AS max_ends_at
           FROM public.attempts
           WHERE id = ANY($1::uuid[])
           GROUP BY status`,
          [attemptIds]
        );

        const doneCount = stRows
          .filter((r) => r.status === 'AUTO_SUBMITTED' || r.status === 'SUBMITTED')
          .reduce((acc, r) => acc + r.cnt, 0);

        if (!deadlineAnchoredToEndsAt) {
          const maxEnds = stRows.map((r) => r.max_ends_at).filter(Boolean).sort().pop();
          if (maxEnds) {
            const endsMs = new Date(maxEnds).getTime();
            deadline = Math.max(deadline, endsMs + opts.waitAutoSubmitSec * 1000);
            deadlineAnchoredToEndsAt = true;
          }
        }

        if (doneCount >= attemptIds.length || Date.now() >= deadline) {
          break;
        }
        await sleep(500);
      }

      const { rows: timingRows } = await pool.query(
        `SELECT
           count(*) FILTER (WHERE status = 'AUTO_SUBMITTED')::int AS auto_submitted_count,
           count(*) FILTER (WHERE status = 'SUBMITTED')::int AS manual_submitted_count,
           count(*) FILTER (WHERE status NOT IN ('AUTO_SUBMITTED', 'SUBMITTED'))::int AS pending_count,
           max(EXTRACT(EPOCH FROM (submitted_at - ends_at))) AS max_lag_after_expiry_sec,
           min(EXTRACT(EPOCH FROM (submitted_at - ends_at))) AS min_lag_after_expiry_sec,
           avg(EXTRACT(EPOCH FROM (submitted_at - ends_at))) AS avg_lag_after_expiry_sec
         FROM public.attempts
         WHERE id = ANY($1::uuid[])`,
        [attemptIds]
      );
      const tr = timingRows[0] || {};
      autoSubmitStats = {
        totalExpected: attemptIds.length,
        autoSubmittedCount: tr.auto_submitted_count ?? 0,
        manualSubmittedCount: tr.manual_submitted_count ?? 0,
        pendingCount: tr.pending_count ?? 0,
        maxLagAfterExpirySec: tr.max_lag_after_expiry_sec != null ? Number(Number(tr.max_lag_after_expiry_sec).toFixed(3)) : null,
        avgLagAfterExpirySec: tr.avg_lag_after_expiry_sec != null ? Number(Number(tr.avg_lag_after_expiry_sec).toFixed(3)) : null,
      };
    }

    const [{ rows: attemptRows }, { rows: answerRows }, { rows: auditRows }] = await Promise.all([
      pool.query(
        `SELECT id, user_id, room_id, status, score, passed, answered_count, correct_count, total_count, started_at, ends_at, submitted_at
         FROM public.attempts
         WHERE id = ANY($1::uuid[])`,
        [attemptIds]
      ),
      pool.query(
        `SELECT attempt_id, question_id, answer_value, flagged, last_seq, change_count
         FROM public.attempt_answers
         WHERE attempt_id = ANY($1::uuid[])`,
        [attemptIds]
      ),
      pool.query(
        `SELECT entity_id AS attempt_id, count(*)::int AS submit_events
         FROM public.audit_logs
         WHERE entity_type = 'attempt'
           AND entity_id = ANY($1::uuid[])
           AND action IN ('exam.submit', 'exam.auto_submit')
           AND result = 'SUCCESS'
         GROUP BY entity_id`,
        [attemptIds]
      ),
    ]);

    const attemptMap = new Map(attemptRows.map((r) => [r.id, r]));
    const answerMap = new Map();
    for (const r of answerRows) {
      answerMap.set(`${r.attempt_id}:${r.question_id}`, r);
    }
    const auditMap = new Map(auditRows.map((r) => [r.attempt_id, r.submit_events]));

    let expectedSavedTotal = 0;
    let verifiedSavedExact = 0;
    let lostAnswers = 0;
    let valueMismatches = 0;
    let seqMismatches = 0;
    let flagMismatches = 0;
    let missingAttempts = 0;
    let ungradedSubmitted = 0;
    let scoreMismatches = 0;
    let answeredCountMismatches = 0;
    let duplicateGradedCount = 0;
    const sampleIssues = [];

    for (const bot of entries) {
      const dbAtt = attemptMap.get(bot.attemptId);
      if (!dbAtt) {
        missingAttempts++;
        if (sampleIssues.length < 10) {
          sampleIssues.push({ login: bot.login, attemptId: bot.attemptId, issue: 'ATTEMPT_MISSING_IN_DB' });
        }
        continue;
      }

      const expectedAnswers = bot.expectedAnswers || {};
      const qids = Object.keys(expectedAnswers);
      expectedSavedTotal += qids.length;

      for (const qid of qids) {
        const exp = expectedAnswers[qid];
        const dbAns = answerMap.get(`${bot.attemptId}:${qid}`);
        if (!dbAns) {
          lostAnswers++;
          if (sampleIssues.length < 10) {
            sampleIssues.push({ login: bot.login, attemptId: bot.attemptId, questionId: qid, issue: 'LOST_SAVED_ANSWER' });
          }
          continue;
        }

        const dbSeq = Number(dbAns.last_seq);
        const dbOpts = dbAns.answer_value?.optionIds || [];
        const seqOk = dbSeq === Number(exp.seq);
        const valOk = sameSortedArray(dbOpts, exp.optionIds || []);
        const flagOk = Boolean(dbAns.flagged) === Boolean(exp.flagged);

        if (!seqOk) seqMismatches++;
        if (!valOk) valueMismatches++;
        if (!flagOk) flagMismatches++;

        if (seqOk && valOk && flagOk) {
          verifiedSavedExact++;
        } else if (sampleIssues.length < 10) {
          sampleIssues.push({
            login: bot.login,
            questionId: qid,
            issue: 'ANSWER_MISMATCH',
            expected: exp,
            actual: { seq: dbSeq, optionIds: dbOpts, flagged: Boolean(dbAns.flagged) },
          });
        }
      }

      const isFinalizedInDb = dbAtt.status === 'SUBMITTED' || dbAtt.status === 'AUTO_SUBMITTED';
      if (bot.submittedOk || (opts.waitAutoSubmitSec > 0 && isFinalizedInDb)) {
        if (!isFinalizedInDb || dbAtt.score == null) {
          ungradedSubmitted++;
        } else {
          if (bot.score != null && Math.abs(Number(dbAtt.score) - Number(bot.score)) > 0.01) {
            scoreMismatches++;
          }
          if (Number(dbAtt.answered_count) !== qids.length) {
            answeredCountMismatches++;
          }
        }
      }

      const submitEvents = auditMap.get(bot.attemptId) || 0;
      if (submitEvents > 1) {
        duplicateGradedCount++;
      }
    }

    const integrityOk =
      missingAttempts === 0
      && lostAnswers === 0
      && valueMismatches === 0
      && seqMismatches === 0
      && flagMismatches === 0
      && ungradedSubmitted === 0
      && scoreMismatches === 0
      && answeredCountMismatches === 0
      && duplicateGradedCount === 0;

    console.log(JSON.stringify({
      ok: integrityOk,
      checkedAttempts: entries.length,
      dbAttemptsFound: attemptRows.length,
      expectedSavedAnswers: expectedSavedTotal,
      dbAnswerRowsFound: answerRows.length,
      verifiedSavedExact,
      lostAnswers,
      valueMismatches,
      seqMismatches,
      flagMismatches,
      ungradedSubmitted,
      scoreMismatches,
      answeredCountMismatches,
      duplicateGradedCount,
      autoSubmit: autoSubmitStats,
      sampleIssues,
    }));
  } finally {
    await pool.end();
  }
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, error: err.message || String(err) }));
  process.exit(1);
});

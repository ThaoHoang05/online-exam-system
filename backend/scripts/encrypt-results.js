'use strict';
/*
 * Mã hóa các kết quả thi còn lưu rõ: bài chấm trước khi có mã hóa, bài mẫu của database/seed/run_seed.js.
 * Xóa luôn điểm lưu rõ trong log nộp bài cũ. Chạy lại nhiều lần không sao.
 *
 *   node --env-file=.env backend/scripts/encrypt-results.js
 */
const { createPool, inTransaction } = require('../db');
const { sealResult, openResult, checkResultKey } = require('../result-crypto');

async function encryptResults(pool) {
  await checkResultKey(pool);
  return inTransaction(pool, async (tx) => {
    const { rows } = await tx.query(
      `SELECT id, correct_count, score, passed FROM attempts
       WHERE kind = 'EXAM' AND result_enc IS NULL AND score IS NOT NULL ORDER BY id FOR UPDATE`);
    for (const row of rows) {
      await tx.query(
        `UPDATE attempts SET result_enc = $2, result_iv = $3, result_tag = $4, key_version = $5,
                correct_count = NULL, score = NULL, passed = NULL WHERE id = $1`,
        [row.id, ...sealResult(row.id, openResult(row.id, row))]);
    }
    const { rowCount: logs } = await tx.query(
      `UPDATE audit_logs SET details = details - '{score,passed,correctCount}'::text[]
       WHERE action IN ('exam.submit', 'exam.auto_submit') AND details ?| '{score,passed,correctCount}'::text[]`);
    return { results: rows.length, logs };
  });
}

module.exports = { encryptResults };

if (require.main === module) {
  const pool = createPool();
  encryptResults(pool)
    .then(({ results, logs }) => console.log(`encrypted ${results} exam results, cleaned ${logs} log rows`))
    .catch((e) => { console.error('encrypting results failed:', e.message || e.code); process.exitCode = 1; })
    .finally(() => pool.end());
}

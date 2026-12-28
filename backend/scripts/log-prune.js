'use strict';
/*
 * Xóa log cũ hơn N ngày. FR-41 đòi giữ ít nhất 90 ngày nên N < 90 bị từ chối.
 *
 *   node --env-file=.env backend/scripts/log-prune.js --days 180
 */
const { createPool } = require('../db');

const MIN_DAYS = 90;
const k = process.argv.indexOf('--days');
const text = k >= 0 ? process.argv[k + 1] : '';
const days = /^\d{1,5}$/.test(text) ? Number(text) : 0;

if (days < MIN_DAYS) {
  console.error(`--days must be a whole number, at least ${MIN_DAYS}`);
  process.exitCode = 1;
} else {
  const pool = createPool();
  pool.query('DELETE FROM audit_logs WHERE occurred_at < now() - make_interval(days => $1)', [days])
    .then(({ rowCount }) => console.log(`deleted ${rowCount} log rows older than ${days} days`))
    .catch((e) => { console.error('log prune failed:', e.message || e.code); process.exitCode = 1; })
    .finally(() => pool.end());
}

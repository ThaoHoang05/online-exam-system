'use strict';
/*
 * Chạy các file database/migrations/*.sql chưa chạy, theo thứ tự tên. Chạy lại nhiều lần không sao.
 *
 *   node --env-file=.env backend/scripts/migrate.js
 *   ... migrate.js --baseline 007_auth.sql    CSDL đã được tạo bằng tay: đánh dấu các file tới 007 là đã chạy
 */
const fs = require('node:fs');
const path = require('node:path');
const { createPool, inTransaction } = require('../db');

const DIR = path.join(__dirname, '..', '..', 'database', 'migrations');

/** Trả danh sách file vừa chạy. Mỗi file một transaction, ghi tên vào schema_migrations. */
async function migrate(pool, { baseline, log = () => {}, dir = DIR } = {}) {
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.sql')).sort();
  if (baseline && !files.includes(baseline)) throw new Error(`--baseline: ${baseline} is not in ${dir}`);

  const done = [];
  for (const file of files) {
    const ran = await inTransaction(pool, async (tx) => {
      // Hai người chạy cùng lúc thì người sau chờ, rồi thấy file đã chạy
      await tx.query(`SELECT pg_advisory_xact_lock(hashtext('schema_migrations'))`);
      await tx.query(`CREATE TABLE IF NOT EXISTS public.schema_migrations (
                        filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
      const { rowCount } = await tx.query('SELECT 1 FROM public.schema_migrations WHERE filename = $1', [file]);
      if (rowCount > 0) return false;

      if (!baseline || file > baseline) {
        const { rows: [{ untracked }] } = await tx.query(
          `SELECT to_regclass('public.users') IS NOT NULL
              AND NOT EXISTS (SELECT 1 FROM public.schema_migrations) AS untracked`);
        if (untracked) {
          throw new Error('this database was created by hand, so it is not known which files were applied. '
            + 'If it is up to date with 007_auth.sql, run again with: --baseline 007_auth.sql');
        }
        await tx.query(fs.readFileSync(path.join(dir, file), 'utf8')).catch((e) => { throw new Error(`${file}: ${e.message}`); });
      }
      await tx.query('INSERT INTO public.schema_migrations (filename) VALUES ($1)', [file]);
      return true;
    });
    if (!ran) continue;
    done.push(file);
    log(baseline && file <= baseline ? `marked  ${file}` : `applied ${file}`);
  }
  log(done.length ? `${done.length} migration(s) done` : 'nothing to do, database is up to date');
  return done;
}

module.exports = { migrate };

if (require.main === module) {
  const k = process.argv.indexOf('--baseline');
  const pool = createPool();
  (async () => {
    if (k >= 0 && !process.argv[k + 1]) throw new Error('--baseline needs a file name');
    await migrate(pool, { baseline: k >= 0 ? process.argv[k + 1] : undefined, log: console.log });
  })()
    .catch((e) => { console.error('migrate failed:', e.message || e.code); process.exitCode = 1; })
    .finally(() => pool.end());
}

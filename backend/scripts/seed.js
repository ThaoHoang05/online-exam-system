'use strict';
/*
 * Tạo ADMIN đầu tiên và vài thí sinh mẫu. Chạy lại không tạo thêm và không đổi mật khẩu đã có.
 *
 *   node --env-file=.env backend/scripts/seed.js
 */
const bcrypt = require('bcrypt');
const { createPool, inTransaction } = require('../db');

const BCRYPT_COST = 10;
const DEMO_STUDENTS = 5;

async function seed(pool, { adminLogin, adminPassword, demoPassword, log = () => {} }) {
  await inTransaction(pool, async (tx) => {
    await tx.query(`SELECT pg_advisory_xact_lock(hashtext('seed'))`);

    const { rowCount: admins } = await tx.query(`SELECT 1 FROM users WHERE role = 'ADMIN'`);
    if (admins > 0) {
      log('admin: already exists, unchanged');
    } else {
      if (!adminLogin || !adminPassword) throw new Error('ADMIN_LOGIN and ADMIN_PASSWORD must be set');
      await tx.query(`INSERT INTO users (login_name, display_name, password_hash, role) VALUES ($1, 'Administrator', $2, 'ADMIN')`,
        [adminLogin, await bcrypt.hash(adminPassword, BCRYPT_COST)]);
      log(`admin: created "${adminLogin}"`);
    }

    if (!demoPassword) return log('demo students: skipped, DEMO_PASSWORD is not set');
    const hash = await bcrypt.hash(demoPassword, BCRYPT_COST);
    let created = 0;
    for (let k = 1; k <= DEMO_STUDENTS; k++) {
      const n = String(k).padStart(2, '0');
      const { rowCount } = await tx.query(
        `INSERT INTO users (login_name, display_name, student_no, password_hash, role, must_change_password)
         VALUES ($1, $2, $3, $4, 'STUDENT', true) ON CONFLICT DO NOTHING`,
        [`sv${n}`, `Sinh viên mẫu ${n}`, `DEMO${n}`, hash]);
      created += rowCount;
    }
    log(`demo students: ${created} created, ${DEMO_STUDENTS - created} already exist`);
  });
}

module.exports = { seed };

if (require.main === module) {
  const { ADMIN_LOGIN, ADMIN_PASSWORD, DEMO_PASSWORD } = process.env;
  const pool = createPool();
  seed(pool, { adminLogin: ADMIN_LOGIN, adminPassword: ADMIN_PASSWORD, demoPassword: DEMO_PASSWORD, log: console.log })
    .catch((e) => { console.error('seed failed:', e.message || e.code); process.exitCode = 1; })
    .finally(() => pool.end());
}

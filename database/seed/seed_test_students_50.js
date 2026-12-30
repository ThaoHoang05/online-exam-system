'use strict';
/**
 * Seed 50 test students with MSSV 20230250..20230299 (logins: sv250..sv299).
 * Matches `load_bot.py --prefix sv --start 250 --bots 50` and existing sv001..sv200 convention.
 *
 * Usage (from repo root):
 *   node --env-file=backend/.env database/seed/seed_test_students_50.js
 *
 * Password: process.env.DEMO_PASSWORD || 'ExamDemo123'
 */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'ExamDemo123';

// Ordinary Vietnamese name pools (strictly excluding team member names).
const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh',
  'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ',
  'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Mai',
];
const MIDDLE_MALE = ['Minh', 'Quốc', 'Đức', 'Gia', 'Tuấn', 'Quang', 'Hải', 'Nhật', 'Trung', 'Tiến'];
const FIRST_MALE = ['Huy', 'Kiệt', 'Minh', 'Đăng', 'Khôi', 'Nam', 'Bảo', 'Dũng', 'Đạt', 'Tùng', 'Quân', 'Kiên', 'Nghĩa', 'Long', 'Phúc'];
const MIDDLE_FEMALE = ['Minh', 'Gia', 'Khánh', 'Mai', 'Ngọc', 'Phương', 'Bảo', 'Thùy', 'Thu', 'Hải', 'Lan', 'Hoài'];
const FIRST_FEMALE = ['Anh', 'Hân', 'Vy', 'Linh', 'Hà', 'Chi', 'Trâm', 'Dương', 'Trang', 'Yến', 'Duyên', 'Nhung', 'An', 'Quỳnh', 'Châu'];

function slugifyName(fullName) {
  const parts = fullName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/);
  const last = parts[parts.length - 1] || 'sv';
  const initials = parts.slice(0, -1).map((p) => p[0] || '').join('');
  return `${last}.${initials}`;
}

function buildTestStudents() {
  const students = [];
  for (let i = 0; i < 50; i++) {
    const seqNum = 250 + i; // 250..299
    const mssv = String(20230250 + i); // 20230250..20230299
    const loginName = `sv${seqNum}`; // sv250..sv299
    const isFemale = i % 2 === 1;
    const ho = LAST_NAMES[(i * 5 + 3) % LAST_NAMES.length];
    const dem = isFemale
      ? MIDDLE_FEMALE[(i * 3 + 1) % MIDDLE_FEMALE.length]
      : MIDDLE_MALE[(i * 3 + 2) % MIDDLE_MALE.length];
    const ten = isFemale
      ? FIRST_FEMALE[(i * 7 + 4) % FIRST_FEMALE.length]
      : FIRST_MALE[(i * 7 + 1) % FIRST_MALE.length];
    const fullName = `${ho} ${dem} ${ten}`;
    const email = `${slugifyName(fullName)}${mssv.slice(2)}@sis.hust.edu.vn`;
    students.push({
      stt: i + 1,
      loginName,
      password: DEMO_PASSWORD,
      fullName,
      studentCode: mssv,
      email,
    });
  }
  return students;
}

function exportCsvFiles(students) {
  const esc = (v) => `"${String(v ?? '').replaceAll('"', '""')}"`;
  const rosterPath = path.join(__dirname, 'test_students_20230250_20230299.csv');
  const accountsPath = path.join(__dirname, 'test_accounts_20230250_20230299.csv');

  const rosterCsv =
    '\uFEFFTên,MSSV,Email\n' +
    students.map((s) => [s.fullName, s.studentCode, s.email].map(esc).join(',')).join('\n') +
    '\n';
  const accountsCsv =
    '\uFEFFSTT,Tài khoản,Mật khẩu,Họ và tên,MSSV,Email\n' +
    students.map((s) => [s.stt, s.loginName, s.password, s.fullName, s.studentCode, s.email].map(esc).join(',')).join('\n') +
    '\n';

  fs.writeFileSync(rosterPath, rosterCsv, 'utf8');
  fs.writeFileSync(accountsPath, accountsCsv, 'utf8');
  console.log(`Exported roster CSV   -> ${rosterPath}`);
  console.log(`Exported accounts CSV -> ${accountsPath}`);
}

async function main() {
  const students = buildTestStudents();
  exportCsvFiles(students);

  if (process.argv.includes('--export-only')) {
    return;
  }

  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Run: node --env-file=backend/.env database/seed/seed_test_students_50.js');
    process.exit(1);
  }

  const backendRequire = createRequire(path.join(__dirname, '..', '..', 'backend', 'package.json'));
  const { Pool } = backendRequire('pg');
  let bcrypt;
  try {
    bcrypt = backendRequire('bcrypt');
  } catch {
    bcrypt = null;
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    let demoHash;
    if (bcrypt) {
      demoHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    } else {
      const { rows } = await client.query(`SELECT crypt($1, gen_salt('bf', 10)) AS h`, [DEMO_PASSWORD]);
      demoHash = rows[0].h;
    }

    for (const st of students) {
      await client.query(
        `INSERT INTO public.users (login_name, display_name, email, student_no, password_hash, role, status, must_change_password)
         VALUES ($1, $2, $3, $4, $5, 'STUDENT', 'ACTIVE', false)
         ON CONFLICT ((lower(login_name))) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               email = EXCLUDED.email,
               student_no = EXCLUDED.student_no,
               password_hash = EXCLUDED.password_hash,
               status = 'ACTIVE',
               must_change_password = false,
               failed_login_count = 0,
               first_failed_at = NULL,
               locked_until = NULL`,
        [st.loginName, st.fullName, st.email, st.studentCode, demoHash]
      );
    }

    await client.query('COMMIT');
    console.log(`Seeded ${students.length} test students (sv250..sv299, MSSV 20230250..20230299).`);
    console.log(`Password: ${DEMO_PASSWORD}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { buildTestStudents, DEMO_PASSWORD };

'use strict';
// Kiểm thử CV-09: migrate, seed, và backend từ chối chạy khi CSDL hỏng
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const bcrypt = require('bcrypt');
const { Pool } = require('pg');
const { migrate } = require('../scripts/migrate');
const { seed } = require('../scripts/seed');
const { sealResult } = require('../result-crypto');

const skip = process.env.DATABASE_URL ? false : 'chua dat DATABASE_URL';

function startBackend(url, env = {}) {
  const sock = path.join(os.tmpdir(), `exam-nodb-${process.pid}.sock`);
  const r = spawnSync(process.execPath, [path.join(__dirname, '..', 'backend.js'), '--socket', sock],
    { env: { ...process.env, DATABASE_URL: url, EXAM_TEST: '', ...env }, encoding: 'utf8', timeout: 8000 });
  assert.ok(!fs.existsSync(sock));
  return r;
}

test('migrate va seed', { skip }, async (t) => {
  const admin = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
  const made = [];
  const tempDb = async (suffix) => {
    const name = `exam_test_${process.pid}_${suffix}`;
    const url = new URL(process.env.DATABASE_URL);
    url.pathname = `/${name}`;
    await admin.query(`CREATE DATABASE ${name}`);
    const pool = new Pool({ connectionString: url.href });
    made.push({ name, pool });
    return { pool, url: url.href };
  };
  t.after(async () => {
    for (const { name, pool } of made) { await pool.end(); await admin.query(`DROP DATABASE ${name}`); }
    await admin.end();
  });
  const { pool, url } = await tempDb('a');
  const names = async () => (await pool.query('SELECT filename FROM schema_migrations ORDER BY 1')).rows.map((r) => r.filename);

  await t.test('CSDL trong: backend bao thieu bang roi thoat', () => {
    const r = startBackend(url);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /Tables are missing/);
  });

  await t.test('hai nguoi migrate cung luc: moi file chay dung mot lan; chay lai khong lam gi', async () => {
    const [a, b] = await Promise.all([migrate(pool), migrate(pool)]);
    assert.deepEqual([...a, ...b].sort(), await names());
    assert.deepEqual(await migrate(pool), []);
    const { rows } = await pool.query(`SELECT schemaname s, count(*)::int n FROM pg_tables WHERE schemaname IN ('public', 'private') GROUP BY 1 ORDER BY 1`);
    assert.deepEqual(rows, [{ s: 'public', n: 12 }]);   // 11 bảng + schema_migrations
  });

  await t.test('CSDL con schema cu: tu choi, khong mat du lieu; chay 000 roi migrate thi duoc bo moi', async () => {
    const { pool: old } = await tempDb('b');
    await old.query(`CREATE TABLE users (id int); INSERT INTO users VALUES (1); CREATE TABLE question_versions (id int);
      CREATE TABLE schema_migrations (filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO schema_migrations (filename) VALUES ('001_identity_and_catalog.sql'), ('007_auth.sql')`);
    await assert.rejects(migrate(old), /old 21-table schema/);
    await assert.rejects(migrate(old, { baseline: '004_audit_and_security.sql' }), /old 21-table schema/);
    assert.equal((await old.query('SELECT * FROM users')).rowCount, 1);
    await old.query(fs.readFileSync(path.join(__dirname, '..', '..', 'database', 'new_migrations', '000_drop_old_schema.sql'), 'utf8'));
    assert.deepEqual(await migrate(old), await names());
    assert.deepEqual(await migrate(old), []);
  });

  await t.test('file loi: rollback ca file, sua xong chay lai duoc', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'exam-mig-'));
    try {
      const file = path.join(dir, '900_x.sql');
      fs.writeFileSync(file, 'CREATE TABLE x (id int); SELECT khong_co();');
      await assert.rejects(migrate(pool, { dir }), /900_x\.sql: .*khong_co/);
      fs.writeFileSync(file, 'CREATE TABLE x (id int);');
      assert.deepEqual(await migrate(pool, { dir }), ['900_x.sql']);
    } finally {
      fs.rmSync(dir, { recursive: true });
    }
  });

  await t.test('CSDL tao bang tay: tu choi doan, --baseline thi danh dau', async () => {
    await pool.query('DELETE FROM schema_migrations');
    await assert.rejects(migrate(pool), /--baseline/);
    await assert.rejects(migrate(pool, { baseline: '004' }), /is not in/);
    const logs = [];
    await migrate(pool, { baseline: '004_audit_and_security.sql', log: (line) => logs.push(line) });
    assert.ok(logs.includes('marked  004_audit_and_security.sql'));
    assert.ok(logs.includes('applied 006_catalog_and_question_version.sql'), 'file sau baseline phai duoc chay');
    assert.deepEqual(await migrate(pool), []);
  });

  await t.test('seed hai lan: dung 1 admin, 5 thi sinh, khong doi mat khau', async () => {
    await assert.rejects(seed(pool, { adminLogin: 'admin' }), /ADMIN_PASSWORD/);
    await seed(pool, { adminLogin: 'admin', adminPassword: 'matkhau1', demoPassword: 'banDau123' });
    await seed(pool, { adminLogin: 'admin2', adminPassword: 'khac', demoPassword: 'khac' });
    const { rows } = await pool.query('SELECT * FROM users ORDER BY login_name');
    assert.deepEqual(rows.map((u) => u.login_name), ['admin', 'sv01', 'sv02', 'sv03', 'sv04', 'sv05']);
    assert.ok(rows.every((u) => u.password_hash.startsWith('$2')));
    assert.ok(await bcrypt.compare('matkhau1', rows[0].password_hash));
    assert.ok(await bcrypt.compare('banDau123', rows[1].password_hash));
    assert.deepEqual(rows.map((u) => u.must_change_password), [false, true, true, true, true, true]);
  });

  await t.test('RESULT_KEY thieu, hoac khac khoa da ma hoa du lieu: backend bao loi roi thoat', async () => {
    process.env.RESULT_KEY = 'ab'.repeat(32);
    const { rows: [a] } = await pool.query(
      `INSERT INTO attempts (kind, user_id, status) SELECT 'PRACTICE', id, 'SUBMITTED' FROM users LIMIT 1 RETURNING id`);
    await pool.query('UPDATE attempts SET result_enc = $2, result_iv = $3, result_tag = $4, key_version = $5 WHERE id = $1',
      [a.id, ...sealResult(a.id, { correctCount: 1, score: 5, passed: true })]);
    for (const [key, message] of [['', /must be 64 hex/], ['cd'.repeat(32), /is not the key that encrypted/]]) {
      const r = startBackend(url, { RESULT_KEY: key });
      assert.equal(r.status, 1);
      assert.match(r.stderr, message);
    }
  });

  await t.test('khong noi duoc CSDL: backend bao loi va thoat, khong lo mat khau', () => {
    const r = startBackend('postgres://exam:matkhaubimat@127.0.0.1:1/exam');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /cannot use the database.*ECONNREFUSED/);
    assert.ok(!(r.stderr + r.stdout).includes('matkhaubimat'));
  });
});

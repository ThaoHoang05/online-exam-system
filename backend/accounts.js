'use strict';
/*
 * Quản lý tài khoản (FR-08) và nhập danh sách sinh viên (FR-02). Chỉ ADMIN.
 * Mật khẩu tạm chỉ có trong câu trả lời: không ghi DB, log hay audit.
 */
const crypto = require('node:crypto');
const os = require('node:os');
const bcrypt = require('bcrypt');
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { audit } = require('./audit');
const { parseCsv } = require('./csv');
const { isStrongPassword, BCRYPT_COST } = require('./auth');
const { register } = require('./auth/registry');
const { assertUuid } = require('./auth/scope');

const PAGE_SIZE = 20;
const MAX_IMPORT_ROWS = 1000;
const CSV_HEADER = 'login_name,display_name,student_no,email';
const ROLES = ['ADMIN', 'TEACHER', 'STUDENT'];
const STATUSES = ['ACTIVE', 'PENDING', 'LOCKED', 'DISABLED'];
const FIELD_BY_CONSTRAINT = {
  users_login_name_ci_uq: 'loginName', users_email_ci_uq: 'email', users_student_no_uq: 'studentNo',
};
// Chừa một luồng để người khác vẫn đăng nhập được trong lúc nhập danh sách
const HASH_WORKERS = Math.max(1, Number(process.env.UV_THREADPOOL_SIZE || os.availableParallelism()) - 1);

const badRequest = (extra) => new RequestError('BAD_REQUEST', extra);
const userEntity = (id) => ({ entityType: 'user', entityId: id });

const USER_COLUMNS = `id, login_name, display_name, student_no, email, role, status, must_change_password, created_at,
  CASE WHEN locked_until > now() THEN locked_until END AS locked_until`;
const describe = (u) => ({
  id: u.id, loginName: u.login_name, displayName: u.display_name, studentNo: u.student_no, email: u.email,
  role: u.role, status: u.status, lockedUntil: u.locked_until, mustChangePassword: u.must_change_password, createdAt: u.created_at,
});

/* ---------- Kiểm tra dữ liệu ---------- */

/** Chuẩn hóa một người. Trả { value, errors: [{ field, code }] }. */
function checkPerson(raw, { needStudentNo }) {
  const errors = [];
  const text = (field, required, isValid) => {
    const v = raw[field] ?? '';
    const s = typeof v === 'string' ? v.trim() : '\0';
    if (s === '') {
      if (required) errors.push({ field, code: 'REQUIRED' });
      return null;
    }
    if (/\p{Cc}/u.test(s) || !isValid(s)) errors.push({ field, code: 'INVALID' });
    return s;
  };
  const value = {
    loginName: text('loginName', true, (s) => /^[a-z0-9._]{3,32}$/i.test(s))?.toLowerCase(),
    displayName: text('displayName', true, (s) => [...s].length <= 100),
    studentNo: needStudentNo ? text('studentNo', true, (s) => s.length <= 32) : null,
    email: text('email', false, (s) => s.length <= 254 && /^[^\s@,;<>"]+@[^\s@,;<>".]+(\.[^\s@,;<>".]+)+$/.test(s)),
  };
  return { value, errors };
}

function tempPassword() {
  const chars = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';   // bỏ 0 O 1 l I i o dễ nhầm
  for (;;) {
    const pw = Array.from({ length: 10 }, () => chars[crypto.randomInt(chars.length)]).join('');
    if (isStrongPassword(pw)) return pw;   // có cả chữ và số
  }
}

/* ---------- Danh sách ---------- */

async function list(ctx, body) {
  const { q = '', role = null, status = null, page = 1 } = body ?? {};
  if (typeof q !== 'string' || q.length > 100 || q.includes('\0') || !Number.isInteger(page) || page < 1 || page > 1e6
    || (role !== null && !ROLES.includes(role)) || (status !== null && !STATUSES.includes(status))) throw badRequest();
  const pattern = `%${q.trim().replace(/[\\%_]/g, '\\$&')}%`;
  const where = `($1 = '%%' OR login_name ILIKE $1 OR display_name ILIKE $1 OR student_no ILIKE $1 OR email ILIKE $1)
    AND ($2::text IS NULL OR role = $2) AND ($3::text IS NULL OR status = $3)`;
  const { rows: [{ total }] } = await ctx.db.query(`SELECT count(*)::int AS total FROM users WHERE ${where}`, [pattern, role, status]);
  // Cả lô nhập cùng lúc có chung created_at, nên cần thêm login_name để các trang không lẫn nhau
  const { rows } = await ctx.db.query(
    `SELECT ${USER_COLUMNS} FROM users WHERE ${where} ORDER BY created_at DESC, login_name LIMIT ${PAGE_SIZE} OFFSET $4`,
    [pattern, role, status, (page - 1) * PAGE_SIZE]);
  return { items: rows.map(describe), total };
}

/* ---------- Tạo giảng viên, đặt lại mật khẩu ---------- */

async function createTeacher(ctx, body) {
  const { value: p, errors } = checkPerson(body ?? {}, { needStudentNo: false });
  if (errors.length) throw badRequest({ errors });
  const password = tempPassword();
  let user;
  try {
    ({ rows: [user] } = await ctx.db.query(
      `INSERT INTO users (login_name, display_name, email, password_hash, role, must_change_password, created_by)
       VALUES ($1, $2, $3, $4, 'TEACHER', true, $5) RETURNING ${USER_COLUMNS}`,
      [p.loginName, p.displayName, p.email, await bcrypt.hash(password, BCRYPT_COST), ctx.user.id]));
  } catch (e) {
    if (e.code === '23505') throw new RequestError('DUPLICATE', { field: FIELD_BY_CONSTRAINT[e.constraint] });
    throw e;
  }
  await audit(ctx, 'account.create', { ...userEntity(user.id), details: { loginName: user.login_name, role: user.role } });
  return { user: describe(user), tempPassword: password };
}

async function resetPassword(ctx, body) {
  assertUuid(body?.userId);
  const password = tempPassword();
  const hash = await bcrypt.hash(password, BCRYPT_COST);
  const revoked = await ctx.transaction(async (tx) => {
    const { rowCount } = await tx.query(
      `UPDATE users SET password_hash = $2, must_change_password = true, password_changed_at = clock_timestamp(),
              failed_login_count = 0, first_failed_at = NULL, locked_until = NULL, updated_at = clock_timestamp()
       WHERE id = $1`, [body.userId, hash]);
    if (rowCount === 0) throw new RequestError('NOT_FOUND');
    return ctx.revokeIn(tx, body.userId, 'PASSWORD_RESET');
  });
  await audit(ctx, 'account.reset_password', userEntity(body.userId));
  await ctx.announceRevoked(revoked);
  return { tempPassword: password };
}

/* ---------- Đổi vai trò, khóa, mở khóa, xóa ---------- */

const set = async (tx, id, assignments, ...args) =>
  (await tx.query(`UPDATE users SET ${assignments}, updated_at = now() WHERE id = $1 RETURNING ${USER_COLUMNS}`, [id, ...args])).rows[0];

// apply() chạy khi đang giữ khóa dòng users. Sửa DB trước, thu hồi phiên sau cùng: revokeIn đổi cả bộ nhớ,
// không hoàn lại được nếu câu SQL sau nó bị lỗi.
const OPS = {
  setRole: {
    action: 'account.set_role',
    details: (before, after) => ({ from: before.role, to: after.role }),
    async apply(ctx, tx, { id }, role) {
      const after = await set(tx, id, 'role = $2', role);
      return { after, revoked: await ctx.revokeIn(tx, id, 'ROLE_CHANGED') };
    },
  },
  lock: {
    action: 'account.lock',
    async apply(ctx, tx, { id }) {
      const after = await set(tx, id, `status = 'LOCKED', locked_at = now()`);
      return { after, revoked: await ctx.revokeIn(tx, id, 'ACCOUNT_LOCKED') };
    },
  },
  // Cũng là lệnh duyệt giảng viên đang PENDING
  unlock: {
    action: 'account.unlock',
    apply: async (ctx, tx, { id }) => ({
      after: await set(tx, id, `status = 'ACTIVE', locked_at = NULL, locked_until = NULL, failed_login_count = 0, first_failed_at = NULL`),
    }),
  },
  delete: {
    action: 'account.delete',
    // Xóa xong thì các dòng log cũ của người này không còn trỏ tới tên, nên giữ tên ở đây
    details: (before) => ({ loginName: before.login_name, role: before.role }),
    async apply(ctx, tx, user) {
      try {
        await tx.query('DELETE FROM user_sessions WHERE user_id = $1', [user.id]);
        await tx.query('DELETE FROM users WHERE id = $1', [user.id]);
      } catch (e) {
        // Khóa ngoại RESTRICT: PostgreSQL 18 báo 23001, các bản trước báo 23503
        if (e.code === '23503' || e.code === '23001') throw new RequestError('HAS_HISTORY');
        throw e;
      }
      return { after: user, revoked: await ctx.revokeIn(tx, user.id, 'ACCOUNT_DELETED') };
    },
  },
};

async function update(ctx, body) {
  const { userId, op, role } = body ?? {};
  assertUuid(userId);
  if (typeof op !== 'string' || !Object.hasOwn(OPS, op) || (op === 'setRole' && !ROLES.includes(role))) throw badRequest();
  const { action, details = () => ({}), apply } = OPS[op];

  const { before, after, revoked } = await ctx.transaction(async (tx) => {
    // Khóa mọi admin, theo cùng một thứ tự: hai admin hạ quyền nhau cùng lúc thì người sau phải chờ rồi đếm lại
    const removes = op === 'lock' || op === 'delete' || (op === 'setRole' && role !== 'ADMIN');
    const admins = removes
      ? (await tx.query(`SELECT id FROM users WHERE role = 'ADMIN' AND status = 'ACTIVE' ORDER BY id FOR UPDATE`)).rows : [];
    const { rows: [user] } = await tx.query(`SELECT ${USER_COLUMNS} FROM users WHERE id = $1 FOR UPDATE`, [userId]);
    if (!user) throw new RequestError('NOT_FOUND');
    if (op === 'setRole' && user.role === role) return { after: user };   // không đổi gì: đừng đẩy người ta ra
    if (admins.length === 1 && admins[0].id === userId) throw new RequestError('LAST_ADMIN');
    if (removes && userId === ctx.user.id) throw new RequestError('SELF_ACTION');
    return { before: user, ...await apply(ctx, tx, user, role) };
  });
  if (before) await audit(ctx, action, { ...userEntity(userId), details: details(before, after) });
  if (revoked) await ctx.announceRevoked(revoked);
  return { user: describe(after) };
}

/* ---------- Nhập danh sách sinh viên ---------- */

function readStudents(csv) {
  if (typeof csv !== 'string') throw badRequest();
  const rows = parseCsv(csv);
  if (!rows) throw badRequest({ reason: 'UNCLOSED_QUOTE' });
  if (rows.shift()?.cells.join().toLowerCase() !== CSV_HEADER) throw badRequest({ reason: 'BAD_HEADER', expected: CSV_HEADER });
  if (rows.length > MAX_IMPORT_ROWS) throw new RequestError('IMPORT_TOO_LARGE', { max: MAX_IMPORT_ROWS });

  const firstLine = { loginName: new Map(), studentNo: new Map(), email: new Map() };
  return rows.map(({ line, cells: [loginName, displayName, studentNo, email, ...extra] }) => {
    const { value, errors } = checkPerson({ loginName, displayName, studentNo, email }, { needStudentNo: true });
    if (extra.some((c) => c !== '')) errors.push({ field: null, code: 'TOO_MANY_COLUMNS' });
    for (const [field, seen] of Object.entries(firstLine)) {
      const v = value[field]?.toLowerCase();
      if (!v) continue;
      if (seen.has(v)) errors.push({ field, code: 'DUPLICATE_IN_FILE', line: seen.get(v) });
      else seen.set(v, line);
    }
    return { line, ...value, errors };
  });
}

/** So với tài khoản đã có. Đánh dấu row.exists, hoặc thêm lỗi DUPLICATE vào row.errors. */
async function compareWithDb(db, rows) {
  const column = (f) => rows.map((r) => r[f]?.toLowerCase()).filter(Boolean);
  const { rows: users } = await db.query(
    `SELECT id, lower(login_name) AS "loginName", lower(student_no) AS "studentNo", lower(email) AS email FROM users
     WHERE lower(login_name) = ANY($1) OR lower(student_no) = ANY($2) OR lower(email) = ANY($3)`,
    [column('loginName'), column('studentNo'), column('email')]);
  const by = (f) => new Map(users.map((u) => [u[f], u.id]));
  const owners = { loginName: by('loginName'), studentNo: by('studentNo'), email: by('email') };
  for (const row of rows) {
    const owner = (f) => (row[f] ? owners[f].get(row[f].toLowerCase()) : undefined);
    row.exists = owner('loginName') !== undefined && owner('loginName') === owner('studentNo');
    if (row.exists) continue;
    for (const field of Object.keys(owners)) if (owner(field)) row.errors.push({ field, code: 'DUPLICATE' });
  }
}

async function hashAll(rows) {
  const queue = rows.values();   // các worker dùng chung một iterator
  await Promise.all(Array.from({ length: HASH_WORKERS }, async () => {
    for (const row of queue) {
      row.password = tempPassword();
      row.hash = await bcrypt.hash(row.password, BCRYPT_COST);
    }
  }));
}

async function insertStudents(ctx, rows) {
  const column = (f) => rows.map((r) => r[f]);
  // DO NOTHING: ai đó vừa tạo trùng trong lúc băm thì chỉ hỏng dòng đó
  const { rows: added } = await ctx.db.query(
    `INSERT INTO users (login_name, display_name, student_no, email, password_hash, role, must_change_password, created_by)
     SELECT l, d, s, e, h, 'STUDENT', true, $6
     FROM unnest($1::text[], $2::text[], $3::text[], $4::text[], $5::text[]) AS t (l, d, s, e, h)
     ON CONFLICT DO NOTHING RETURNING login_name`,
    [...['loginName', 'displayName', 'studentNo', 'email', 'hash'].map(column), ctx.user.id]);
  const names = new Set(added.map((r) => r.login_name));
  return rows.filter((r) => names.has(r.loginName));
}

async function importStudents(ctx, body) {
  if (typeof body?.dryRun !== 'boolean') throw badRequest();
  const rows = readStudents(body.csv);
  const isValid = (r) => r.errors.length === 0;
  await compareWithDb(ctx.db, rows.filter(isValid));
  let created = rows.filter((r) => isValid(r) && !r.exists);

  if (!body.dryRun) {
    const wanted = created;
    await hashAll(wanted);
    created = await insertStudents(ctx, wanted);
    const missed = wanted.filter((r) => !created.includes(r));
    if (missed.length) await compareWithDb(ctx.db, missed);
  }
  const reply = {
    created: created.map((r) => ({
      line: r.line, loginName: r.loginName, displayName: r.displayName, studentNo: r.studentNo, email: r.email, tempPassword: r.password,
    })),
    skipped: rows.filter((r) => r.exists).map((r) => ({ line: r.line, loginName: r.loginName, studentNo: r.studentNo })),
    errors: rows.filter((r) => !isValid(r)).map((r) => ({ line: r.line, loginName: r.loginName?.slice(0, 64) ?? null, errors: r.errors })),
  };
  if (!body.dryRun) {
    await audit(ctx, 'account.import', {
      entityType: 'user', details: { created: reply.created.length, skipped: reply.skipped.length, errors: reply.errors.length },
    });
  }
  return reply;
}

for (const [type, handler] of [
  [MSG.ACCOUNT_LIST, list], [MSG.ACCOUNT_CREATE_TEACHER, createTeacher], [MSG.ACCOUNT_IMPORT_STUDENTS, importStudents],
  [MSG.ACCOUNT_UPDATE, update], [MSG.ACCOUNT_RESET_PW, resetPassword],
]) register(type, { action: 'account.manage', handler });

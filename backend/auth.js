'use strict';
/*
 * Đăng nhập, đăng xuất, đổi mật khẩu (CV-13).
 *
 * Mỗi kết nối là một đối tượng conn = { connId, ip, auth, queue }:
 *   auth = null khi chưa đăng nhập, hoặc { userId, sessionId, role, mustChange }
 * conn.auth chỉ được gán khi đang giữ khóa dòng users (SELECT ... FOR UPDATE), nên thứ tự
 * thay đổi trong bộ nhớ luôn khớp thứ tự trong CSDL khi hai máy cùng đăng nhập một tài khoản.
 */
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { MSG } = require('./frame');

const BCRYPT_COST = 10;
const BCRYPT_MAX_BYTES = 72;               // bcrypt bỏ qua phần sau byte 72
const MAX_FAILS = 5;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const SESSION_MS = 30 * 60 * 1000;         // tạm thời; quy tắc gia hạn thuộc CV-14

/** Lỗi nghiệp vụ, gửi về client dạng ERROR {"code": ..., ...extra} */
class AuthError extends Error {
  constructor(code, extra) {
    super(code);
    this.code = code;
    this.extra = extra;
  }
}

function isStrongPassword(pw) {
  return [...pw].length >= 8 && /\p{L}/u.test(pw) && /\d/.test(pw)
    && Buffer.byteLength(pw) <= BCRYPT_MAX_BYTES;
}

/** Bộ đếm sau một lần sai mật khẩu. Các mốc thời gian là Date. */
function afterFailure({ count, firstFailedAt }, now) {
  const inWindow = firstFailedAt !== null && now - firstFailedAt < FAIL_WINDOW_MS;
  const next = inWindow ? count + 1 : 1;
  if (next >= MAX_FAILS) {
    return { count: 0, firstFailedAt: null, lockedUntil: new Date(now.getTime() + LOCK_MS) };
  }
  return { count: next, firstFailedAt: inWindow ? firstFailedAt : now, lockedUntil: null };
}

/** Kết nối này có được gửi loại thông điệp type không? Trả mã lỗi, hoặc null nếu được. */
function gateError(auth, type) {
  if (type === MSG.AUTH_LOGIN && !auth) return null;
  if (!auth) return 'UNAUTHENTICATED';
  if (auth.mustChange && type !== MSG.AUTH_CHANGE_PW && type !== MSG.AUTH_LOGOUT) return 'PASSWORD_CHANGE_REQUIRED';
  return null;
}

const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !v.includes('\0');

/** clients: Map connId -> conn; log: hàm ghi log (không bao giờ nhận mật khẩu hay token) */
function createAuth({ pool, clients, log }) {
  // So với hash giả khi không có user, để thời gian trả lời giống lúc sai mật khẩu
  const dummyHash = bcrypt.hash(crypto.randomBytes(16).toString('hex'), BCRYPT_COST);

  async function inTransaction(fn) {
    const db = await pool.connect();
    let broken;
    try {
      await db.query('BEGIN');
      const result = await fn(db);
      await db.query('COMMIT');
      return result;
    } catch (e) {
      await db.query('ROLLBACK').catch((err) => { broken = err; });
      throw e;
    } finally {
      db.release(broken);
    }
  }

  // clock_timestamp(): giờ hiện tại sau khi đã chờ được khóa, không phải giờ bắt đầu transaction
  const lockUser = async (db, id) =>
    (await db.query('SELECT *, clock_timestamp() AS now FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];

  function unbindUser(userId) {
    for (const c of clients.values()) if (c.auth?.userId === userId) c.auth = null;
  }

  /** Ghi log lỗi không được làm hỏng thao tác chính (FR-40) */
  async function audit(conn, action, result, userId, details = {}) {
    try {
      await pool.query(
        `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, result, client_ip, details)
         VALUES ($1, $2, 'user', $1, $3, $4, $5)`,
        [userId, action, result, conn.ip, details]);
    } catch (e) {
      log('audit log failed:', e.message);
    }
  }

  function assertNotLocked(user) {
    if (user.locked_until > user.now) {
      throw new AuthError('TEMP_LOCKED', { retryAfterSeconds: Math.ceil((user.locked_until - user.now) / 1000) });
    }
  }

  async function login(conn, body) {
    if (!isText(body?.login, 254) || typeof body.password !== 'string') throw new AuthError('BAD_REQUEST');
    let userId = null;
    try {
      const { rows: [user] } = await pool.query(
        `SELECT *, clock_timestamp() AS now FROM users WHERE lower(login_name) = lower($1) OR lower(email) = lower($1)
         ORDER BY lower(login_name) = lower($1) DESC LIMIT 1`, [body.login]);
      if (!user) {
        await bcrypt.compare(body.password, await dummyHash);
        throw new AuthError('INVALID_CREDENTIALS');
      }
      userId = user.id;
      assertNotLocked(user);

      const ok = await bcrypt.compare(body.password, user.password_hash);
      const rehash = ok && bcrypt.getRounds(user.password_hash) !== BCRYPT_COST
        ? await bcrypt.hash(body.password, BCRYPT_COST) : null;
      const reply = await inTransaction((db) => finishLogin(db, conn, user, ok, rehash));
      if (!reply) throw new AuthError('INVALID_CREDENTIALS');
      await audit(conn, 'LOGIN', 'SUCCESS', userId);
      return reply;
    } catch (e) {
      if (e instanceof AuthError) {
        const wrong = e.code === 'INVALID_CREDENTIALS';
        await audit(conn, 'LOGIN', wrong ? 'FAILURE' : 'DENIED', userId, { code: e.code });
      }
      throw e;
    }
  }

  /** Trả nội dung AUTH_LOGIN_OK, hoặc null nếu sai mật khẩu (không throw: bộ đếm phải được COMMIT). */
  async function finishLogin(db, conn, seen, ok, rehash) {
    const user = await lockUser(db, seen.id);
    assertNotLocked(user);     // có thể vừa bị khóa bởi các lần thử song song

    if (!ok) {
      const f = afterFailure({ count: user.failed_login_count, firstFailedAt: user.first_failed_at }, user.now);
      await db.query('UPDATE users SET failed_login_count = $2, first_failed_at = $3, locked_until = $4 WHERE id = $1',
        [user.id, f.count, f.firstFailedAt, f.lockedUntil]);
      return null;
    }
    if (user.status !== 'ACTIVE') throw new AuthError('ACCOUNT_LOCKED');
    // Mật khẩu vừa bị đổi trong lúc so (băm lại cùng mật khẩu thì password_changed_at giữ nguyên)
    if (user.password_changed_at?.getTime() !== seen.password_changed_at?.getTime()) {
      throw new AuthError('INVALID_CREDENTIALS');
    }

    await db.query(
      `UPDATE users SET failed_login_count = 0, first_failed_at = NULL, locked_until = NULL,
              password_hash = COALESCE($2, password_hash) WHERE id = $1`, [user.id, rehash]);
    await revokeSessions(db, user.id, 'NEW_LOGIN');
    if (conn.auth && conn.auth.userId !== user.id) {   // đổi tài khoản trên cùng kết nối, không đăng xuất trước
      await db.query(`UPDATE user_sessions SET revoked_at = clock_timestamp(), revoke_reason = 'NEW_LOGIN'
                      WHERE id = $1 AND revoked_at IS NULL`, [conn.auth.sessionId]);
    }

    const token = crypto.randomBytes(32);
    const expiresAt = new Date(user.now.getTime() + SESSION_MS);
    const { rows: [session] } = await db.query(
      `INSERT INTO user_sessions (user_id, token_hash, created_at, expires_at, client_ip)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [user.id, crypto.createHash('sha256').update(token).digest(), user.now, expiresAt, conn.ip]);

    unbindUser(user.id);
    conn.auth = { userId: user.id, sessionId: session.id, role: user.role, mustChange: user.must_change_password };
    return {
      token: token.toString('hex'),
      user: { id: user.id, loginName: user.login_name, displayName: user.display_name, role: user.role },
      mustChangePassword: user.must_change_password,
      expiresAt: expiresAt.toISOString(),
    };
  }

  const revokeSessions = (db, userId, reason) =>
    db.query('UPDATE user_sessions SET revoked_at = clock_timestamp(), revoke_reason = $2 WHERE user_id = $1 AND revoked_at IS NULL',
      [userId, reason]);

  async function logout(conn) {
    const { userId } = conn.auth;
    await inTransaction(async (db) => {
      await lockUser(db, userId);
      // Máy khác vừa đăng nhập thì phiên này đã bị thu hồi; không được thu hồi nhầm phiên mới
      if (!conn.auth) return;
      await revokeSessions(db, userId, 'LOGOUT');
      conn.auth = null;
    });
    await audit(conn, 'LOGOUT', 'SUCCESS', userId);
    return {};
  }

  async function changePassword(conn, body) {
    if (typeof body?.currentPassword !== 'string' || typeof body.newPassword !== 'string') throw new AuthError('BAD_REQUEST');
    const { userId } = conn.auth;
    try {
      const { rows: [seen] } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
      if (!await bcrypt.compare(body.currentPassword, seen.password_hash)) throw new AuthError('WRONG_CURRENT_PASSWORD');
      if (!isStrongPassword(body.newPassword)) throw new AuthError('WEAK_PASSWORD');
      if (body.newPassword === body.currentPassword) throw new AuthError('SAME_PASSWORD');
      const hash = await bcrypt.hash(body.newPassword, BCRYPT_COST);

      await inTransaction(async (db) => {
        await lockUser(db, userId);
        if (!conn.auth) throw new AuthError('UNAUTHENTICATED');   // phiên bị thu hồi trong lúc băm
        const exam = await db.query(
          `SELECT 1 FROM attempts WHERE user_id = $1 AND kind = 'EXAM' AND status = 'IN_PROGRESS' LIMIT 1`, [userId]);
        if (exam.rowCount > 0) throw new AuthError('IN_EXAM');
        await db.query(
          `UPDATE users SET password_hash = $2, must_change_password = false,
                  password_changed_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = $1`, [userId, hash]);
        await revokeSessions(db, userId, 'PASSWORD_CHANGED');
        unbindUser(userId);
        conn.auth = null;
      });
      await audit(conn, 'CHANGE_PASSWORD', 'SUCCESS', userId);
      return {};
    } catch (e) {
      if (e instanceof AuthError) await audit(conn, 'CHANGE_PASSWORD', 'FAILURE', userId, { code: e.code });
      throw e;
    }
  }

  const HANDLERS = {
    [MSG.AUTH_LOGIN]: [login, MSG.AUTH_LOGIN_OK],
    [MSG.AUTH_LOGOUT]: [logout, MSG.AUTH_LOGOUT_OK],
    [MSG.AUTH_CHANGE_PW]: [changePassword, MSG.AUTH_CHANGE_PW_OK],
  };

  /** Xử lý AUTH_*. reply(type, obj) được gọi đúng một lần. */
  function handle(conn, type, body, reply) {
    const [fn, okType] = HANDLERS[type];
    // Mỗi kết nối làm lần lượt: đăng nhập và đăng xuất gửi liền nhau không được chạy chồng lên nhau
    conn.queue = conn.queue.then(async () => {
      const denied = gateError(conn.auth, type);
      if (denied) return reply(MSG.ERROR, { code: denied });
      try {
        reply(okType, await fn(conn, body));
      } catch (e) {
        if (e instanceof AuthError) return reply(MSG.ERROR, { code: e.code, ...e.extra });
        log('auth request failed:', e.message);
        reply(MSG.ERROR, { code: 'SERVICE_UNAVAILABLE' });
      }
    });
  }

  return { handle, handles: (type) => type in HANDLERS };
}

module.exports = { createAuth, gateError, isStrongPassword, afterFailure };

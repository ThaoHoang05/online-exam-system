'use strict';
/*
 * Đăng nhập, đăng xuất, đổi mật khẩu (CV-13); phiên duy nhất, nối lại, thời hạn phiên (CV-14).
 *
 *   conn    = { connId, ip, auth, expired, closed, queue }   một kết nối TCP, tạo bằng open()
 *   session = { id, userId, role, mustChange, conn, expiresAt, savedAt, inExam }
 *
 * Mỗi user có tối đa một phiên, mỗi phiên gắn với tối đa một kết nối: conn.auth <-> session.conn.
 * Phiên vẫn nằm trong bảng sessions khi mất kết nối, nên hạn trong bộ nhớ luôn đúng dù DB chỉ được
 * ghi mỗi phút. Backend khởi động lại thì nạp phiên từ DB lúc AUTH_RESUME (hạn có thể thiếu <= 60 s).
 *
 * Gắn phiên, thu hồi phiên đều làm khi đang giữ khóa dòng users (SELECT ... FOR UPDATE), nên thứ tự
 * thay đổi trong bộ nhớ luôn khớp thứ tự trong CSDL khi hai máy cùng thao tác một tài khoản.
 */
const crypto = require('node:crypto');
const bcrypt = require('bcrypt');
const { MSG } = require('../frame');
const { RequestError } = require('../errors');
const { inTransaction: runTransaction } = require('../db');
const { audit } = require('../audit');

const BCRYPT_COST = 10;
const BCRYPT_MAX_BYTES = 72;               // bcrypt bỏ qua phần sau byte 72
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const LOCK_MS = 15 * 60 * 1000;
const SAVE_EVERY_MS = 60 * 1000;           // ghi hạn phiên xuống DB tối đa 1 lần mỗi phút cho mỗi phiên

function isStrongPassword(pw) {
  return [...pw].length >= 8 && /\p{L}/u.test(pw) && /\d/.test(pw)
    && Buffer.byteLength(pw) <= BCRYPT_MAX_BYTES;
}

/** Bộ đếm sau một lần sai mật khẩu; sai đủ maxFails lần thì khóa. Các mốc thời gian là Date. */
function afterFailure({ count, firstFailedAt }, now, maxFails) {
  const inWindow = firstFailedAt !== null && now - firstFailedAt < FAIL_WINDOW_MS;
  const next = inWindow ? count + 1 : 1;
  if (next >= maxFails) {
    return { count: 0, firstFailedAt: null, lockedUntil: new Date(now.getTime() + LOCK_MS) };
  }
  return { count: next, firstFailedAt: inWindow ? firstFailedAt : now, lockedUntil: null };
}

/** Kết nối này có được gửi loại thông điệp type không? Trả mã lỗi, hoặc null nếu được. */
function gateError(conn, type) {
  const { auth } = conn;
  if (!auth) {
    if (type === MSG.AUTH_LOGIN || type === MSG.AUTH_RESUME) return null;
    return conn.expired ? 'SESSION_EXPIRED' : 'UNAUTHENTICATED';
  }
  if (auth.mustChange && type !== MSG.AUTH_CHANGE_PW && type !== MSG.AUTH_LOGOUT) return 'PASSWORD_CHANGE_REQUIRED';
  return null;
}

const sha256 = (buf) => crypto.createHash('sha256').update(buf).digest();
const isText = (v, max) => typeof v === 'string' && v.length > 0 && v.length <= max && !v.includes('\0');

/**
 * push(connId, type, obj): đẩy tin xuống một client; getSettings: xem settings.js, đọc lại ở mỗi lần dùng;
 * log: hàm ghi log (không bao giờ nhận mật khẩu hay token).
 */
function createAuth({ pool, push, log, getSettings }) {
  const idleMs = () => getSettings().session_idle_minutes * 60 * 1000;
  const sessions = new Map();   // userId -> session

  // So với hash giả khi không có user, để thời gian trả lời giống lúc sai mật khẩu
  const dummyHash = bcrypt.hash(crypto.randomBytes(16).toString('hex'), BCRYPT_COST);

  const inTransaction = (fn) => runTransaction(pool, fn);

  // clock_timestamp(): giờ hiện tại sau khi đã chờ được khóa, không phải giờ bắt đầu transaction
  const lockUser = async (db, id) =>
    (await db.query('SELECT *, clock_timestamp() AS now FROM users WHERE id = $1 FOR UPDATE', [id])).rows[0];

  const open = (connId, ip) => ({ connId, ip, auth: null, expired: false, closed: false, queue: Promise.resolve() });

  /** Đẩy NOTICE tới máy người này đang dùng; không trực tuyến thì bỏ qua. */
  function notify(userId, body) {
    if (isOnline(userId)) push(sessions.get(userId).conn.connId, MSG.NOTICE, body);
  }

  function isOnline(userId) {
    const session = sessions.get(userId);
    return Boolean(
      session?.conn
      && !session.conn.closed
      && session.conn.auth === session
    );
  }

  /** Mất kết nối: gỡ khỏi phiên nhưng không thu hồi, để client nối lại được */
  function close(conn) {
    conn.closed = true;
    if (conn.auth) conn.auth.conn = null;
    conn.auth = null;
  }

  /** Gắn kết nối vào phiên. Kết nối mới thắng: kết nối cũ (có thể đã chết nửa chừng) bị gỡ ra. */
  function bind(conn, session) {
    if (conn.closed) return;
    if (conn.auth) conn.auth.conn = null;
    if (session.conn) session.conn.auth = null;
    session.conn = conn;
    conn.auth = session;
    conn.expired = false;
  }

  /** Ghi log thao tác của userId trên chính tài khoản đó */
  const auditSelf = (conn, action, userId, result = 'SUCCESS', details = {}) =>
    audit({ db: pool, user: userId && { id: userId }, ip: conn?.ip }, action, { entityType: 'user', entityId: userId, result, details });

  /**
   * Thu hồi phiên đang mở của user, trong DB và trong bộ nhớ. Phải gọi khi đang giữ khóa dòng users.
   * only / except: chỉ thu hồi, hoặc chừa lại, đúng phiên có id này.
   * Sau khi COMMIT phải gọi announce() với kết quả trả về.
   */
  async function revokeIn(db, userId, reason, { only = null, except = null } = {}) {
    const { rowCount } = await db.query(
      `UPDATE user_sessions SET revoked_at = clock_timestamp(), revoke_reason = $2
       WHERE user_id = $1 AND revoked_at IS NULL AND ($3::uuid IS NULL OR id = $3) AND id IS DISTINCT FROM $4::uuid`,
      [userId, reason, only, except]);
    const s = sessions.get(userId);
    if (!s || (only && s.id !== only) || s.id === except) return { userId, reason, revoked: rowCount > 0, conn: null };
    sessions.delete(userId);
    if (s.conn) s.conn.auth = null;
    return { userId, reason, revoked: rowCount > 0, conn: s.conn };
  }

  /**
   * Báo cho máy bị đẩy ra và ghi audit. by: kết nối gây ra việc thu hồi, nó đã có câu trả lời riêng.
   * actorId: người ra lệnh nếu không phải chính chủ (admin).
   */
  async function announce({ userId, reason, revoked, conn }, by = null, actorId = userId) {
    if (conn && conn !== by) push(conn.connId, MSG.NOTICE, { kind: 'SESSION_REVOKED', reason });
    if (revoked) {
      await audit({ db: pool, user: { id: actorId }, ip: by?.ip }, 'session.revoked', { entityType: 'user', entityId: userId, details: { reason } });
    }
  }

  /** Dùng khi chỉ cần thu hồi. Cần sửa users trong cùng transaction thì gọi revokeIn + announce, xem accounts.js. */
  async function revokeSessions(userId, reason, exceptSessionId) {
    await announce(await inTransaction(async (db) => {
      await lockUser(db, userId);
      return revokeIn(db, userId, reason, { except: exceptSessionId });
    }));
  }

  /* ---------- Thời hạn phiên ---------- */

  /** Người dùng vừa thao tác: đặt lại hạn, thỉnh thoảng mới ghi DB (không chờ ghi xong). */
  function touch(s) {
    const now = Date.now();
    s.expiresAt = now + idleMs();
    if (now - s.savedAt < SAVE_EVERY_MS) return;
    s.savedAt = now;
    pool.query('UPDATE user_sessions SET last_seen_at = $2, expires_at = $3 WHERE id = $1 AND revoked_at IS NULL',
      [s.id, new Date(now), new Date(s.expiresAt)]).catch((e) => log('saving session expiry failed:', e.message));
  }

  /** Phần thi gọi khi user bắt đầu (true) và khi nộp bài (false). Đang thi thì phiên không hết hạn. */
  function setInExam(userId, inExam) {
    const s = sessions.get(userId);
    if (!s) return;             // chưa có phiên trong bộ nhớ: isExpired() sẽ tra DB
    s.inExam = inExam;
    touch(s);                   // nộp xong thì đếm lại từ lúc nộp
  }

  /** Phiên đã quá hạn thật chưa? Tra bài thi trong DB trước khi kết luận, vì setInExam mất khi khởi động lại. */
  async function isExpired(db, s) {
    if (s.expiresAt > Date.now()) return false;
    const { rows: [exam] } = await db.query(
      `SELECT COALESCE(bool_or(status = 'IN_PROGRESS'), false) AS active, max(submitted_at) AS submitted
       FROM attempts WHERE user_id = $1 AND kind = 'EXAM'`, [s.userId]);
    if (s.inExam || exam.active) s.expiresAt = Date.now() + idleMs();
    else if (exam.submitted) s.expiresAt = Math.max(s.expiresAt, exam.submitted.getTime() + idleMs());
    return s.expiresAt <= Date.now();
  }

  /** Thu hồi phiên nếu đã quá hạn. by: kết nối vừa gửi yêu cầu, sẽ nhận SESSION_EXPIRED thay cho NOTICE. */
  async function expireIfIdle(s, by) {
    const result = await inTransaction(async (db) => {
      await lockUser(db, s.userId);
      if (sessions.get(s.userId) !== s || !await isExpired(db, s)) return null;
      return revokeIn(db, s.userId, 'EXPIRED', { only: s.id });
    });
    if (!result) return;
    if (result.conn) result.conn.expired = true;
    await announce(result, by);
  }

  /** Gọi định kỳ: báo cho các máy đang mở app mà phiên đã hết hạn, dọn phiên hết hạn khỏi bộ nhớ. */
  async function sweep() {
    for (const s of [...sessions.values()]) {
      if (s.expiresAt > Date.now()) continue;
      try {
        await expireIfIdle(s);
      } catch (e) {
        log('session sweep failed:', e.message);
        return;                 // DB lỗi: lần quét sau thử lại
      }
    }
  }

  /** Mọi yêu cầu đi qua đây trước khi xử lý. Trả mã lỗi, hoặc null nếu được phép. */
  async function check(conn, type) {
    const s = conn.auth;
    // Nối lại là do app tự làm, không phải thao tác của người dùng, nên không gia hạn phiên
    if (s && type !== MSG.AUTH_LOGIN && type !== MSG.AUTH_RESUME) {
      if (s.expiresAt <= Date.now()) await expireIfIdle(s, conn);
      if (conn.auth === s) touch(s);
    }
    return gateError(conn, type);
  }

  /* ---------- Các lệnh ---------- */

  function assertNotLocked(user) {
    if (user.locked_until > user.now) {
      throw new RequestError('TEMP_LOCKED', { retryAfterSeconds: Math.ceil((user.locked_until - user.now) / 1000) });
    }
  }

  async function login(conn, body) {
    if (!isText(body?.login, 254) || typeof body.password !== 'string') throw new RequestError('BAD_REQUEST');
    let userId = null;
    try {
      const { rows: [user] } = await pool.query(
        `SELECT *, clock_timestamp() AS now FROM users WHERE lower(login_name) = lower($1) OR lower(email) = lower($1)
         ORDER BY lower(login_name) = lower($1) DESC LIMIT 1`, [body.login]);
      if (!user) {
        await bcrypt.compare(body.password, await dummyHash);
        throw new RequestError('INVALID_CREDENTIALS');
      }
      userId = user.id;
      assertNotLocked(user);

      const ok = await bcrypt.compare(body.password, user.password_hash);
      const rehash = ok && bcrypt.getRounds(user.password_hash) !== BCRYPT_COST
        ? await bcrypt.hash(body.password, BCRYPT_COST) : null;
      const previous = conn.auth;
      const done = await inTransaction((db) => finishLogin(db, conn, user, ok, rehash));
      if (!done) throw new RequestError('INVALID_CREDENTIALS');
      await announce(done.replaced, conn);
      if (previous && previous.userId !== userId) {   // đổi tài khoản trên cùng kết nối, không đăng xuất trước
        await announce(await inTransaction(async (db) => {
          await lockUser(db, previous.userId);
          return revokeIn(db, previous.userId, 'NEW_LOGIN', { only: previous.id });
        }), conn);
      }
      await auditSelf(conn, 'auth.login', userId);
      return { token: done.token, ...done.reply };
    } catch (e) {
      if (e instanceof RequestError) {
        const wrong = e.code === 'INVALID_CREDENTIALS';
        await auditSelf(conn, 'auth.login', userId, wrong ? 'FAILURE' : 'DENIED', { code: e.code });
      }
      throw e;
    }
  }

  /** Trả { token, reply, replaced }, hoặc null nếu sai mật khẩu (không throw: bộ đếm phải được COMMIT). */
  async function finishLogin(db, conn, seen, ok, rehash) {
    const user = await lockUser(db, seen.id);
    if (!user) return null;    // admin vừa xóa tài khoản
    assertNotLocked(user);     // có thể vừa bị khóa bởi các lần thử song song

    if (!ok) {
      const f = afterFailure({ count: user.failed_login_count, firstFailedAt: user.first_failed_at }, user.now,
        getSettings().max_failed_logins);
      await db.query('UPDATE users SET failed_login_count = $2, first_failed_at = $3, locked_until = $4 WHERE id = $1',
        [user.id, f.count, f.firstFailedAt, f.lockedUntil]);
      return null;
    }
    if (user.status !== 'ACTIVE') throw new RequestError('ACCOUNT_LOCKED');
    // Mật khẩu vừa bị đổi trong lúc so (băm lại cùng mật khẩu thì password_changed_at giữ nguyên)
    if (user.password_changed_at?.getTime() !== seen.password_changed_at?.getTime()) {
      throw new RequestError('INVALID_CREDENTIALS');
    }

    await db.query(
      `UPDATE users SET failed_login_count = 0, first_failed_at = NULL, locked_until = NULL,
              password_hash = COALESCE($2, password_hash) WHERE id = $1`, [user.id, rehash]);
    const replaced = await revokeIn(db, user.id, 'NEW_LOGIN');

    const token = crypto.randomBytes(32);
    const now = Date.now();
    const { rows: [row] } = await db.query(
      `INSERT INTO user_sessions (user_id, token_hash, created_at, last_seen_at, expires_at, client_ip)
       VALUES ($1, $2, $3, $3, $4, $5) RETURNING *`,
      [user.id, sha256(token), new Date(now), new Date(now + idleMs()), conn.ip]);
    const session = remember(row, user);
    bind(conn, session);
    return { token: token.toString('hex'), reply: describe(session, user), replaced };
  }

  /** Đưa một dòng user_sessions vào bộ nhớ */
  function remember(row, user) {
    const s = {
      id: row.id, userId: user.id, role: user.role, mustChange: user.must_change_password, conn: null,
      expiresAt: row.expires_at.getTime(), savedAt: row.last_seen_at.getTime(), inExam: false,
    };
    sessions.set(user.id, s);
    return s;
  }

  const describe = (s, user) => ({
    user: {
      id: user.id, loginName: user.login_name, displayName: user.display_name,
      studentNo: user.student_no, email: user.email, role: user.role,
    },
    mustChangePassword: user.must_change_password,
    expiresAt: new Date(s.expiresAt).toISOString(),
  });

  async function resume(conn, body) {
    if (typeof body?.token !== 'string' || !/^[0-9a-f]{64}$/.test(body.token)) throw new RequestError('BAD_REQUEST');
    const { rows: [found] } = await pool.query('SELECT id, user_id FROM user_sessions WHERE token_hash = $1',
      [sha256(Buffer.from(body.token, 'hex'))]);
    if (!found) throw new RequestError('SESSION_EXPIRED');   // token lạ: client xử lý như phiên hết hạn

    const { reply, expired } = await inTransaction(async (db) => {
      const user = await lockUser(db, found.user_id);
      // Đọc lại sau khi có khóa: máy khác có thể vừa đăng nhập
      const { rows: [row] } = await db.query('SELECT * FROM user_sessions WHERE id = $1', [found.id]);
      if (!row) throw new RequestError('SESSION_EXPIRED');   // admin vừa xóa tài khoản
      if (row.revoked_at) {
        if (row.revoke_reason === 'EXPIRED') throw new RequestError('SESSION_EXPIRED');
        throw new RequestError('SESSION_REVOKED', { reason: row.revoke_reason });
      }
      if (user.status !== 'ACTIVE') throw new RequestError('SESSION_REVOKED', { reason: 'ACCOUNT_LOCKED' });

      const known = sessions.get(user.id);
      const session = known?.id === row.id ? known : remember(row, user);
      if (await isExpired(db, session)) return { expired: await revokeIn(db, user.id, 'EXPIRED', { only: session.id }) };
      bind(conn, session);
      return { reply: describe(session, user) };
    });
    if (expired) {
      await announce(expired, conn);
      throw new RequestError('SESSION_EXPIRED');
    }
    return reply;
  }

  async function logout(conn) {
    const s = conn.auth;
    const result = await inTransaction(async (db) => {
      await lockUser(db, s.userId);
      // Chỉ thu hồi phiên của chính kết nối này: máy khác có thể vừa đăng nhập và có phiên mới
      return revokeIn(db, s.userId, 'LOGOUT', { only: s.id });
    });
    await announce(result, conn);
    await auditSelf(conn, 'auth.logout', s.userId);
    return {};
  }

  async function changePassword(conn, body) {
    if (typeof body?.currentPassword !== 'string' || typeof body.newPassword !== 'string') throw new RequestError('BAD_REQUEST');
    const { userId } = conn.auth;
    try {
      const { rows: [seen] } = await pool.query('SELECT password_hash FROM users WHERE id = $1', [userId]);
      if (!seen) throw new RequestError('UNAUTHENTICATED');   // admin vừa xóa tài khoản
      if (!await bcrypt.compare(body.currentPassword, seen.password_hash)) throw new RequestError('WRONG_CURRENT_PASSWORD');
      if (!isStrongPassword(body.newPassword)) throw new RequestError('WEAK_PASSWORD');
      if (body.newPassword === body.currentPassword) throw new RequestError('SAME_PASSWORD');
      const hash = await bcrypt.hash(body.newPassword, BCRYPT_COST);

      const result = await inTransaction(async (db) => {
        const user = await lockUser(db, userId);
        if (!conn.auth) throw new RequestError('UNAUTHENTICATED');   // phiên bị thu hồi trong lúc băm
        const exam = await db.query(
          `SELECT 1 FROM attempts WHERE user_id = $1 AND kind = 'EXAM' AND status = 'IN_PROGRESS' LIMIT 1`, [userId]);
        // Admin đặt lại mật khẩu giữa giờ thi: phải cho đổi, nếu không thí sinh kẹt luôn ngoài bài thi
        if (exam.rowCount > 0 && !user.must_change_password) throw new RequestError('IN_EXAM');
        await db.query(
          `UPDATE users SET password_hash = $2, must_change_password = false,
                  password_changed_at = clock_timestamp(), updated_at = clock_timestamp() WHERE id = $1`, [userId, hash]);
        return revokeIn(db, userId, 'PASSWORD_CHANGED');
      });
      await announce(result, conn);
      await auditSelf(conn, 'auth.change_password', userId);
      return {};
    } catch (e) {
      if (e instanceof RequestError) await auditSelf(conn, 'auth.change_password', userId, 'FAILURE', { code: e.code });
      throw e;
    }
  }

  const HANDLERS = {
    [MSG.AUTH_LOGIN]: [login, MSG.AUTH_LOGIN_OK],
    [MSG.AUTH_RESUME]: [resume, MSG.AUTH_RESUME_OK],
    [MSG.AUTH_LOGOUT]: [logout, MSG.AUTH_LOGOUT_OK],
    [MSG.AUTH_CHANGE_PW]: [changePassword, MSG.AUTH_CHANGE_PW_OK],
  };

  /** Xử lý AUTH_* (sau khi check() cho phép). reply(type, obj) được gọi đúng một lần. */
  async function handle(conn, type, body, reply) {
    const [fn, okType] = HANDLERS[type];
    try {
      reply(okType, await fn(conn, body));
    } catch (e) {
      if (!(e instanceof RequestError)) throw e;
      reply(MSG.ERROR, { code: e.code, ...e.extra });
    }
  }

  return { open, close, check, handle, revokeIn, announce, handles: (type) => type in HANDLERS, revokeSessions, setInExam, isOnline, notify, sweep };
}

module.exports = { createAuth, gateError, isStrongPassword, afterFailure, BCRYPT_COST };

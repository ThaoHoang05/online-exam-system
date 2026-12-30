'use strict';
/*
 * Nơi duy nhất đăng ký lệnh nghiệp vụ và kiểm tra vai trò. Cách thêm lệnh: backend/README.md.
 *
 * Thứ tự kiểm tra: đăng nhập, hạn phiên, phải đổi mật khẩu (auth.check) -> vai trò (ở đây)
 * -> phạm vi đối tượng (handler gọi scope.js).
 */
const { MSG, RANGE } = require('../frame');
const { RequestError } = require('../errors');
const log = require('../log');
const { inTransaction } = require('../db');
const { audit } = require('../audit');
const { PERMISSIONS } = require('./permissions');

const DENIED_LOG_EVERY_MS = 10 * 1000;

const commands = new Map();   // type -> { action, handler }

/**
 * Đăng ký lệnh. Khai báo sai thì ném lỗi ngay lúc nạp file, nên backend không khởi động được.
 * handler: async (ctx, payload) => result. Trả lời gửi về client có mã type + 1.
 */
function register(type, { action, handler } = {}) {
  const name = `command 0x${Number(type).toString(16)}`;
  const inRange = (type > MSG.AUTH_RESUME_OK && type <= RANGE.BIZ_LAST) || (type >= RANGE.BIZ2_FIRST && type < RANGE.BIZ2_LAST);
  if (!Number.isInteger(type) || !inRange) throw new Error(`${name}: type is outside the business ranges`);
  if (type % 2 !== 0) throw new Error(`${name}: type must be even, type + 1 is the reply`);
  if (commands.has(type)) throw new Error(`${name}: already registered`);
  if (!Object.hasOwn(PERMISSIONS, action)) throw new Error(`${name}: action "${action}" is not in permissions.js`);
  if (typeof handler !== 'function') throw new Error(`${name}: handler is missing`);
  commands.set(type, { action, handler });
}

/** Ghi audit khi bị từ chối, tối đa 1 dòng mỗi 10 giây cho mỗi kết nối. Không ghi payload. */
async function auditDenied(ctx, conn, { entityType, entityId }) {
  const now = Date.now();
  if (now - (conn.deniedLoggedAt ?? -Infinity) < DENIED_LOG_EVERY_MS) {
    conn.deniedSkipped++;
    return;
  }
  const details = { permission: ctx.action };
  if (conn.deniedSkipped) details.skippedBefore = conn.deniedSkipped;
  conn.deniedLoggedAt = now;
  conn.deniedSkipped = 0;
  await audit(ctx, 'access.denied', { entityType, entityId, result: 'DENIED', details });
}

/** Kiểm tra quyền rồi chạy lệnh. reply(type, obj) được gọi đúng một lần, trừ khi hàm này ném lỗi. */
async function dispatch({ auth, pool, broadcastNotice }, conn, type, body, reply) {
  const denied = await auth.check(conn, type);
  if (denied) return reply(MSG.ERROR, { code: denied });
  if (auth.handles(type)) return auth.handle(conn, type, body, reply);

  const command = commands.get(type);
  if (!command) return reply(MSG.ERROR, { code: 'UNKNOWN_TYPE' });

  // Danh tính chỉ lấy từ phiên, không bao giờ từ payload
  const user = { id: conn.auth.userId, role: conn.auth.role };
  const { action, handler } = command;
  const scope = PERMISSIONS[action][user.role];
  const ctx = {
    user, ip: conn.ip, action, scope, db: pool, transaction: (fn) => inTransaction(pool, fn),
    isUserOnline: (userId) => auth.isOnline(userId),
    // Broadcast NOTICE sau khi transaction nghiệp vụ đã COMMIT.
    broadcastNotice: (body) => broadcastNotice?.(body),
    // Đẩy một người ra khỏi máy đang dùng, xem accounts.js
    revokeIn: auth.revokeIn, announceRevoked: (revoked) => auth.announce(revoked, conn, user.id),
  };
  try {
    if (!scope) throw new RequestError('FORBIDDEN');
    reply(type + 1, await handler(ctx, body) ?? {});
  } catch (e) {
    if (!(e instanceof RequestError)) throw e;
    // Chỉ ghi tên ô và lý do, không ghi giá trị người dùng gửi lên
    const why = ['field', 'reason', 'detail', 'row'].filter((k) => e.extra?.[k] != null).map((k) => ` ${k}=${e.extra[k]}`).join('');
    log.warn('REQUEST', `#${conn.connId} 0x${type.toString(16)} ${action} rejected: ${e.code}${why}`);
    if (e.code === 'FORBIDDEN') await auditDenied(ctx, conn, e);
    reply(MSG.ERROR, { code: e.code, ...e.extra });
  }
}

module.exports = { register, dispatch };

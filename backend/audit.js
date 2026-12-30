'use strict';
const ACTIONS = require('./audit-actions');
const log = require('./log');

const SECRET = /password|token|answer|key|hash/i;
const redact = (details) => JSON.stringify(details, (name, value) => (SECRET.test(name) ? '[redacted]' : value));

/**
 * Ghi một dòng log (FR-40). Gọi SAU KHI transaction chính đã COMMIT. Không bao giờ ném lỗi.
 * ctx: ctx của handler; chỉ cần { db, user, ip }, user null nếu không biết là ai.
 * details: khóa có tên chứa password, token, answer, key, hash bị thay bằng [redacted].
 */
async function audit(ctx, action, { entityType = null, entityId = null, result = 'SUCCESS', details = {} } = {}) {
  // Vẫn ghi: mất dòng log tệ hơn sai tên. harness.js cho kiểm thử fail khi thấy dòng này
  if (!ACTIONS.includes(action)) log.error('AUDIT', `audit: unknown action ${action}`);
  try {
    await ctx.db.query(
      `INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, result, client_ip, details)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [ctx.user?.id ?? null, action, entityType, entityId, result, ctx.ip ?? null, redact(details)]);
  } catch (e) {
    log.error('AUDIT', `audit log failed: ${action} ${e.code ?? e.name}`);   // không in message: có thể chứa dữ liệu
  }
}

module.exports = { audit };

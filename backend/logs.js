'use strict';
/* Xem log hoạt động (FR-41) */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const ACTIONS = require('./audit-actions');
const { register } = require('./auth/registry');
const { assertUuid } = require('./auth/scope');

const PAGE_SIZE = 50;
const DAY_MS = 24 * 60 * 60 * 1000;
const RESULTS = ['SUCCESS', 'DENIED', 'FAILURE'];
const CURSOR = /^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{6}Z)_(\d{1,18})$/;

const badRequest = () => new RequestError('BAD_REQUEST');

/** 0 giờ của ngày 'YYYY-MM-DD' theo giờ Việt Nam (UTC+7, không có giờ mùa hè) */
function startOfDay(day) {
  const utc = typeof day === 'string' && /^\d{4}-\d\d-\d\d$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  // new Date nhận cả 30/02 rồi đổi thành 02/03
  if (!utc || Number.isNaN(utc.getTime()) || utc.toISOString().slice(0, 10) !== day) throw badRequest();
  return new Date(utc.getTime() - 7 * 60 * 60 * 1000);
}

async function logQuery(ctx, body) {
  const { userId, from, to, action, result, cursor } = body ?? {};
  const given = (v) => v !== undefined && v !== null;
  const args = [];
  const where = [];
  const add = (sql, ...values) => where.push(sql.replaceAll('?', () => `$${args.push(values.shift())}`));

  if (given(userId)) { assertUuid(userId); add('l.actor_user_id = ?', userId); }
  if (given(from)) add('l.occurred_at >= ?', startOfDay(from));
  if (given(to)) add('l.occurred_at < ?', new Date(startOfDay(to).getTime() + DAY_MS));
  if (given(action)) { if (!ACTIONS.includes(action)) throw badRequest(); add('l.action = ?', action); }
  if (given(result)) { if (!RESULTS.includes(result)) throw badRequest(); add('l.result = ?', result); }
  if (given(cursor)) {
    const m = CURSOR.exec(cursor);
    if (!m || Number.isNaN(Date.parse(m[1]))) throw badRequest();
    add('(l.occurred_at, l.id) < (?::timestamptz, ?::bigint)', m[1], m[2]);
  }

  // Con trỏ giữ đủ micro giây: Date của JS chỉ có mili giây, sẽ làm sót dòng
  const { rows } = await ctx.db.query(
    `SELECT l.id, l.occurred_at, l.action, l.entity_type, l.entity_id, l.result, l.details, host(l.client_ip) AS ip,
            l.actor_user_id, a.login_name AS actor, e.login_name AS entity_name,
            to_char(l.occurred_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') || '_' || l.id AS cursor
     FROM audit_logs l
     LEFT JOIN users a ON a.id = l.actor_user_id
     LEFT JOIN users e ON l.entity_type = 'user' AND e.id = l.entity_id
     ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
     ORDER BY l.occurred_at DESC, l.id DESC LIMIT ${PAGE_SIZE + 1}`, args);
  const more = rows.length > PAGE_SIZE;
  const page = rows.slice(0, PAGE_SIZE);
  return {
    items: page.map((r) => ({
      id: r.id, at: r.occurred_at, user: r.actor_user_id && { id: r.actor_user_id, loginName: r.actor }, ip: r.ip,
      action: r.action, entityType: r.entity_type, entityId: r.entity_id, entityName: r.entity_name,
      result: r.result, details: r.details,
    })),
    nextCursor: more ? page.at(-1).cursor : null,
  };
}

register(MSG.LOG_QUERY, { action: 'log.view', handler: logQuery });

'use strict';
/*
 * Cấu hình hệ thống (FR-42). getSettings() đọc từ bộ nhớ, đổi ngay khi có CONFIG_SET.
 * Giá trị ban đầu nằm sẵn trong DB (new_migrations/001); initial chỉ dùng cho khóa mà DB không có.
 * min, max là trần cứng: giá trị trong DB vượt trần (sửa bằng tay) bị kéo về trong khoảng khi nạp.
 */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { audit } = require('./audit');
const { register } = require('./auth/registry');

const RULES = {
  max_running_rooms:     { initial: 5, min: 1, max: 5 },
  max_waiting_rooms:     { initial: 10, min: 1, max: 20 },
  max_students_per_room: { initial: 50, min: 1, max: 50 },
  default_pass_score:    { initial: 5, min: 0, max: 10, decimals: 2 },
  practice_enabled:      { initial: true },
  network_incident_pct:  { initial: 30, min: 1, max: 100 },
  // Biến môi trường chỉ để kiểm thử, cần thời hạn vài giây
  session_idle_minutes:  { initial: Number(process.env.SESSION_IDLE_SECONDS || 1800) / 60, min: 5, max: 120 },
  max_failed_logins:     { initial: 5, min: 3, max: 10 },
};

const values = Object.fromEntries(Object.entries(RULES).map(([key, r]) => [key, r.initial]));
const getSettings = () => ({ ...values });

function isValid(key, value) {
  if (typeof RULES[key].initial === 'boolean') return typeof value === 'boolean';
  return typeof value === 'number' && Number.isFinite(value) && Number(value.toFixed(RULES[key].decimals ?? 0)) === value;
}

async function loadSettings(db) {
  const { rows } = await db.query('SELECT setting_key AS key, setting_value AS value FROM system_settings');
  for (const { key, value } of rows) {
    if (!Object.hasOwn(RULES, key) || !isValid(key, value)) continue;
    values[key] = typeof value === 'boolean' ? value : Math.min(Math.max(value, RULES[key].min), RULES[key].max);
  }
}

async function describe(db) {
  const { rows } = await db.query(
    'SELECT s.setting_key AS key, s.updated_at, u.login_name FROM system_settings s LEFT JOIN users u ON u.id = s.updated_by');
  const saved = new Map(rows.map((r) => [r.key, r]));
  return Object.fromEntries(Object.entries(RULES).map(([key, { min, max }]) => [key, {
    value: values[key], min, max,
    updatedBy: saved.get(key)?.login_name ?? null, updatedAt: saved.get(key)?.updated_at ?? null,
  }]));
}

let last = Promise.resolve();   // ghi lần lượt, để bộ nhớ và DB luôn đổi theo cùng thứ tự

async function configSet(ctx, body) {
  const { key, value } = body ?? {};
  if (typeof key !== 'string' || !Object.hasOwn(RULES, key) || !isValid(key, value)) throw new RequestError('BAD_REQUEST');
  const { min, max } = RULES[key];
  if (value < min || value > max) throw new RequestError('OUT_OF_RANGE', { min, max });

  const write = last.then(async () => {
    await ctx.db.query(
      `INSERT INTO system_settings (setting_key, setting_value, updated_by) VALUES ($1, $2, $3)
       ON CONFLICT (setting_key) DO UPDATE SET setting_value = $2, updated_by = $3, updated_at = now()`,
      [key, JSON.stringify(value), ctx.user.id]);
    const from = values[key];
    values[key] = value;
    return from;
  });
  last = write.catch(() => {});
  const from = await write;
  await audit(ctx, 'config.change', { entityType: 'setting', details: { setting: key, from, to: value } });
  return { setting: { key, ...(await describe(ctx.db))[key] } };
}

register(MSG.CONFIG_GET, { action: 'config.manage', handler: async (ctx) => ({ settings: await describe(ctx.db) }) });
register(MSG.CONFIG_SET, { action: 'config.manage', handler: configSet });

module.exports = { getSettings, loadSettings };

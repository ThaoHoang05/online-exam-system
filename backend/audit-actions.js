
'use strict';

/** Mọi tên hành động được ghi vào audit_logs. Thêm hành động mới thì thêm vào đây trước, màn xem log lọc theo danh sách này. */
module.exports = Object.freeze([
  'auth.login', 'auth.logout', 'auth.change_password', 'session.revoked',
  'account.create', 'account.import', 'account.set_role', 'account.lock', 'account.unlock', 'account.reset_password', 'account.delete',
  'catalog.create', 'catalog.edit', 'catalog.delete',
  'question.create', 'question.edit', 'question.hide', 'question.delete',
  'room.create',
  'room.edit',
  'room.delete',
  'room.roster_add',
  'room.roster_remove',
  'room.start',
  'room.finish',
  'room.pause',
  'room.resume',
  'room.extend',
  'room.force_close',
  'exam.submit', 'exam.auto_submit', 'exam.device_switch',
  'access.denied', 'config.change',
]);

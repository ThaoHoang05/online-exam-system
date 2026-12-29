'use strict';
/*
 * Ma trận phân quyền FR-01. Đây là nguồn duy nhất: backend, báo cáo và giao diện đều đọc từ đây.
 *
 *   false        không được
 *   true         được, lệnh không gắn với đối tượng cụ thể nào
 *   còn lại      tên phạm vi, handler phải kiểm bằng hàm trong scope.js:
 *     'all'        mọi đối tượng
 *     'own'        của chính mình
 *     'ownRoom'    thuộc phòng của mình
 *     'unused'     mọi đối tượng chưa dùng;  'ownUnused': của mình và chưa dùng
 *     'joinable'   phòng đang mở cho tham gia
 */
const PERMISSIONS = {
  'account.manage':           { ADMIN: true,     TEACHER: false,       STUDENT: false },
  'catalog.manage':           { ADMIN: 'unused', TEACHER: false,       STUDENT: false },   // chỉ xóa mới cần 'unused'
  'question.create':          { ADMIN: false,    TEACHER: true,        STUDENT: false },
  'question.edit':            { ADMIN: false,    TEACHER: 'own',       STUDENT: false },
  'question.hide':            { ADMIN: 'all',    TEACHER: 'all',       STUDENT: false },
  'question.delete':          { ADMIN: 'unused', TEACHER: 'ownUnused', STUDENT: false },
  'question.viewWithAnswers': { ADMIN: true,     TEACHER: true,        STUDENT: false },
  'room.manage':              { ADMIN: 'all',    TEACHER: 'own',       STUDENT: false },
  'room.forceClose':          { ADMIN: 'all',    TEACHER: 'own',       STUDENT: false },
  'room.list':                { ADMIN: 'all',    TEACHER: 'all',       STUDENT: 'joinable' },
  'exam.take':                { ADMIN: false,    TEACHER: false,       STUDENT: 'own' },
  'practice.take':            { ADMIN: false,    TEACHER: 'own',       STUDENT: 'own' },
  'result.view':              { ADMIN: 'all',    TEACHER: 'ownRoom',   STUDENT: 'own' },
  'stats.view':               { ADMIN: 'all',    TEACHER: 'ownRoom',   STUDENT: 'own' },
  'log.view':                 { ADMIN: true,     TEACHER: false,       STUDENT: false },
  'config.manage':            { ADMIN: true,     TEACHER: false,       STUDENT: false },
};
for (const row of Object.values(PERMISSIONS)) Object.freeze(row);

module.exports = { PERMISSIONS: Object.freeze(PERMISSIONS) };

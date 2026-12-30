'use strict';
// Kiểm thử thêm, bớt thí sinh quanh lúc sinh đề (FR-20, FR-21) qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { setup, skip, expectError, sleep } = require('./harness');

test('phong thi: bot va them lai thi sinh truoc, sau khi sinh de', { skip }, async (t) => {
  const { db, one, addUser, connect, expectLogin } = await setup(t);
  const teacherId = await addUser('gv', { role: 'TEACHER' });
  const an = await addUser('an', { student_no: 'SV1' });
  const binh = await addUser('binh', { student_no: 'SV2' });
  await addUser('chi', { student_no: 'SV3' });
  const gv = await connect();
  expectLogin(await gv.login('gv'));
  const ok = async (type, body) => { const r = await gv.request(type, body); assert.equal(r.type, type + 1, JSON.stringify(r.body)); return r.body; };

  const topic = async (kind, name, parent = null) =>
    (await one('INSERT INTO topics (kind, name, parent_id) VALUES ($1, $2, $3) RETURNING id', [kind, name, parent])).id;
  const subjectId = await topic('SUBJECT', 'Mạng');
  const topicId = await topic('TOPIC', 'TCP', await topic('CHAPTER', 'Tầng 4', subjectId));
  await db.query(
    `INSERT INTO questions (topic_id, author_id, bank, difficulty, question_type, options, answer_key)
     VALUES ($1, $2, 'EXAM', 'EASY', 'SINGLE_CHOICE', $3, '{"optionIds":["o1"]}')`,
    [topicId, teacherId, JSON.stringify(['o1', 'o2'].map((id) => ({ id, content: [{ type: 'text', value: id }] })))]);

  await t.test('gio mo da qua: bao dung o va ly do', async () => {
    const r = await gv.request(MSG.ROOM_CREATE, { title: 'Quá giờ', subjectId, scheduledStartAt: new Date(Date.now() - 60e3).toISOString(), scheduledCloseAt: new Date(Date.now() + 3600e3).toISOString() });
    expectError(r, 'BAD_REQUEST');
    assert.deepEqual([r.body.field, r.body.reason], ['scheduledStartAt', 'START_IN_PAST']);
  });

  const start = Date.now() + 3600e3;   // còn xa giờ thi nên chưa sinh đề
  const roomId = (await ok(MSG.ROOM_CREATE, {
    title: 'Giữa kỳ', subjectId, scheduledStartAt: new Date(start).toISOString(), scheduledCloseAt: new Date(start + 3600e3).toISOString(),
    durationSeconds: 1800, drawLeadMinutes: 15, shuffleQuestions: true, allowReview: false, maxParticipants: 50,
    matrixConfig: [{ topicId, easy: 1, medium: 0, hard: 0 }], source: 'MANUAL', students: [{ studentCode: 'SV1' }, { studentCode: 'SV2' }],
  })).rooms[0].id;
  const add = (...codes) => gv.request(MSG.ROOM_ROSTER_ADD, { roomId, source: 'MANUAL', students: codes.map((studentCode) => ({ studentCode })) });
  const remove = (userId) => ok(MSG.ROOM_ROSTER_REMOVE, { roomId, userId });
  const until = async (sql, message) => {
    for (let k = 0; k < 50; k++) { if ((await one(sql, [roomId])).ok) return; await sleep(100); }
    assert.fail(message);
  };

  await t.test('truoc khi sinh de: bot roi them lai duoc', async () => {
    await remove(binh);
    const r = await add('SV2');
    assert.equal(r.type, MSG.ROOM_ROSTER_ADD_OK, JSON.stringify(r.body));
  });

  await t.test('sau khi sinh de: nguoi da bot khong them lai duoc, khong them ai trong danh sach; nguoi moi van them duoc', async () => {
    await db.query("UPDATE exam_rooms SET scheduled_start_at = now() + interval '10 minutes' WHERE id = $1", [roomId]);
    await until("SELECT count(*) = 2 AS ok FROM attempts WHERE room_id = $1 AND status = 'READY'", 'chua sinh de');
    await remove(binh);
    const r = await add('SV3', 'SV2');
    expectError(r, 'STUDENT_REMOVED_AFTER_DRAW');
    assert.deepEqual(r.body.studentCodes, ['SV2']);
    assert.equal((await one("SELECT count(*)::int n FROM room_participants WHERE room_id = $1 AND status <> 'KICKED'", [roomId])).n, 1);
    assert.equal((await add('SV3')).type, MSG.ROOM_ROSTER_ADD_OK);
  });

  await t.test('den gio: phong van mo voi nhung nguoi con lai', async () => {
    await db.query('UPDATE exam_rooms SET scheduled_start_at = now() WHERE id = $1', [roomId]);
    await until("SELECT status = 'RUNNING' AS ok FROM exam_rooms WHERE id = $1", 'phong khong mo');
    const { rows } = await db.query('SELECT user_id, status FROM attempts WHERE room_id = $1', [roomId]);
    assert.deepEqual([rows.find((a) => a.user_id === an).status, rows.find((a) => a.user_id === binh).status, rows.length], ['IN_PROGRESS', 'CANCELLED', 3]);
  });
});

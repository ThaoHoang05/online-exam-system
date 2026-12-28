'use strict';
// Kiểm thử CV-15 trên CSDL thật: phiên thật, lệnh giả, hàm phạm vi thật. Cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { createAuth } = require('../auth');
const { register, dispatch } = require('../auth/registry');
const scope = require('../auth/scope');
const { inTransaction } = require('../db');
const { setup, skip, expectError, sleep, PW } = require('./harness');

const CMD = { ROOM_START: 0x40, Q_EDIT: 0x30, Q_HIDE: 0x32, Q_DELETE: 0x34, CAT_DELETE: 0x36, ROOM_CLOSE: 0x42, RESULT: 0x60, SAVE: 0x62, BAD: 0x64 };
const MISSING = '00000000-0000-4000-8000-000000000000';

register(CMD.ROOM_START, { action: 'room.manage', handler: async (ctx, p) => {
  await scope.assertRoomOwner(ctx, p.roomId);
  await ctx.db.query(`UPDATE exam_rooms SET status = 'RUNNING', started_at = now() WHERE id = $1`, [p.roomId]);
} });
register(CMD.ROOM_CLOSE, { action: 'room.forceClose', handler: (ctx, p) => scope.assertRoomOwner(ctx, p.roomId) });
register(CMD.Q_EDIT, { action: 'question.edit', handler: (ctx, p) => scope.assertQuestionOwner(ctx, p.questionId) });
register(CMD.Q_HIDE, { action: 'question.hide', handler: (ctx, p) => scope.assertQuestionOwner(ctx, p.questionId) });
register(CMD.Q_DELETE, { action: 'question.delete', handler: async (ctx, p) => {
  await scope.assertQuestionOwner(ctx, p.questionId);
  await ctx.transaction(async (tx) => {
    await scope.assertQuestionUnused(tx, p.questionId);
    await tx.query('UPDATE questions SET current_version_id = NULL WHERE id = $1', [p.questionId]);
    await tx.query('DELETE FROM question_versions WHERE question_id = $1', [p.questionId]);
    await tx.query('DELETE FROM questions WHERE id = $1', [p.questionId]);
  });
} });
register(CMD.CAT_DELETE, { action: 'catalog.manage', handler: (ctx, p) => ctx.transaction((tx) => scope.assertCatalogUnused(tx, p)) });
for (const [type, action] of [[CMD.RESULT, 'result.view'], [CMD.SAVE, 'exam.take']]) {
  register(type, { action, handler: async (ctx, p) => { await scope.assertAttemptOwner(ctx, p.attemptId); return { by: ctx.user.id }; } });
}
register(CMD.BAD, { action: 'question.create', handler: (ctx, p) => scope.assertQuestionOwner(ctx, p.questionId) });

test('phan quyen tren CSDL that', { skip }, async (t) => {
  const { db, one, addUser, startExam } = await setup(t);
  const pushed = [];
  const auth = createAuth({ pool: db, getSettings: () => ({ session_idle_seconds: 60, max_failed_logins: 5 }), log: assert.fail, push: (connId, type, body) => pushed.push({ connId, type, body }) });
  let nextConn = 1;
  const send = async (conn, type, body = {}) => {
    let r;
    await dispatch({ auth, pool: db }, conn, type, body, (t2, b) => { r = { type: t2, body: b }; });
    return r;
  };
  const user = async (name, role, cols) => {
    const id = await addUser(name, { role, ...cols });
    const conn = auth.open(nextConn++, '10.0.0.1');
    const r = await send(conn, MSG.AUTH_LOGIN, { login: name, password: PW });
    assert.equal(r.type, MSG.AUTH_LOGIN_OK);
    return { id, conn, token: r.body.token, send: (type, body) => send(conn, type, body) };
  };
  const ok = (r) => assert.notEqual(r.type, MSG.ERROR, JSON.stringify(r.body));

  const [admin, A, B, s1, s2] = await Promise.all([
    user('admin', 'ADMIN'), user('gva', 'TEACHER'), user('gvb', 'TEACHER'), user('sv1', 'STUDENT'), user('sv2', 'STUDENT')]);
  const addTopic = async (code) => (await one('INSERT INTO topics (code, name) VALUES ($1, $1) RETURNING id', [code])).id;
  const topic = await addTopic('mang');
  const addQuestion = async (owner) => {
    const { id } = await one('INSERT INTO questions (author_id) VALUES ($1) RETURNING id', [owner.id]);
    const v = await one(`INSERT INTO question_versions (question_id, version_no, stem, topic_id, difficulty_id, created_by)
                         VALUES ($1, 1, 'cau hoi', $2, 1, $3) RETURNING id`, [id, topic, owner.id]);
    await db.query('UPDATE questions SET current_version_id = $2 WHERE id = $1', [id, v.id]);
    return { id, versionId: v.id };
  };
  const useQuestion = (client, attemptId, q, position) => client.query(
    `INSERT INTO attempt_questions (attempt_id, position, question_version_id, question_type_snapshot, stem_snapshot, points_snapshot)
     VALUES ($1, $2, $3, 'SINGLE_CHOICE', 'cau hoi', 1)`, [attemptId, position, q.versionId]);
  const qa = await addQuestion(A);
  const qb = await addQuestion(B);
  const addRoom = async (owner) =>
    (await one(`INSERT INTO exam_rooms (room_code, title, owner_id, duration_seconds) VALUES ($1, 'p', $2, 60) RETURNING id`, [`R-${owner.id}`, owner.id])).id;
  const roomA = await addRoom(A);
  const roomB = await addRoom(B);
  const roomStatus = async (id) => (await one('SELECT status FROM exam_rooms WHERE id = $1', [id])).status;

  await t.test('FR-01: thi sinh bat dau phong -> FORBIDDEN, phong khong doi', async () => {
    expectError(await s1.send(CMD.ROOM_START, { roomId: roomA }), 'FORBIDDEN');
    expectError(await admin.send(CMD.ROOM_START, { roomId: roomA }), 'FORBIDDEN');
    expectError(await A.send(CMD.ROOM_START, { roomId: roomB }), 'FORBIDDEN');
    assert.deepEqual([await roomStatus(roomA), await roomStatus(roomB)], ['WAITING', 'WAITING']);
    ok(await A.send(CMD.ROOM_START, { roomId: roomA }));
    assert.equal(await roomStatus(roomA), 'RUNNING');
    ok(await admin.send(CMD.ROOM_CLOSE, { roomId: roomB }));
    expectError(await A.send(CMD.ROOM_CLOSE, { roomId: roomB }), 'FORBIDDEN');
  });

  await t.test('FR-01: giang vien A sua cau cua B -> FORBIDDEN; admin an duoc, sua khong duoc', async () => {
    expectError(await A.send(CMD.Q_EDIT, { questionId: qb.id }), 'FORBIDDEN');
    expectError(await A.send(CMD.Q_HIDE, { questionId: qb.id }), 'FORBIDDEN');
    ok(await A.send(CMD.Q_EDIT, { questionId: qa.id }));
    ok(await admin.send(CMD.Q_HIDE, { questionId: qb.id }));
    expectError(await admin.send(CMD.Q_EDIT, { questionId: qb.id }), 'FORBIDDEN');
  });

  await t.test('khong ton tai -> NOT_FOUND; id sai dang -> BAD_REQUEST', async () => {
    for (const [type, key] of [[CMD.Q_EDIT, 'questionId'], [CMD.ROOM_START, 'roomId'], [CMD.RESULT, 'attemptId'], [CMD.Q_DELETE, 'questionId']]) {
      expectError(await A.send(type, { [key]: MISSING }), 'NOT_FOUND');
      for (const id of [undefined, 5, "' OR 1=1", [MISSING]]) expectError(await A.send(type, { [key]: id }), 'BAD_REQUEST');
    }
  });

  const attempt1 = await startExam(s1.id);
  const attempt2 = await startExam(s2.id);

  await t.test('xoa cau hoi: da dung -> FORBIDDEN IN_USE; cua nguoi khac -> FORBIDDEN; chua dung -> xoa', async () => {
    await useQuestion(db, attempt1, qa, 1);
    for (const who of [A, admin]) {
      const r = await who.send(CMD.Q_DELETE, { questionId: qa.id });
      expectError(r, 'FORBIDDEN');
      assert.equal(r.body.reason, 'IN_USE');
    }
    expectError(await A.send(CMD.Q_DELETE, { questionId: qb.id }), 'FORBIDDEN');
    ok(await A.send(CMD.Q_DELETE, { questionId: (await addQuestion(A)).id }));
    const other = await addQuestion(B);
    ok(await admin.send(CMD.Q_DELETE, { questionId: other.id }));
    assert.equal(await one('SELECT 1 FROM questions WHERE id = $1', [other.id]), undefined);
  });

  await t.test('xoa cau hoi dung luc no dang duoc dua vao de: phai cho roi tu choi', async () => {
    const q = await addQuestion(A);
    let deleting;
    await inTransaction(db, async (tx) => {
      await useQuestion(tx, attempt1, q, 2);
      let settled = false;
      deleting = A.send(CMD.Q_DELETE, { questionId: q.id }).finally(() => { settled = true; });
      await sleep(200);
      assert.equal(settled, false, 'lenh xoa phai cho transaction kia');
    });
    expectError(await deleting, 'FORBIDDEN');
  });

  await t.test('xoa danh muc: dang dung (cau hoi hoac co cau de) -> FORBIDDEN; chua dung -> duoc', async () => {
    expectError(await admin.send(CMD.CAT_DELETE, { topicId: topic }), 'FORBIDDEN');
    expectError(await admin.send(CMD.CAT_DELETE, { difficultyId: 1 }), 'FORBIDDEN');
    ok(await admin.send(CMD.CAT_DELETE, { difficultyId: 3 }));
    const t2 = await addTopic('trong');
    ok(await admin.send(CMD.CAT_DELETE, { topicId: t2 }));
    await db.query('INSERT INTO exam_room_rules (room_id, topic_id, difficulty_id, question_count) VALUES ($1, $2, 2, 1)', [roomA, t2]);
    expectError(await admin.send(CMD.CAT_DELETE, { topicId: t2 }), 'FORBIDDEN');
    expectError(await admin.send(CMD.CAT_DELETE, { topicId: MISSING }), 'NOT_FOUND');
    for (const p of [{}, { difficultyId: '1' }, { topicId: null }]) expectError(await admin.send(CMD.CAT_DELETE, p), 'BAD_REQUEST');
  });

  await t.test('bai lam: chi chinh thi sinh, giang vien cua phong va admin xem duoc', async () => {
    expectError(await s1.send(CMD.RESULT, { attemptId: attempt2 }), 'FORBIDDEN');
    expectError(await s1.send(CMD.SAVE, { attemptId: attempt2 }), 'FORBIDDEN');
    ok(await s2.send(CMD.RESULT, { attemptId: attempt2 }));
    ok(await admin.send(CMD.RESULT, { attemptId: attempt2 }));
    await db.query('INSERT INTO room_participants (room_id, user_id) VALUES ($1, $2)', [roomA, s2.id]);
    const inA = await one(`INSERT INTO attempts (kind, room_id, user_id, status) VALUES ('EXAM', $1, $2, 'READY') RETURNING id`, [roomA, s2.id]);
    ok(await A.send(CMD.RESULT, { attemptId: inA.id }));
    expectError(await B.send(CMD.RESULT, { attemptId: inA.id }), 'FORBIDDEN');
    const practice = await one(`INSERT INTO attempts (kind, user_id, status) VALUES ('PRACTICE', $1, 'IN_PROGRESS') RETURNING id`, [s2.id]);
    expectError(await A.send(CMD.RESULT, { attemptId: practice.id }), 'FORBIDDEN');
  });

  await t.test('payload mao danh khong co tac dung', async () => {
    const fake = { userId: s2.id, ownerId: s2.id, authorId: B.id, role: 'ADMIN' };
    expectError(await s1.send(CMD.RESULT, { ...fake, attemptId: attempt2 }), 'FORBIDDEN');
    assert.equal((await s1.send(CMD.RESULT, { ...fake, attemptId: attempt1 })).body.by, s1.id);
    expectError(await A.send(CMD.Q_EDIT, { ...fake, questionId: qb.id }), 'FORBIDDEN');
  });

  await t.test('quyen khong co pham vi ma goi ham pham vi -> loi, khong ngam cho qua', async () => {
    await assert.rejects(A.send(CMD.BAD, { questionId: qa.id }), /scope true is not valid/);
  });

  await t.test('chua dang nhap, het han, phai doi mat khau, sai quyen: bon ma khac nhau', async () => {
    const start = { roomId: roomA };
    expectError(await send(auth.open(nextConn++, '10.0.0.1'), CMD.ROOM_START, start), 'UNAUTHENTICATED');
    const late = await user('tre', 'STUDENT');
    late.conn.auth.expiresAt = Date.now() - 1;
    expectError(await late.send(CMD.ROOM_START, start), 'SESSION_EXPIRED');
    const fresh = await user('moi', 'STUDENT', { must_change_password: true });
    expectError(await fresh.send(CMD.ROOM_START, start), 'PASSWORD_CHANGE_REQUIRED');
    expectError(await s1.send(CMD.ROOM_START, start), 'FORBIDDEN');
  });

  await t.test('doi vai tro: NOTICE ROLE_CHANGED, dang nhap lai thi co quyen moi', async () => {
    pushed.length = 0;
    await db.query(`UPDATE users SET role = 'STUDENT' WHERE id = $1`, [B.id]);
    await auth.revokeSessions(B.id, 'ROLE_CHANGED');
    assert.deepEqual(pushed, [{ connId: B.conn.connId, type: MSG.NOTICE, body: { kind: 'SESSION_REVOKED', reason: 'ROLE_CHANGED' } }]);
    expectError(await B.send(CMD.Q_EDIT, { questionId: qb.id }), 'UNAUTHENTICATED');
    const r = await B.send(MSG.AUTH_RESUME, { token: B.token });
    expectError(r, 'SESSION_REVOKED');
    assert.equal(r.body.reason, 'ROLE_CHANGED');
    ok(await B.send(MSG.AUTH_LOGIN, { login: 'gvb', password: PW }));
    expectError(await B.send(CMD.Q_EDIT, { questionId: qb.id }), 'FORBIDDEN');
  });

  await t.test('audit: moi lan bi tu choi co action, loai va id doi tuong', async () => {
    const c = await user('gvc', 'TEACHER');
    expectError(await c.send(CMD.Q_EDIT, { questionId: qb.id, answer: 'bi-mat' }), 'FORBIDDEN');
    const row = await one('SELECT * FROM audit_logs WHERE actor_user_id = $1 AND result = $2', [c.id, 'DENIED']);
    assert.deepEqual([row.action, row.entity_type, row.entity_id, row.client_ip, row.details], ['access.denied', 'question', qb.id, '10.0.0.1', { permission: 'question.edit' }]);
  });
});

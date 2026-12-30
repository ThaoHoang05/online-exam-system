'use strict';
// Vòng đời phòng thi qua gateway thật: trùng lịch thí sinh, tên đợt, thiếu câu, kết thúc phòng, khóa chéo. Môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { setup, skip, expectError, sleep } = require('./harness');
const { openResult } = require('../result-crypto');
const { encryptResults } = require('../scripts/encrypt-results');

test('vong doi phong thi', { skip }, async (t) => {
  const { db, one, addUser, connect, expectLogin, readLogs } = await setup(t);
  const teacherId = await addUser('gv', { role: 'TEACHER' });
  const names = ['s1', 's2', 's3', 's4', 's5', 's6'];
  const ids = {};
  for (const name of names) ids[name] = await addUser(name, { student_no: name.toUpperCase() });
  const conns = {};
  for (const name of ['gv', ...names]) { conns[name] = await connect(); expectLogin(await conns[name].login(name)); }
  const gv = conns.gv;
  const ok = async (who, type, body) => { const r = await conns[who].request(type, body); assert.equal(r.type, type + 1, JSON.stringify(r.body)); return r.body; };

  const topic = async (kind, name, parent = null) =>
    (await one('INSERT INTO topics (kind, name, parent_id) VALUES ($1, $2, $3) RETURNING id', [kind, name, parent])).id;
  const subjectId = await topic('SUBJECT', 'Mạng');
  const topicId = await topic('TOPIC', 'TCP', await topic('CHAPTER', 'Tầng 4', subjectId));
  const questionId = (await one(
    `INSERT INTO questions (topic_id, author_id, bank, difficulty, question_type, options, answer_key)
     VALUES ($1, $2, 'EXAM', 'EASY', 'SINGLE_CHOICE', $3, '{"optionIds":["o1"]}') RETURNING id`,
    [topicId, teacherId, JSON.stringify(['o1', 'o2'].map((id) => ({ id, content: [{ type: 'text', value: id }] })))])).id;

  const HOUR = 3600e3;
  const config = (startIn, extra = {}) => ({
    title: 'Giữa kỳ', subjectId, scheduledStartAt: new Date(Date.now() + startIn).toISOString(), scheduledCloseAt: new Date(Date.now() + startIn + HOUR).toISOString(),
    durationSeconds: 1800, drawLeadMinutes: 5, shuffleQuestions: true, allowReview: false, maxParticipants: 50,
    matrixConfig: [{ topicId, easy: 1, medium: 0, hard: 0 }], ...extra,
  });
  const roster = (...codes) => ({ source: 'MANUAL', students: codes.map((studentCode) => ({ studentCode })) });
  const create = (startIn, codes, extra) => gv.request(MSG.ROOM_CREATE, { ...config(startIn, extra), ...roster(...codes) });
  const created = async (...args) => { const r = await create(...args); assert.equal(r.type, MSG.ROOM_CREATE_OK, JSON.stringify(r.body)); return r.body.rooms; };
  const status = async (id) => (await one('SELECT status FROM exam_rooms WHERE id = $1', [id])).status;
  const until = async (check, message) => { for (let k = 0; k < 60; k++) { if (await check()) return; await sleep(100); } assert.fail(message); };
  let slot = 100;   // mỗi phòng một ngày riêng để không trùng lịch nhau
  const running = async (codes) => {
    const [{ id }] = await created(slot++ * 24 * HOUR, codes);
    await db.query("UPDATE exam_rooms SET scheduled_start_at = now(), scheduled_close_at = now() + interval '1 hour' WHERE id = $1", [id]);
    await until(async () => await status(id) === 'RUNNING', 'phong khong mo');
    return id;
  };
  const act = (roomId, action) => ok('gv', MSG.ROOM_STATUS_CHANGE, { roomId, action, reason: 'thu' });
  const state = async (who, roomId) => (await ok(who, MSG.ATTEMPT_STATE, { roomId })).attempt;

  await t.test('mot thi sinh khong o hai phong trung gio: tao, them, doi lich deu bi chan', async () => {
    await created(5 * HOUR, ['S1']);
    const clash = await create(5.5 * HOUR, ['S1', 'S2']);
    expectError(clash, 'STUDENT_SCHEDULE_CONFLICT');
    assert.deepEqual(clash.body.studentCodes, ['S1']);

    const [other] = await created(5 * HOUR, ['S2']);
    expectError(await gv.request(MSG.ROOM_ROSTER_ADD, { roomId: other.id, ...roster('S3', 'S1') }), 'STUDENT_SCHEDULE_CONFLICT');
    assert.equal((await one('SELECT count(*)::int n FROM room_participants WHERE room_id = $1', [other.id])).n, 1, 'khong them ai');

    const [later] = await created(6 * HOUR + 60e3, ['S1']);   // sau khi phòng đầu đóng: được
    expectError(await gv.request(MSG.ROOM_UPDATE, { roomId: later.id, ...config(5.5 * HOUR) }), 'STUDENT_SCHEDULE_CONFLICT');
    assert.equal((await gv.request(MSG.ROOM_UPDATE, { roomId: later.id, ...config(6.2 * HOUR) })).type, MSG.ROOM_UPDATE_OK);
  });

  await t.test('kiem tra MSSV luc nhap: chi ra ma sai, ma cua tai khoan khoa, ma giang vien', async () => {
    await addUser('khoa', { student_no: 'KHOA', status: 'LOCKED' });
    const { invalidCodes } = await ok('gv', MSG.ROOM_ROSTER_CHECK, { studentCodes: ['s1', 'S2', '99999999', 'KHOA', 'gv'] });
    assert.deepEqual(invalidCodes, ['99999999', 'KHOA', 'gv']);
    const wrong = await create(300 * HOUR, ['S1', '99999999']);
    expectError(wrong, 'INVALID_STUDENTS');
    assert.deepEqual(wrong.body.studentCodes, ['99999999']);
    for (const studentCodes of [undefined, [1], ['a\0'], Array(251).fill('S1')]) {
      expectError(await gv.request(MSG.ROOM_ROSTER_CHECK, { studentCodes }), 'BAD_REQUEST');
    }
    expectError(await conns.s1.request(MSG.ROOM_ROSTER_CHECK, { studentCodes: ['S1'] }), 'FORBIDDEN');
  });

  await t.test('hai phong tao cung luc cho mot thi sinh: chi mot phong duoc tao', async () => {
    const rs = await Promise.all([create(30 * HOUR, ['S1']), create(30 * HOUR, ['S1'])]);
    assert.deepEqual(rs.map((r) => r.body.code ?? 'OK').sort(), ['OK', 'STUDENT_SCHEDULE_CONFLICT']);
  });

  await t.test('sua mot phong trong dot: ten giu so thu tu, tra ve du thi sinh', async () => {
    const rooms = await created(50 * HOUR, ['S1', 'S2', 'S3'], { maxParticipants: 1 });
    const r = await ok('gv', MSG.ROOM_UPDATE, { roomId: rooms[1].id, ...config(50 * HOUR, { title: 'Cuối kỳ (2/3)', maxParticipants: 1 }) });
    assert.deepEqual(r.rooms.map((x) => x.title), ['Cuối kỳ (1/3)', 'Cuối kỳ (2/3)', 'Cuối kỳ (3/3)']);
    assert.equal(r.room.participants.length, 1);
  });

  await t.test('thieu cau luc sinh de: bao chu phong mot lan, thi sinh khong thay; du cau thi tu mo', async () => {
    const [{ id }] = await created(slot++ * 24 * HOUR, ['S4']);
    await db.query("UPDATE questions SET visibility = 'HIDDEN' WHERE id = $1", [questionId]);
    await db.query("UPDATE exam_rooms SET scheduled_start_at = now(), scheduled_close_at = now() + interval '1 hour' WHERE id = $1", [id]);
    const notices = (who) => conns[who].pushed.filter((p) => p.body.kind === 'ROOM_PREPARE_FAILED');
    await until(() => notices('gv').length, 'giang vien khong nhan duoc thong bao');
    await sleep(2200);
    assert.equal(notices('gv').length, 1);
    assert.equal(notices('s4').length, 0);

    const detail = (who) => ok(who, MSG.ROOM_DETAIL, { roomId: id });
    const [short] = (await detail('gv')).room.prepareError.shortages;
    assert.deepEqual([short.topicName, short.difficulty, short.needed, short.available], ['TCP', 'EASY', 1, 0]);
    assert.equal((await detail('s4')).room.prepareError, undefined);
    const listed = (await ok('gv', MSG.ROOM_LIST, { scope: 'MINE' })).rooms.find((r) => r.id === id);
    assert.equal(listed.prepareError.code, 'INSUFFICIENT_QUESTIONS');

    await db.query("UPDATE questions SET visibility = 'VISIBLE' WHERE id = $1", [questionId]);
    await until(async () => await status(id) === 'RUNNING', 'du cau ma phong khong mo');
    assert.equal((await detail('gv')).room.prepareError, null);
    await act(id, 'FINISH');
  });

  await t.test('phong ket thuc, bi dong, het gio: man thi van hoi duoc trang thai de thoat', async () => {
    for (const [end, expected] of [
      [(id) => act(id, 'FINISH'), 'FINISHED'],
      [(id) => act(id, 'CLOSE'), 'CLOSED'],
      [(id) => db.query("UPDATE attempts SET started_at = now() - interval '1 hour', ends_at = now() WHERE room_id = $1", [id]), 'FINISHED'],
    ]) {
      const id = await running(['S1', 'S2']);
      await end(id);
      await until(async () => await status(id) === expected, `phong khong sang ${expected}`);
      const s = await state('s1', id);
      assert.deepEqual([s.roomStatus, s.attemptStatus, s.paperQuestions], [expected, 'AUTO_SUBMITTED', undefined]);
    }
  });

  await t.test('phong dang tam dung toi gio dong: tu ket thuc, cham phan da luu', async () => {
    const id = await running(['S1', 'S2']);
    const { attemptId } = (await ok('s1', MSG.ATTEMPT_START, { roomId: id })).attempt;
    await ok('s1', MSG.ATTEMPT_SAVE_ANSWER, { attemptId, questionId, answerValue: { optionIds: ['o1'] }, seq: 1 });
    await act(id, 'PAUSE');
    await sleep(1500);
    assert.equal(await status(id), 'PAUSED', 'chua toi gio thi khong duoc dong');
    await db.query("UPDATE exam_rooms SET scheduled_start_at = now() - interval '1 hour', scheduled_close_at = now() WHERE id = $1", [id]);
    await until(async () => await status(id) === 'FINISHED', 'phong khong tu dong');
    const { rows } = await db.query('SELECT * FROM attempts WHERE room_id = $1', [id]);
    assert.deepEqual(rows.map((r) => [r.status, openResult(r.id, r).score]).sort(), [['AUTO_SUBMITTED', 0], ['AUTO_SUBMITTED', 10]]);
    assert.equal((await one('SELECT count(*)::int n FROM room_pause_history WHERE room_id = $1 AND resumed_at IS NULL', [id])).n, 0);
    await until(async () => (await one("SELECT count(*)::int n FROM audit_logs WHERE action = 'room.finish' AND entity_id::text = $1 AND details->>'source' = 'scheduler'", [id])).n === 1, 'thieu audit');
  });

  await t.test('thi sinh mo man thi dung luc ket thuc, het gio: khong khoa cheo nhau', async () => {
    const start = (id) => Promise.all(names.map((who) => conns[who].request(MSG.ATTEMPT_START, { roomId: id })));
    for (let k = 0; k < 6; k++) {
      const id = await running(names.map((n) => n.toUpperCase()));
      if (k % 2) {
        await db.query("UPDATE attempts SET started_at = now() - interval '1 hour', ends_at = now() WHERE room_id = $1", [id]);
        while (await status(id) !== 'FINISHED') for (const r of await start(id)) assert.notEqual(r.body.code, 'SERVICE_UNAVAILABLE');
      } else {
        const [finish, students] = await Promise.all([gv.request(MSG.ROOM_STATUS_CHANGE, { roomId: id, action: 'FINISH' }), start(id)]);
        assert.equal(finish.type, MSG.ROOM_STATUS_CHANGE_OK, JSON.stringify(finish.body));
        for (const r of students) assert.notEqual(r.body.code, 'SERVICE_UNAVAILABLE');
      }
    }
    assert.doesNotMatch(readLogs(), /deadlock/);
  });

  await t.test('ket qua thi: CSDL va log khong co diem luu ro; chi chinh thi sinh, chu phong va admin xem duoc', async () => {
    await addUser('gv2', { role: 'TEACHER' });
    await addUser('sep', { role: 'ADMIN' });
    for (const name of ['gv2', 'sep']) { conns[name] = await connect(); expectLogin(await conns[name].login(name)); }
    const id = await running(['S1', 'S2']);
    const { attemptId } = (await ok('s1', MSG.ATTEMPT_START, { roomId: id })).attempt;
    await ok('s1', MSG.ATTEMPT_SAVE_ANSWER, { attemptId, questionId, answerValue: { optionIds: ['o1'] }, seq: 1 });
    const mine = { correctCount: 1, score: 10, passed: true };
    const pick = ({ correctCount, score, passed }) => ({ correctCount, score, passed });
    for (let k = 0; k < 2; k++) assert.deepEqual(pick((await ok('s1', MSG.ATTEMPT_SUBMIT, { attemptId })).attempt), mine);   // nộp lại: cùng kết quả
    await act(id, 'FINISH');

    const sealed = () => db.query('SELECT * FROM attempts WHERE room_id = $1', [id]).then((r) => r.rows);
    const allSealed = async () => { for (const r of await sealed()) assert.deepEqual([r.correct_count, r.score, r.passed, r.result_enc.length], [null, null, null, 96]); };
    await allSealed();
    const plainLogs = async () => (await one("SELECT count(*)::int n FROM audit_logs WHERE details ?| '{score,passed,correctCount}'::text[]")).n;
    assert.equal(await plainLogs(), 0);

    const viewers = async () => {
      for (const who of ['s1', 'gv', 'sep']) {
        assert.deepEqual(pick((await ok(who, MSG.ATTEMPT_RESULT, { attemptId })).result), mine, who);
        const { participants } = (await ok(who, MSG.ROOM_DETAIL, { roomId: id })).room;
        assert.deepEqual(pick(participants.find((p) => p.userId === ids.s1).submission), mine, who);
        assert.equal(participants.length, who === 's1' ? 1 : 2, 'thi sinh chi thay chinh minh');
      }
      assert.equal((await state('s1', id)).score, 10);
      for (const who of ['gv', 'sep']) {
        const { kpi } = await ok(who, MSG.STATS_ROOM, { roomId: id });
        assert.deepEqual([kpi.avgScore, kpi.maxScore, kpi.passCount], [5, 10, 1]);
      }
      const { exam } = await ok('s1', MSG.STATS_STUDENT, {});
      const item = exam.timeline.find((e) => e.attemptId === attemptId);
      assert.deepEqual([item.score, item.passed, item.correctCount], [10, true, 1]);
    };
    await viewers();
    const { avgExamScore } = (await ok('sep', MSG.STATS_ROOM, {})).overview;
    assert.ok(avgExamScore > 0 && avgExamScore < 10);
    for (const who of ['s2', 'gv2']) expectError(await conns[who].request(MSG.ATTEMPT_RESULT, { attemptId }), 'FORBIDDEN');
    for (const type of [MSG.ROOM_DETAIL, MSG.STATS_ROOM]) expectError(await conns.gv2.request(type, { roomId: id }), 'FORBIDDEN');

    // Dữ liệu cũ lưu rõ: vẫn xem được, chạy script thì được mã hóa, chạy lại không đổi gì
    await db.query(`UPDATE attempts SET result_enc = NULL, result_iv = NULL, result_tag = NULL,
      correct_count = (id = $2)::int, score = CASE WHEN id = $2 THEN 10 ELSE 0 END, passed = (id = $2) WHERE room_id = $1`, [id, attemptId]);
    await db.query(`UPDATE audit_logs SET details = details || '{"score":10}' WHERE action = 'exam.submit'`);
    await viewers();
    assert.deepEqual(await encryptResults(db), { results: 2, logs: 1 });
    assert.deepEqual(await encryptResults(db), { results: 0, logs: 0 });
    await allSealed();
    assert.equal(await plainLogs(), 0);
    await viewers();

    // Chép bản mã của người điểm cao sang bài khác: không mở được, không ra điểm giả
    await db.query(`UPDATE attempts a SET result_enc = b.result_enc, result_iv = b.result_iv, result_tag = b.result_tag
      FROM attempts b WHERE b.id = $2 AND a.room_id = $1 AND a.id <> $2`, [id, attemptId]);
    const other = (await sealed()).find((r) => r.id !== attemptId).id;
    expectError(await conns.gv.request(MSG.ATTEMPT_RESULT, { attemptId: other }), 'RESULT_UNREADABLE');
  });
});

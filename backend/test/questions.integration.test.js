'use strict';
// Kiểm thử tích hợp CV-20 & CV-21 qua gateway thật; cách dựng môi trường ở harness.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { MSG } = require('../frame');
const { setup, skip, expectError } = require('./harness');

test('CV-20 & CV-21: danh muc, ngan hang cau hoi co phien ban, tim/loc va kiem tra co cau', { skip }, async (t) => {
  const h = await setup(t);
  await h.addUser('admin', { role: 'ADMIN' });
  await h.addUser('gv1', { role: 'TEACHER' });
  await h.addUser('gv2', { role: 'TEACHER' });
  await h.addUser('sv1', { role: 'STUDENT' });

  const signIn = async (login) => {
    const c = await h.connect();
    h.expectLogin(await c.login(login));
    return c;
  };
  const [admin, gv1, gv2, sv1] = await Promise.all([
    signIn('admin'), signIn('gv1'), signIn('gv2'), signIn('sv1'),
  ]);
  const ok = async (c, type, body = {}) => {
    const r = await c.request(type, body);
    assert.equal(r.type, type + 1, JSON.stringify(r.body));
    return r.body;
  };

  let subjId, chId, topicId;

  await t.test('FR-09: Admin quan ly cay 3 cap; trung ten (khong phan biet hoa thuong) bi tu choi; GV bi cam', async () => {
    expectError(await gv1.request(MSG.CATALOG_MANAGE, { op: 'create', kind: 'SUBJECT', name: 'Mạng' }), 'FORBIDDEN');
    expectError(await sv1.request(MSG.CATALOG_MANAGE, { op: 'create', kind: 'SUBJECT', name: 'Mạng' }), 'FORBIDDEN');

    subjId = (await ok(admin, MSG.CATALOG_MANAGE, { op: 'create', kind: 'SUBJECT', name: 'Mạng máy tính' })).topic.id;
    expectError(await admin.request(MSG.CATALOG_MANAGE, { op: 'create', kind: 'SUBJECT', name: '  mạng máy tính ' }), 'DUPLICATE');

    chId = (await ok(admin, MSG.CATALOG_MANAGE, { op: 'create', kind: 'CHAPTER', parentId: subjId, name: 'Chương 1' })).topic.id;
    topicId = (await ok(admin, MSG.CATALOG_MANAGE, { op: 'create', kind: 'TOPIC', parentId: chId, name: 'Socket TCP' })).topic.id;

    const tree = await ok(gv1, MSG.CATALOG_LIST, { bank: 'EXAM' });
    assert.equal(tree.subjects.length, 1);
    assert.equal(tree.subjects[0].chapters[0].topics[0].id, topicId);
  });

  let q1Id;

  await t.test('FR-10 & FR-11: them cau (2-6 lua chon), chan trung lua chon; sua cau chua thi vs da thi (tao phien ban)', async () => {
    // Trùng phương án -> BAD_REQUEST
    expectError(await gv1.request(MSG.QUESTION_CREATE, {
      topicId, bank: 'EXAM', difficulty: 'EASY',
      contentBlocks: [{ type: 'text', value: 'Câu hỏi test' }],
      options: [{ id: 'o1', text: 'Giống' }, { id: 'o2', text: ' giống ' }],
      answerKey: { optionIds: ['o1'] },
    }), 'BAD_REQUEST');

    // Sinh viên không được xem ngân hàng kèm đáp án
    expectError(await sv1.request(MSG.QUESTION_LIST, {}), 'FORBIDDEN');

    const created = await ok(gv1, MSG.QUESTION_CREATE, {
      topicId, bank: 'EXAM', difficulty: 'HARD',
      contentBlocks: [{ type: 'text', value: 'Hàm nào tạo socket?' }],
      options: [
        { id: 'o1', text: 'socket()' },
        { id: 'o2', text: 'bind()' },
        { id: 'o3', text: 'listen()' },
      ],
      answerKey: { optionIds: ['o1'] },
      explanation: 'socket() cấp phát descriptor mới.',
    });
    q1Id = created.question.id;
    assert.equal(created.question.version, 1);

    // GV2 không sửa được câu của GV1
    expectError(await gv2.request(MSG.QUESTION_UPDATE, {
      questionId: q1Id, topicId, bank: 'EXAM', difficulty: 'HARD',
      contentBlocks: [{ type: 'text', value: 'Sửa trộm' }],
      options: [{ id: 'o1', text: 'A' }, { id: 'o2', text: 'B' }],
      answerKey: { optionIds: ['o1'] },
    }), 'FORBIDDEN');

    // Chưa dùng trong bài thi -> sửa trực tiếp giữ nguyên ID & version 1
    const u1 = await ok(gv1, MSG.QUESTION_UPDATE, {
      questionId: q1Id, topicId, bank: 'EXAM', difficulty: 'HARD',
      contentBlocks: [{ type: 'text', value: 'Hàm nào tạo socket TCP?' }],
      options: [{ id: 'o1', text: 'socket()' }, { id: 'o2', text: 'connect()' }],
      answerKey: { optionIds: ['o1'] },
    });
    assert.equal(u1.versioned, false);
    assert.equal(u1.question.id, q1Id);
    assert.equal(u1.question.version, 1);

    // Đánh dấu đã dùng trong bài thi -> sửa tạo phiên bản 2 mới, bản cũ ẩn và không bị sửa đè
    await h.db.query('UPDATE questions SET used_in_exam = true WHERE id = $1', [q1Id]);
    expectError(await gv1.request(MSG.QUESTION_DELETE, { questionId: q1Id }), 'FORBIDDEN');

    const u2 = await ok(gv1, MSG.QUESTION_UPDATE, {
      questionId: q1Id, topicId, bank: 'EXAM', difficulty: 'HARD',
      contentBlocks: [{ type: 'text', value: 'Hàm nào tạo socket TCP (v2)?' }],
      options: [{ id: 'o1', text: 'socket()' }, { id: 'o2', text: 'accept()' }],
      answerKey: { optionIds: ['o1'] },
    });
    assert.equal(u2.versioned, true);
    assert.notEqual(u2.question.id, q1Id);
    assert.equal(u2.question.version, 2);
    assert.equal(u2.question.replacesId, q1Id);

    const oldRow = await h.one('SELECT visibility, content_blocks FROM questions WHERE id = $1', [q1Id]);
    assert.equal(oldRow.visibility, 'HIDDEN');
    assert.equal(oldRow.content_blocks[0].value, 'Hàm nào tạo socket TCP?');
  });

  await t.test('FR-09 & FR-12 & FR-13: loc cau hoi, xoa chu de dang dung bi chan, kiem tra ma tran de', async () => {
    const list = await ok(gv1, MSG.QUESTION_LIST, { bank: 'EXAM', topicId, visibility: 'VISIBLE', q: '(v2)' });
    assert.equal(list.total, 1);
    assert.equal(list.items[0].version, 2);

    // Xóa chủ đề đang có câu hỏi -> FORBIDDEN IN_USE kèm questionCount
    const delTopic = await admin.request(MSG.CATALOG_MANAGE, { op: 'delete', topicId });
    expectError(delTopic, 'FORBIDDEN');
    assert.equal(delTopic.body.reason, 'IN_USE');
    assert.ok(delTopic.body.questionCount >= 2);

    // Kiểm tra cơ cấu đề: đang có 1 câu HARD VISIBLE, yêu cầu 3 câu HARD -> thiếu 2
    const m = await ok(gv1, MSG.MATRIX_CHECK, {
      bank: 'EXAM',
      matrix: [{ topicId, easy: 0, medium: 0, hard: 3 }],
    });
    assert.equal(m.ok, false);
    assert.deepEqual(m.shortages, [
      { topicId, topicName: 'Socket TCP', difficulty: 'HARD', needed: 3, available: 1, missing: 2 },
    ]);
  });
});

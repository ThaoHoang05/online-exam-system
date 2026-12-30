'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');

const {
  extractMssvBuiltins,
  evaluateExpression,
  normalizeParamSpec,
  renderParameterizedQuestion,
  validateParameterizedQuestion,
} = require('../param-engine');
const { selectQuestionsForPaper } = require('../question-selector');
const { gradePaper } = require('../grading');
const { MSG } = require('../frame');
const { dispatch } = require('../auth/registry');
require('../questions');
const { PARAM_MCQ_ITEMS, buildAllParamQuestionRows } = require('../../database/seed/param_mcq_bank');

const T1 = '11111111-1111-4111-8111-111111111111';

test('extractMssvBuiltins: trich dung mssv, d1..d4, sum va fallback on dinh cho tai khoan khong co student_no', () => {
  const s1 = extractMssvBuiltins('20230250');
  assert.equal(s1.mssvStr, '20230250');
  assert.deepEqual(s1.vars, {
    mssv: 20230250,
    d1: 0,
    d2: 50,
    d3: 250,
    d4: 250,
    sum: 2 + 0 + 2 + 3 + 0 + 2 + 5 + 0,
  });

  // Giữ nguyên tiền tố chữ khi render {{mssv}} đứng riêng, vẫn trích đúng số để tính toán
  const s2 = extractMssvBuiltins('SV-20229876');
  assert.equal(s2.mssvStr, 'SV-20229876');
  assert.equal(s2.vars.d1, 6);
  assert.equal(s2.vars.d2, 76);
  assert.equal(s2.vars.d3, 876);
  assert.equal(s2.vars.d4, 9876);

  // Giảng viên không có student_no -> fallback 8 chữ số ổn định theo userId
  const fbA = extractMssvBuiltins(null, 'teacher-uuid-01');
  const fbB = extractMssvBuiltins(null, 'teacher-uuid-01');
  assert.match(fbA.mssvStr, /^2023\d{4}$/);
  assert.deepEqual(fbA, fbB);
});

test('evaluateExpression: thu tu uu tien toan tu, ham an toan va chan bieu thuc nguy hiem / chia 0', () => {
  const scope = { mssv: 20230250, d1: 0, d2: 50, d3: 250, d4: 250, sum: 14 };

  assert.equal(evaluateExpression('2 + 3 * 4', scope), 14);
  assert.equal(evaluateExpression('(2 + 3) * 4', scope), 20);
  assert.equal(evaluateExpression('2^(32 - 26) - 2', scope), 62);
  assert.equal(evaluateExpression('-2^2', scope), -4);
  assert.equal(evaluateExpression('(-2)^2', scope), 4);
  assert.equal(evaluateExpression('floor(7 / 2) + ceil(7 / 2)', scope), 3 + 4);
  assert.equal(evaluateExpression('round(10 / 3, 2)', scope), 3.33);
  assert.equal(evaluateExpression('abs(-15) + min(4, 9, 2) + max(1, 8, 3)', scope), 15 + 2 + 8);
  assert.equal(evaluateExpression('log2(1024) + pow(3, 3) + gcd(18, 24)', scope), 10 + 27 + 6);

  // Chặn chia 0, modulo 0, số mũ tràn, biến lạ, code injection
  assert.throws(() => evaluateExpression('10 / d1', scope), /chia cho 0/i);
  assert.throws(() => evaluateExpression('10 % 0', scope), /chia cho 0/i);
  assert.throws(() => evaluateExpression('2^2000', scope), /mũ quá lớn/i);
  assert.throws(() => evaluateExpression('log2(0)', scope), /x > 0/i);
  assert.throws(() => evaluateExpression('unknown_var + 1', scope), /chưa được khai báo/i);
  assert.throws(() => evaluateExpression('process.exit(1)', scope), /không được phép/i);
  assert.throws(() => evaluateExpression('eval(1)', scope), /không được hỗ trợ/i);
});

test('validateParameterizedQuestion: bat chinh xac loi trung dap an dong tai bien d1 = 0 va ngoac loi', () => {
  // Công thức lỗi kinh điển: khi d1 = 0 (vd MSSV 20230000), {{x}} và {{x + d1}} cùng ra 1 giá trị!
  const collidingQuestion = {
    contentBlocks: [{ type: 'text', value: 'Tính x cho sinh viên {{mssv}}:' }],
    options: [
      { id: 'o1', text: '{{x}}' },
      { id: 'o2', text: '{{x + d1}}' },
      { id: 'o3', text: '{{x + 5}}' },
      { id: 'o4', text: '{{x + 10}}' },
    ],
    paramSpec: {
      enabled: true,
      mode: 'MSSV',
      vars: [{ name: 'x', expr: 'd2 + 10' }],
    },
  };

  const bad = validateParameterizedQuestion(collidingQuestion);
  assert.equal(bad.ok, false);
  assert.equal(bad.sampleMssv, '20230000');
  assert.match(bad.error, /bị trùng cùng giá trị/);

  // Sửa thành {{x + d1 + 1}} và tách khoảng an toàn -> vượt qua 105 mẫu MSSV biên
  const fixedQuestion = {
    ...collidingQuestion,
    options: [
      { id: 'o1', text: '{{x}}' },
      { id: 'o2', text: '{{x + d1 + 1}}' },
      { id: 'o3', text: '{{x + 15}}' },
      { id: 'o4', text: '{{x + 30}}' },
    ],
  };
  const good = validateParameterizedQuestion(fixedQuestion);
  assert.equal(good.ok, true);
  assert.equal(good.sampleCount, 105);

  // Bật paramSpec nhưng quên chèn {{...}}
  const noPlaceholder = validateParameterizedQuestion({
    contentBlocks: [{ type: 'text', value: 'Câu hỏi tĩnh không có biến' }],
    options: [{ id: 'o1', text: 'A' }, { id: 'o2', text: 'B' }],
    paramSpec: { enabled: true, mode: 'MSSV', vars: [] },
  });
  assert.equal(noPlaceholder.ok, false);

  // Đặt tên biến đè lên biến hệ thống d2
  assert.throws(() => normalizeParamSpec({ enabled: true, vars: [{ name: 'd2', expr: '10' }] }), /trùng với biến/);

  // Lỗi mở ngoặc {{ không đóng }}
  const unclosed = validateParameterizedQuestion({
    contentBlocks: [{ type: 'text', value: 'MSSV {{mssv bị thiếu ngoặc đóng' }],
    options: [{ id: 'o1', text: '1' }, { id: 'o2', text: '2' }],
    paramSpec: { enabled: true, mode: 'MSSV', vars: [] },
  });
  assert.equal(unclosed.ok, false);
  assert.match(unclosed.error, /ngoặc nhọn/);
});

test('selectQuestionsForPaper + gradePaper: 2 sinh vien MSSV khac nhau nhan 2 de so lieu khac nhau va cham dung 10/10', async () => {
  const paramRow = {
    id: 'q-subnet',
    topic_id: T1,
    difficulty: 'MEDIUM',
    question_type: 'SINGLE_CHOICE',
    version: 1,
    points: 2,
    content_blocks: [
      { type: 'text', value: 'Sinh viên {{mssv}} chia mạng /{{p}}. Số host tối đa là bao nhiêu?' },
    ],
    options: [
      { id: 'o1', content: [{ type: 'text', value: '{{hosts}} host' }] },
      { id: 'o2', content: [{ type: 'text', value: '{{hosts + 2}} host' }] },
      { id: 'o3', content: [{ type: 'text', value: '{{2^(33 - p) - 2}} host' }] },
      { id: 'o4', content: [{ type: 'text', value: '{{32 - p}} host' }] },
    ],
    answer_key: { optionIds: ['o1'] },
    param_spec: {
      enabled: true,
      mode: 'MSSV',
      vars: [
        { name: 'p', expr: '(d2 % 6) + 24' },
        { name: 'hosts', expr: '2^(32 - p) - 2' },
      ],
    },
    explanation: 'Với /{{p}} có {{hosts}} host.',
  };

  // Câu C code thông thường có `{{0}}` nhưng KHÔNG bật param_spec -> phải giữ nguyên 100%, không bị parse nhầm!
  const normalCQuestion = {
    id: 'q-c-array',
    topic_id: T1,
    difficulty: 'EASY',
    question_type: 'SINGLE_CHOICE',
    version: 1,
    points: 2,
    content_blocks: [
      { type: 'text', value: 'Khởi tạo mảng 2 chiều trong C:' },
      { type: 'code', lang: 'c', value: 'int a[2][2] = {{0}};' },
    ],
    options: [
      { id: 'o1', content: [{ type: 'text', value: 'Tất cả phần tử bằng 0' }] },
      { id: 'o2', content: [{ type: 'text', value: 'Lỗi biên dịch' }] },
    ],
    answer_key: { optionIds: ['o1'] },
    param_spec: {},
    explanation: 'Chuẩn C khởi tạo phần tử còn lại bằng 0.',
  };

  const tx = {
    async query(sql) {
      if (sql.includes('FROM topics')) return { rows: [{ id: T1, name: 'IPv4 CIDR', kind: 'TOPIC' }] };
      if (sql.includes('GROUP BY topic_id')) {
        return {
          rows: [
            { topic_id: T1, difficulty: 'EASY', available: 1 },
            { topic_id: T1, difficulty: 'MEDIUM', available: 1 },
          ],
        };
      }
      if (sql.includes('FROM questions')) return { rows: [paramRow, normalCQuestion] };
      throw new Error(`Unexpected SQL: ${sql}`);
    },
  };

  // Sinh viên 1: MSSV 20230250 -> d2 = 50 -> p = (50 % 6) + 24 = 26 -> hosts = 2^6 - 2 = 62
  const paperSv1 = await selectQuestionsForPaper(tx, {
    bank: 'EXAM',
    matrix: [{ topicId: T1, easy: 1, medium: 1, hard: 0 }],
    shuffleQuestions: false,
    shuffleOptions: true,
    studentNo: '20230250',
    rng: () => 0.3,
  });

  // Sinh viên 2: MSSV 20230299 -> d2 = 99 -> p = (99 % 6) + 24 = 27 -> hosts = 2^5 - 2 = 30
  const paperSv2 = await selectQuestionsForPaper(tx, {
    bank: 'EXAM',
    matrix: [{ topicId: T1, easy: 1, medium: 1, hard: 0 }],
    shuffleQuestions: false,
    shuffleOptions: true,
    studentNo: '20230299',
    rng: () => 0.7,
  });

  assert.notEqual(paperSv1.paperFingerprint, paperSv2.paperFingerprint);

  const q1Sv1 = paperSv1.paperQuestions.find((q) => q.id === 'q-subnet');
  const q1Sv2 = paperSv2.paperQuestions.find((q) => q.id === 'q-subnet');

  // Kiểm tra đề sinh viên nhận được đã thay sạch {{...}} thành số cụ thể, không lộ công thức hay đáp án
  assert.equal(q1Sv1.contentBlocks[0].value, 'Sinh viên 20230250 chia mạng /26. Số host tối đa là bao nhiêu?');
  assert.equal(q1Sv2.contentBlocks[0].value, 'Sinh viên 20230299 chia mạng /27. Số host tối đa là bao nhiêu?');
  assert.equal(JSON.stringify(paperSv1.paperQuestions).includes('{{hosts}}'), false);
  assert.equal(q1Sv1.answerKey, undefined);
  assert.equal(q1Sv1.explanation, undefined);

  // Câu C thường có {{0}} vẫn được bảo toàn nguyên vẹn
  const cQuestionSv1 = paperSv1.paperQuestions.find((q) => q.id === 'q-c-array');
  assert.equal(cQuestionSv1.contentBlocks[1].value, 'int a[2][2] = {{0}};');

  // Kiểm tra explanation đã render riêng cho từng sinh viên (phục vụ chế độ Luyện tập)
  assert.equal(paperSv1.explanations['q-subnet'], 'Với /26 có 62 host.');
  assert.equal(paperSv2.explanations['q-subnet'], 'Với /27 có 30 host.');

  // Tìm phương án mang chữ "62 host" của SV1 và "30 host" của SV2 (dù đã xáo thứ tự A/B/C/D khác nhau)
  const rightOptSv1 = q1Sv1.options.find((o) => o.content[0].value === '62 host');
  const rightOptSv2 = q1Sv2.options.find((o) => o.content[0].value === '30 host');
  assert.ok(rightOptSv1);
  assert.ok(rightOptSv2);

  // Chấm điểm bằng gradePaper hiện có: cả 2 sinh viên đều đạt 10/10!
  const grade1 = gradePaper(
    paperSv1.paperQuestions,
    paperSv1.gradingKeys,
    new Map([
      ['q-subnet', [rightOptSv1.id]],
      ['q-c-array', ['o1']],
    ]),
  );
  const grade2 = gradePaper(
    paperSv2.paperQuestions,
    paperSv2.gradingKeys,
    new Map([
      ['q-subnet', [rightOptSv2.id]],
      ['q-c-array', ['o1']],
    ]),
  );

  assert.deepEqual(grade1, { answeredCount: 2, correctCount: 2, totalCount: 2, score: 10 });
  assert.deepEqual(grade2, { answeredCount: 2, correctCount: 2, totalCount: 2, score: 10 });
});

test('36 cau hoi seed tham so hoa (24 tinh toan + 12 cau meo): hop le 100% tren 105 mau MSSV va khong co Lap trinh mang', () => {
  assert.equal(PARAM_MCQ_ITEMS.length, 36);
  const trickCount = PARAM_MCQ_ITEMS.filter((i) => i.seedKey.endsWith('-TRICK')).length;
  const calcCount = PARAM_MCQ_ITEMS.length - trickCount;
  assert.equal(calcCount, 24);
  assert.equal(trickCount, 12);

  const rows = buildAllParamQuestionRows();
  for (const row of rows) {
    // Tuyệt đối không chứa môn Lập trình mạng
    assert.doesNotMatch(row.topicCode, /LTM/i);
    const check = validateParameterizedQuestion(row);
    assert.equal(check.ok, true, `Seed ${row.seedKey} thất bại: ${check.error}`);

    // Render thử trên 2 MSSV thực tế (20230250 và 20230299) -> không còn sót dấu {{ hoặc }}
    for (const mssv of ['20230250', '20230299']) {
      const rendered = renderParameterizedQuestion(row, mssv);
      const dumped = JSON.stringify({
        blocks: rendered.contentBlocks,
        options: rendered.options,
        explanation: rendered.explanation,
      });
      assert.equal(dumped.includes('{{'), false, `${row.seedKey} còn sót {{ với MSSV ${mssv}`);
      assert.equal(dumped.includes('}}'), false, `${row.seedKey} còn sót }} với MSSV ${mssv}`);
    }
  }
});

test('dispatch MSG.QUESTION_CREATE & QUESTION_UPDATE: chan INVALID_PARAM_QUESTION va bao toan paramSpec khi tao version moi', async () => {
  const TEACHER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const Q_OLD_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const Q_NEW_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  let storedRow = null;
  const fakeClient = {
    async query(sql, params) {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
      if (sql.includes('INSERT INTO audit_logs')) return { rows: [] };
      if (sql.includes('SELECT kind FROM topics')) return { rows: [{ kind: 'TOPIC' }] };
      if (sql.includes('SELECT author_id FROM questions')) return { rows: [{ author_id: TEACHER_ID }] };
      if (sql.includes('FOR UPDATE')) {
        return { rows: [{ id: Q_OLD_ID, author_id: TEACHER_ID, used_in_exam: true, version: 1 }] };
      }
      if (sql.includes("SET visibility = 'HIDDEN'")) return { rowCount: 1, rows: [] };
      if (sql.includes('INSERT INTO questions')) {
        const isVersioned = params.length === 12;
        storedRow = {
          id: isVersioned ? Q_NEW_ID : Q_OLD_ID,
          topic_id: params[0],
          author_id: params[1],
          bank: params[2],
          difficulty: params[3],
          question_type: params[4],
          content_blocks: JSON.parse(params[5]),
          options: JSON.parse(params[6]),
          answer_key: JSON.parse(params[7]),
          explanation: params[8],
          param_spec: JSON.parse(params[9]),
          visibility: 'VISIBLE',
          used_in_exam: false,
          version: isVersioned ? params[10] : 1,
          replaces_id: isVersioned ? params[11] : null,
          author_name: 'TS. Nguyễn Minh Tuấn',
          author_login: 'gv01',
          topic_name: 'IPv4 CIDR',
          chapter_id: null,
          chapter_name: null,
          subject_id: null,
          subject_name: 'Mạng máy tính',
        };
        return { rows: [{ id: storedRow.id }] };
      }
      if (sql.includes('FROM questions q')) {
        return { rows: storedRow ? [storedRow] : [] };
      }
      throw new Error(`Unexpected SQL in test: ${sql}`);
    },
    release() {},
  };

  const fakePool = {
    query: (sql, params) => fakeClient.query(sql, params),
    connect: async () => fakeClient,
  };
  const fakeAuth = {
    check: async () => null,
    handles: () => false,
    isOnline: () => true,
  };
  const conn = { connId: 1, ip: '127.0.0.1', auth: { userId: TEACHER_ID, role: 'TEACHER' } };

  // 1. Gửi câu hỏi có đáp án trùng khi d1 = 0 -> bị từ chối với INVALID_PARAM_QUESTION
  let reply1 = null;
  await dispatch(
    { auth: fakeAuth, pool: fakePool },
    conn,
    MSG.QUESTION_CREATE,
    {
      topicId: T1,
      bank: 'EXAM',
      difficulty: 'MEDIUM',
      contentBlocks: [{ type: 'text', value: 'MSSV {{mssv}} tính x:' }],
      options: [
        { id: 'o1', text: '{{d2 + 10}}' },
        { id: 'o2', text: '{{d2 + 10 + d1}}' },
      ],
      answerKey: { optionIds: ['o1'] },
      paramSpec: { enabled: true, mode: 'MSSV', vars: [] },
    },
    (type, payload) => {
      reply1 = { type, payload };
    },
  );
  assert.equal(reply1.type, MSG.ERROR);
  assert.equal(reply1.payload.code, 'INVALID_PARAM_QUESTION');
  assert.equal(reply1.payload.sampleMssv, '20230000');

  // 2. Tạo câu hỏi tham số hợp lệ -> thành công 0x37, trả về paramSpec đầy đủ
  let reply2 = null;
  await dispatch(
    { auth: fakeAuth, pool: fakePool },
    conn,
    MSG.QUESTION_CREATE,
    {
      topicId: T1,
      bank: 'EXAM',
      difficulty: 'MEDIUM',
      contentBlocks: [{ type: 'text', value: 'MSSV {{mssv}} chia mạng /{{p}}:' }],
      options: [
        { id: 'o1', text: '{{2^(32 - p) - 2}} host' },
        { id: 'o2', text: '{{2^(32 - p)}} host' },
      ],
      answerKey: { optionIds: ['o1'] },
      paramSpec: { enabled: true, mode: 'MSSV', vars: [{ name: 'p', expr: '(d2 % 6) + 24' }] },
    },
    (type, payload) => {
      reply2 = { type, payload };
    },
  );
  assert.equal(reply2.type, MSG.QUESTION_CREATE + 1);
  assert.deepEqual(reply2.payload.question.paramSpec, {
    enabled: true,
    mode: 'MSSV',
    vars: [{ name: 'p', expr: '(d2 % 6) + 24' }],
  });

  // 3. Cập nhật câu đã từng dùng thi (used_in_exam = true) -> tự tạo v2 và vẫn giữ nguyên paramSpec mới
  let reply3 = null;
  await dispatch(
    { auth: fakeAuth, pool: fakePool },
    conn,
    MSG.QUESTION_UPDATE,
    {
      questionId: Q_OLD_ID,
      topicId: T1,
      bank: 'EXAM',
      difficulty: 'HARD',
      contentBlocks: [{ type: 'text', value: 'MSSV {{mssv}} chia mạng /{{p}} (bản nâng cấp):' }],
      options: [
        { id: 'o1', text: '{{2^(32 - p) - 2}} host' },
        { id: 'o2', text: '{{2^(32 - p)}} host' },
      ],
      answerKey: { optionIds: ['o1'] },
      paramSpec: { enabled: true, mode: 'MSSV', vars: [{ name: 'p', expr: '(d2 % 5) + 25' }] },
    },
    (type, payload) => {
      reply3 = { type, payload };
    },
  );
  assert.equal(reply3.type, MSG.QUESTION_UPDATE + 1);
  assert.equal(reply3.payload.versioned, true);
  assert.equal(reply3.payload.question.version, 2);
  assert.deepEqual(reply3.payload.question.paramSpec, {
    enabled: true,
    mode: 'MSSV',
    vars: [{ name: 'p', expr: '(d2 % 5) + 25' }],
  });
});


'use strict';
/**
 * Seed 250 sinh viên kiểm thử tải (MSSV & login: 20230000..20230249, tên ngẫu nhiên)
 * cùng 5 phòng thi (LOAD-250-R1..LOAD-250-R5, mỗi phòng 50 SV) mở ngay tại thời điểm chạy lệnh.
 *
 * Cách chạy (từ thư mục gốc repo):
 *   node --env-file=.env.demo database/seed/seed_load_250.js
 *
 * Tùy chọn:
 *   --duration-min 30       Thời lượng làm bài (phút, mặc định 30; đủ cho test duy trì 15 phút)
 *   --duration-sec <giây>   Ghi đè thời lượng bằng giây (vd: --duration-sec 90 để test hết giờ tự nộp NFR-04)
 *   --window-min 60         Cửa sổ đóng phòng tính từ lúc mở (phút, mặc định 60)
 *   --questions 20          Số câu mỗi đề (bội của 5, mặc định 20 = 4 chủ đề × [3E + 1M + 1H])
 *   --start-delay-sec 0     Độ trễ mở phòng (0 = mở RUNNING ngay lúc seed; >0 = để WAITING chờ scheduler mở)
 *   --keep-other-active     Không tự chuyển các phòng RUNNING/PAUSED mẫu khác sang FINISHED
 */
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const { prepareRoom } = require('../../backend/room-scheduler');
const { buildQuestionsForTopics } = require('./question_bank_builder');
const { LECTURERS } = require('./run_seed');

const backendRequire = createRequire(path.join(__dirname, '..', '..', 'backend', 'package.json'));
const { Pool } = backendRequire('pg');
let bcrypt = null;
try {
  bcrypt = backendRequire('bcrypt');
} catch {
  bcrypt = null;
}

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || '123456';
const LOAD_BATCH_ID = '33333333-3333-4333-8333-333333330250';
const ROOM_PREFIX = 'LOAD-250-R';
const STUDENT_START = 20230000;
const STUDENT_COUNT = 250;
const ROOM_COUNT = 5;
const STUDENTS_PER_ROOM = 50;

const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh',
  'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ',
  'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Mai',
];
const MIDDLE_MALE = ['Minh', 'Quốc', 'Đức', 'Gia', 'Tuấn', 'Quang', 'Hải', 'Nhật', 'Trung', 'Tiến', 'Anh', 'Việt'];
const FIRST_MALE = ['Huy', 'Kiệt', 'Minh', 'Đăng', 'Khôi', 'Nam', 'Bảo', 'Dũng', 'Đạt', 'Tùng', 'Quân', 'Kiên', 'Nghĩa', 'Long', 'Phúc', 'Sơn'];
const MIDDLE_FEMALE = ['Minh', 'Gia', 'Khánh', 'Mai', 'Ngọc', 'Phương', 'Bảo', 'Thùy', 'Thu', 'Hải', 'Lan', 'Hoài'];
const FIRST_FEMALE = ['Anh', 'Hân', 'Vy', 'Linh', 'Hà', 'Chi', 'Trâm', 'Dương', 'Trang', 'Yến', 'Duyên', 'Nhung', 'An', 'Quỳnh', 'Châu', 'My'];

function parseArgs(argv) {
  const opts = {
    durationMin: 30,
    durationSec: null,
    windowMin: 60,
    questions: 20,
    startDelaySec: 0,
    keepOtherActive: false,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--duration-min' && argv[i + 1]) opts.durationMin = Number(argv[++i]);
    else if (a === '--duration-sec' && argv[i + 1]) opts.durationSec = Number(argv[++i]);
    else if (a === '--window-min' && argv[i + 1]) opts.windowMin = Number(argv[++i]);
    else if (a === '--questions' && argv[i + 1]) opts.questions = Number(argv[++i]);
    else if (a === '--start-delay-sec' && argv[i + 1]) opts.startDelaySec = Number(argv[++i]);
    else if (a === '--keep-other-active') opts.keepOtherActive = true;
  }
  return opts;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function slugifyName(fullName) {
  const parts = fullName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/[^a-z\s]/g, '')
    .trim()
    .split(/\s+/);
  const last = parts[parts.length - 1] || 'sv';
  const initials = parts.slice(0, -1).map((p) => p[0] || '').join('');
  return `${last}.${initials}`;
}

function generateLoadStudents(startCode = STUDENT_START, count = STUDENT_COUNT) {
  const rand = mulberry32(20230250);
  const out = [];
  for (let i = 0; i < count; i++) {
    const code = String(startCode + i);
    const isFemale = rand() < 0.48;
    const ho = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
    const dem = isFemale
      ? MIDDLE_FEMALE[Math.floor(rand() * MIDDLE_FEMALE.length)]
      : MIDDLE_MALE[Math.floor(rand() * MIDDLE_MALE.length)];
    const ten = isFemale
      ? FIRST_FEMALE[Math.floor(rand() * FIRST_FEMALE.length)]
      : FIRST_MALE[Math.floor(rand() * FIRST_MALE.length)];
    const fullName = `${ho} ${dem} ${ten}`;
    const email = `${slugifyName(fullName)}.${code}@sis.hust.edu.vn`;
    out.push({
      loginName: code,
      studentCode: code,
      fullName,
      email,
    });
  }
  return out;
}

async function ensureBaseCatalogAndQuestions(client, demoHash) {
  // Đảm bảo có ít nhất giảng viên ACTIVE và ngân hàng câu hỏi EXAM (tự bù nếu chưa chạy run_seed.js)
  const teacherIds = {};
  for (const gv of LECTURERS.filter((g) => g.status === 'ACTIVE')) {
    const { rows } = await client.query(
      `INSERT INTO public.users (login_name, display_name, email, password_hash, role, status, must_change_password)
       VALUES ($1, $2, $3, $4, 'TEACHER', 'ACTIVE', false)
       ON CONFLICT ((lower(login_name))) DO UPDATE
         SET status = 'ACTIVE'
       RETURNING id`,
      [gv.login, gv.name, gv.email, demoHash]
    );
    teacherIds[gv.login] = rows[0].id;
  }

  const { rows: [{ cnt: existingQ }] } = await client.query(
    `SELECT count(*)::int AS cnt FROM public.questions WHERE bank = 'EXAM' AND visibility = 'VISIBLE'`
  );

  if (existingQ >= 100) {
    return teacherIds;
  }

  console.log('Chưa có đủ ngân hàng câu hỏi EXAM, đang tự động nạp cây môn học và 2.020 câu hỏi...');
  const subjectsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'subjects.json'), 'utf8'));
  const activeLogins = Object.keys(teacherIds);
  const topicCodeToId = new Map();

  for (let sIdx = 0; sIdx < subjectsData.length; sIdx++) {
    const subj = subjectsData[sIdx];
    const authorId = teacherIds[activeLogins[sIdx % activeLogins.length]];
    const { rows: [sRow] } = await client.query(
      `INSERT INTO public.topics (kind, code, name, description, parent_id, sort_order, created_by)
       VALUES ('SUBJECT', $1, $2, $3, NULL, $4, $5)
       ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
       RETURNING id`,
      [subj.code, subj.name, subj.description || null, sIdx + 1, authorId]
    );
    for (let cIdx = 0; cIdx < subj.chapters.length; cIdx++) {
      const ch = subj.chapters[cIdx];
      const { rows: [cRow] } = await client.query(
        `INSERT INTO public.topics (kind, code, name, parent_id, sort_order, created_by)
         VALUES ('CHAPTER', $1, $2, $3, $4, $5)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [ch.code, ch.name, sRow.id, cIdx + 1, authorId]
      );
      for (let tIdx = 0; tIdx < ch.topics.length; tIdx++) {
        const tp = ch.topics[tIdx];
        const { rows: [tRow] } = await client.query(
          `INSERT INTO public.topics (kind, code, name, parent_id, sort_order, created_by)
           VALUES ('TOPIC', $1, $2, $3, $4, $5)
           ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [tp.code, tp.name, cRow.id, tIdx + 1, authorId]
        );
        topicCodeToId.set(tp.code, tRow.id);
      }
    }
  }

  const built = buildQuestionsForTopics(subjectsData);
  const chunkSize = 250;
  for (let i = 0; i < built.length; i += chunkSize) {
    const chunk = built.slice(i, i + chunkSize);
    const values = [];
    const placeholders = chunk.map((q, idx) => {
      const base = idx * 11;
      values.push(
        topicCodeToId.get(q.topicCode),
        teacherIds[activeLogins[(i + idx) % activeLogins.length]],
        q.bank,
        q.difficulty,
        q.questionType,
        JSON.stringify(q.contentBlocks),
        JSON.stringify(q.options),
        JSON.stringify(q.answerKey),
        JSON.stringify(q.paramSpec || {}),
        q.explanation || null,
        q.points ?? 1
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}::jsonb, $${base + 7}::jsonb, $${base + 8}::jsonb, $${base + 9}::jsonb, $${base + 10}, $${base + 11})`;
    });
    await client.query(
      `INSERT INTO public.questions
         (topic_id, author_id, bank, difficulty, question_type, content_blocks, options, answer_key, param_spec, explanation, points)
       VALUES ${placeholders.join(',\n')}`,
      values
    );
  }
  return teacherIds;
}

async function buildSubjectMatrices(client, targetQuestions) {
  // Tìm các môn học có đủ chủ đề chứa câu hỏi trắc nghiệm EXAM hợp lệ
  const { rows } = await client.query(
    `SELECT
       subj.id AS subject_id,
       subj.code AS subject_code,
       subj.name AS subject_name,
       tp.id AS topic_id,
       count(*) FILTER (WHERE q.difficulty = 'EASY')::int AS easy_avail,
       count(*) FILTER (WHERE q.difficulty = 'MEDIUM')::int AS med_avail,
       count(*) FILTER (WHERE q.difficulty = 'HARD')::int AS hard_avail
     FROM public.topics subj
     JOIN public.topics ch ON ch.parent_id = subj.id AND ch.kind = 'CHAPTER'
     JOIN public.topics tp ON tp.parent_id = ch.id AND tp.kind = 'TOPIC'
     JOIN public.questions q ON q.topic_id = tp.id
     WHERE subj.kind = 'SUBJECT'
       AND q.bank = 'EXAM'
       AND q.visibility = 'VISIBLE'
       AND q.question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE')
       AND jsonb_array_length(q.options) BETWEEN 2 AND 6
     GROUP BY subj.id, subj.code, subj.name, tp.id, tp.sort_order
     ORDER BY subj.sort_order, tp.sort_order`
  );

  const bySubject = new Map();
  for (const r of rows) {
    if (!bySubject.has(r.subject_id)) {
      bySubject.set(r.subject_id, {
        subjectId: r.subject_id,
        subjectCode: r.subject_code,
        subjectName: r.subject_name,
        topics: [],
      });
    }
    bySubject.get(r.subject_id).topics.push(r);
  }

  const plans = [];
  for (const subj of bySubject.values()) {
    const matrix = [];
    let remain = targetQuestions;
    for (const tp of subj.topics) {
      if (remain <= 0) break;
      const e = Math.min(3, tp.easy_avail, remain);
      remain -= e;
      const m = Math.min(1, tp.med_avail, remain);
      remain -= m;
      const h = Math.min(1, tp.hard_avail, remain);
      remain -= h;
      if (e + m + h > 0) {
        matrix.push({ topicId: tp.topic_id, easy: e, medium: m, hard: h });
      }
    }
    if (remain === 0 && matrix.length > 0) {
      plans.push({ ...subj, matrix, questionCount: targetQuestions });
    }
  }

  if (plans.length === 0) {
    throw new Error(`Không tìm được môn học nào đủ ${targetQuestions} câu hỏi trắc nghiệm trong ngân hàng EXAM.`);
  }
  return plans;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('Thiếu DATABASE_URL. Chạy: node --env-file=.env.demo database/seed/seed_load_250.js');
    process.exit(1);
  }

  const opts = parseArgs(process.argv);
  const durationSeconds = opts.durationSec != null
    ? Math.max(30, Math.floor(opts.durationSec))
    : Math.max(60, Math.floor(opts.durationMin * 60));
  const windowSeconds = Math.max(Math.floor(opts.windowMin * 60), durationSeconds + 600);
  const targetQuestions = Math.max(5, Math.min(50, Math.floor(opts.questions)));

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  const client = await pool.connect();
  let createdRoomIds = [];

  try {
    console.log(`Đang chuẩn bị dữ liệu tải 250 SV (${STUDENT_START}..${STUDENT_START + STUDENT_COUNT - 1})...`);
    await client.query('BEGIN');

    let demoHash;
    if (bcrypt) {
      demoHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    } else {
      const { rows } = await client.query(`SELECT crypt($1, gen_salt('bf', 10)) AS h`, [DEMO_PASSWORD]);
      demoHash = rows[0].h;
    }

    const teacherIds = await ensureBaseCatalogAndQuestions(client, demoHash);
    const teacherLogins = Object.keys(teacherIds);

    // 1. Dọn sạch phòng LOAD-250-R* của lần chạy trước để tái chạy lúc nào cũng mở phòng mới tại now()
    const { rows: oldRooms } = await client.query(
      `SELECT id FROM public.exam_rooms WHERE room_code LIKE $1`,
      [`${ROOM_PREFIX}%`]
    );
    if (oldRooms.length > 0) {
      const oldIds = oldRooms.map((r) => r.id);
      await client.query(
        `DELETE FROM public.attempt_answers
         WHERE attempt_id IN (SELECT id FROM public.attempts WHERE room_id = ANY($1::uuid[]))`,
        [oldIds]
      );
      await client.query(`DELETE FROM public.attempts WHERE room_id = ANY($1::uuid[])`, [oldIds]);
      await client.query(`DELETE FROM public.room_pause_history WHERE room_id = ANY($1::uuid[])`, [oldIds]);
      await client.query(`DELETE FROM public.room_participants WHERE room_id = ANY($1::uuid[])`, [oldIds]);
      await client.query(`DELETE FROM public.exam_rooms WHERE id = ANY($1::uuid[])`, [oldIds]);
      console.log(`Đã dọn ${oldIds.length} phòng tải cũ (${ROOM_PREFIX}1..${ROOM_PREFIX}5).`);
    }

    // 2. Giải phóng slot phòng đang RUNNING/PAUSED mẫu (đảm bảo tổng phòng active toàn hệ thống đúng = 5)
    if (!opts.keepOtherActive) {
      await client.query(
        `UPDATE public.room_pause_history
         SET resumed_at = now()
         WHERE resumed_at IS NULL
           AND room_id IN (SELECT id FROM public.exam_rooms WHERE status IN ('RUNNING', 'PAUSED'))`
      );
      const { rowCount: freed } = await client.query(
        `UPDATE public.exam_rooms
         SET status = 'FINISHED',
             finished_at = COALESCE(finished_at, now()),
             paused_at = NULL,
             updated_at = now()
         WHERE status IN ('RUNNING', 'PAUSED')`
      );
      if (freed > 0) {
        console.log(`Đã chuyển ${freed} phòng mẫu đang mở sang FINISHED để nhường đủ 5 slot RUNNING cho ca 250 SV.`);
      }
    }

    // 3. Seed 250 sinh viên 20230000..20230249 (ACTIVE, không bắt đổi mật khẩu, mở khóa nếu từng bị khóa tạm)
    const students = generateLoadStudents(STUDENT_START, STUDENT_COUNT);
    const studentRows = [];
    for (const st of students) {
      const { rows: [u] } = await client.query(
        `INSERT INTO public.users
           (login_name, display_name, email, student_no, password_hash, role, status, must_change_password, failed_login_count, first_failed_at, locked_until)
         VALUES ($1, $2, $3, $4, $5, 'STUDENT', 'ACTIVE', false, 0, NULL, NULL)
         ON CONFLICT ((lower(login_name))) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               email = EXCLUDED.email,
               student_no = EXCLUDED.student_no,
               password_hash = EXCLUDED.password_hash,
               status = 'ACTIVE',
               must_change_password = false,
               failed_login_count = 0,
               first_failed_at = NULL,
               locked_until = NULL
         RETURNING id, login_name, student_no, display_name`,
        [st.loginName, st.fullName, st.email, st.studentCode, demoHash]
      );
      studentRows.push(u);
    }

    // Dọn các phiên đăng nhập cũ của 250 SV này để test mới sạch sẽ
    await client.query(
      `UPDATE public.user_sessions
       SET revoked_at = now(), revoke_reason = 'LOAD_TEST_RESEED'
       WHERE user_id = ANY($1::uuid[]) AND revoked_at IS NULL`,
      [studentRows.map((u) => u.id)]
    );

    // 4. Tạo 5 phòng thi (mỗi phòng 50 SV), lịch mở ngay tại thời điểm chạy lệnh (hoặc +startDelaySec)
    const subjectPlans = await buildSubjectMatrices(client, targetQuestions);
    const baseNowMs = Date.now();
    const startAt = opts.startDelaySec > 0
      ? new Date(baseNowMs + opts.startDelaySec * 1000)
      : new Date(baseNowMs - 1000);
    const closeAt = new Date(startAt.getTime() + windowSeconds * 1000);

    createdRoomIds = [];
    for (let rIdx = 0; rIdx < ROOM_COUNT; rIdx++) {
      const code = `${ROOM_PREFIX}${rIdx + 1}`;
      const plan = subjectPlans[rIdx % subjectPlans.length];
      const ownerLogin = teacherLogins[rIdx % teacherLogins.length];
      const ownerId = teacherIds[ownerLogin];
      const slice = studentRows.slice(rIdx * STUDENTS_PER_ROOM, (rIdx + 1) * STUDENTS_PER_ROOM);
      const firstNo = slice[0].student_no;
      const lastNo = slice[slice.length - 1].student_no;
      const title = `[Load 250] Ca kiểm thử ${plan.subjectName} — Phòng ${rIdx + 1} (${firstNo}-${lastNo})`;

      const { rows: [room] } = await client.query(
        `INSERT INTO public.exam_rooms
           (room_code, title, owner_id, subject_id, status,
            scheduled_start_at, scheduled_close_at,
            duration_seconds, draw_lead_minutes, shuffle_questions, allow_review,
            max_participants, question_count, pass_score, matrix_config,
            batch_id, batch_index)
         VALUES ($1, $2, $3, $4, 'WAITING',
                 $5, $6,
                 $7, 10, true, true,
                 50, $8, 5.0, $9::jsonb,
                 $10, $11)
         RETURNING id, room_code`,
        [
          code,
          title,
          ownerId,
          plan.subjectId,
          startAt,
          closeAt,
          durationSeconds,
          plan.questionCount,
          JSON.stringify(plan.matrix),
          LOAD_BATCH_ID,
          rIdx + 1,
        ]
      );

      // Batch insert 50 participants cho phòng này
      const pVals = [];
      const pPlaceholders = slice.map((u, idx) => {
        const base = idx * 4;
        pVals.push(room.id, u.id, 'REGISTERED', ownerId);
        return `($${base + 1}, $${base + 2}, $${base + 3}, 'EXCEL', $${base + 4})`;
      });
      await client.query(
        `INSERT INTO public.room_participants (room_id, user_id, status, added_source, added_by)
         VALUES ${pPlaceholders.join(', ')}`,
        pVals
      );

      createdRoomIds.push({
        id: room.id,
        code: room.room_code,
        subjectName: plan.subjectName,
        ownerLogin,
        firstNo,
        lastNo,
      });
    }

    await client.query('COMMIT');

    // 5. Gọi chính prepareRoom() của backend để sinh 250 đề riêng và kích hoạt cả 5 phòng sang RUNNING ngay!
    console.log('Đang rút 250 đề thi riêng và kích hoạt 5 phòng...');
    for (const r of createdRoomIds) {
      const prep = await prepareRoom(pool, r.id, null, null);
      r.started = prep.started;
      r.preparedCount = prep.preparedCount ?? STUDENTS_PER_ROOM;
    }

    const { rows: verifyRooms } = await pool.query(
      `SELECT room_code, status, question_count, duration_seconds,
              scheduled_start_at, scheduled_close_at,
              (SELECT count(*)::int FROM public.attempts a WHERE a.room_id = exam_rooms.id) AS attempts_cnt,
              (SELECT count(*)::int FROM public.attempts a WHERE a.room_id = exam_rooms.id AND a.status = 'IN_PROGRESS') AS in_progress_cnt
       FROM public.exam_rooms
       WHERE room_code LIKE $1
       ORDER BY room_code`,
      [`${ROOM_PREFIX}%`]
    );

    console.log('\n=== SEED CA TẢI 250 SINH VIÊN HOÀN TẤT ===');
    console.log(`Tài khoản SV : ${STUDENT_START} .. ${STUDENT_START + STUDENT_COUNT - 1} (250 SV ACTIVE)`);
    console.log(`Mật khẩu     : ${DEMO_PASSWORD}`);
    console.log(`Thời lượng   : ${durationSeconds}s (${(durationSeconds / 60).toFixed(1)} phút) | Cửa sổ đóng: ${closeAt.toISOString()}`);
    console.log('--------------------------------------------------------------------------------');
    for (const vr of verifyRooms) {
      const meta = createdRoomIds.find((x) => x.code === vr.room_code);
      console.log(
        `${vr.room_code.padEnd(12)} | status=${vr.status.padEnd(8)} | SV=${meta.firstNo}..${meta.lastNo} `
        + `| câu=${vr.question_count} | đề=${vr.attempts_cnt} (IN_PROGRESS=${vr.in_progress_cnt}) | GV=${meta.ownerLogin}`
      );
    }
    console.log('--------------------------------------------------------------------------------');
    console.log('Lệnh chạy 250 bot (nhớ bật gateway với cờ -i 0: ./gateway/server -i 0 5500):');
    console.log(`  python3 gateway/test/load_bot.py --bots 250 --password ${DEMO_PASSWORD} --submit-mode sync --verify-db`);
    console.log('Hoặc kiểm tra duy trì kết nối 15 phút (900s) rồi nộp đồng loạt:');
    console.log(`  python3 gateway/test/load_bot.py --bots 250 --password ${DEMO_PASSWORD} --hold-sec 900 --submit-mode sync --verify-db`);
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    console.error('Seed load 250 failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

'use strict';
/**
 * ChiiExam Seed Runner for the 10-table PostgreSQL schema (database/new_migrations).
 *
 * Dataset summary:
 *   - 10 Lecturers  (gv01..gv10: 8 ACTIVE, 2 PENDING)
 *   - 200 Students  (sv001..sv200: 195 ACTIVE, 5 LOCKED, unique random MSSV 20220000..20229999)
 *   - 6 Subjects    (34 chapters, 101 topics — excludes Lập trình mạng)
 *   - 2,020 Questions (20/topic: 10 EASY, 6 MEDIUM, 4 HARD; 12 EXAM + 8 PRACTICE)
 *   - 8 Sample Exam Rooms (3 CLOSED, 3 RUNNING <= 5 global limit, 2 WAITING)
 *     with 32-45 rostered students each + submitted attempts on CLOSED rooms.
 *
 * Works with BOTH PostgreSQL Local/Docker AND Supabase!
 * Usage:
 *   node --env-file=.env database/seed/run_seed.js
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { createRequire } = require('node:module');
const { buildQuestionsForTopics } = require('./question_bank_builder');

const DEMO_PASSWORD = process.env.DEMO_PASSWORD || 'ExamDemo123';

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

function shuffle(arr, rand) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

// Ordinary Vietnamese name pools (strictly excluding team member names).
const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh',
  'Phan', 'Vũ', 'Võ', 'Đặng', 'Bùi', 'Đỗ',
  'Hồ', 'Ngô', 'Dương', 'Lý', 'Đinh', 'Mai',
];

const MIDDLE_MALE = ['Minh', 'Quốc', 'Đức', 'Gia', 'Tuấn', 'Quang', 'Hải', 'Nhật', 'Trung', 'Tiến', 'Anh', 'Việt'];
const FIRST_MALE = ['Huy', 'Kiệt', 'Minh', 'Đăng', 'Khôi', 'Nam', 'Bảo', 'Dũng', 'Đạt', 'Tùng', 'Quân', 'Kiên', 'Nghĩa', 'Long', 'Phúc', 'Sơn'];

const MIDDLE_FEMALE = ['Minh', 'Gia', 'Khánh', 'Mai', 'Ngọc', 'Phương', 'Bảo', 'Thùy', 'Thu', 'Hải', 'Lan', 'Hoài'];
const FIRST_FEMALE = ['Anh', 'Hân', 'Vy', 'Linh', 'Hà', 'Chi', 'Trâm', 'Dương', 'Trang', 'Yến', 'Duyên', 'Nhung', 'An', 'Quỳnh', 'Châu', 'My'];

const LECTURERS = [
  { login: 'gv01', name: 'TS. Nguyễn Minh Tuấn', email: 'tuan.nm@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv02', name: 'ThS. Trần Lan Anh', email: 'anh.tl@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv03', name: 'PGS.TS. Lê Đức Hùng', email: 'hung.ld@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv04', name: 'TS. Phạm Quốc Dũng', email: 'dung.pq@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv05', name: 'ThS. Vũ Phương Chi', email: 'chi.vp@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv06', name: 'TS. Hoàng Việt Cường', email: 'cuong.hv@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv07', name: 'ThS. Đỗ Thu Hà', email: 'ha.dt@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv08', name: 'TS. Phan Trọng Nghĩa', email: 'nghia.pt@hust.edu.vn', status: 'ACTIVE' },
  { login: 'gv09', name: 'TS. Bùi Quang Hải', email: 'hai.bq@hust.edu.vn', status: 'PENDING' },
  { login: 'gv10', name: 'ThS. Ngô Bảo Trâm', email: 'tram.nb@hust.edu.vn', status: 'PENDING' },
];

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

function generateStudents(count = 200) {
  const rand = mulberry32(20220200);
  const usedMssv = new Set();
  const students = [];

  for (let i = 0; i < count; i++) {
    let mssv;
    do {
      mssv = String(20220000 + Math.floor(rand() * 10000));
    } while (usedMssv.has(mssv));
    usedMssv.add(mssv);

    const isFemale = i % 2 === 1;
    const ho = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
    const dem = isFemale
      ? MIDDLE_FEMALE[Math.floor(rand() * MIDDLE_FEMALE.length)]
      : MIDDLE_MALE[Math.floor(rand() * MIDDLE_MALE.length)];
    const ten = isFemale
      ? FIRST_FEMALE[Math.floor(rand() * FIRST_FEMALE.length)]
      : FIRST_MALE[Math.floor(rand() * FIRST_MALE.length)];
    const fullName = `${ho} ${dem} ${ten}`;
    const loginName = `sv${String(i + 1).padStart(3, '0')}`;
    const email = `${slugifyName(fullName)}${mssv.slice(2)}@sis.hust.edu.vn`;
    // 5 locked accounts spread across the roster for Admin view
    const status = (i + 1) % 40 === 0 ? 'LOCKED' : 'ACTIVE';

    students.push({ loginName, fullName, email, studentCode: mssv, status });
  }
  return students;
}

async function batchInsertQuestions(client, rows, chunkSize = 250) {
  let inserted = 0;
  for (let i = 0; i < rows.length; i += chunkSize) {
    const chunk = rows.slice(i, i + chunkSize);
    const values = [];
    const placeholders = chunk.map((r, idx) => {
      const base = idx * 11;
      values.push(
        r.topicId,
        r.authorId,
        r.bank,
        r.difficulty,
        r.questionType,
        JSON.stringify(r.contentBlocks),
        JSON.stringify(r.options),
        JSON.stringify(r.answerKey),
        JSON.stringify(r.paramSpec || {}),
        r.explanation || null,
        r.points ?? 1
      );
      return `($${base + 1}, $${base + 2}, $${base + 3}, $${base + 4}, $${base + 5}, $${base + 6}::jsonb, $${base + 7}::jsonb, $${base + 8}::jsonb, $${base + 9}::jsonb, $${base + 10}, $${base + 11})`;
    });

    await client.query(
      `INSERT INTO public.questions
         (topic_id, author_id, bank, difficulty, question_type, content_blocks, options, answer_key, param_spec, explanation, points)
       VALUES ${placeholders.join(',\n')}`,
      values
    );
    inserted += chunk.length;
  }
  return inserted;
}

async function main() {
  if (!process.env.DATABASE_URL) {
    console.error('DATABASE_URL is not set. Run: node --env-file=.env database/seed/run_seed.js');
    process.exit(1);
  }

  // Load `pg` and `bcrypt` from backend/node_modules so no extra root install is needed.
  const backendRequire = createRequire(path.join(__dirname, '..', '..', 'backend', 'package.json'));
  const { Pool } = backendRequire('pg');
  let bcrypt;
  try {
    bcrypt = backendRequire('bcrypt');
  } catch {
    bcrypt = null;
  }

  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  const client = await pool.connect();
  const roomRand = mulberry32(20261229);

  try {
    console.log('Starting ChiiExam seed...');
    await client.query('BEGIN');

    // Hash demo password ONCE (cost 10) for fast bulk seeding
    let demoHash;
    if (bcrypt) {
      demoHash = await bcrypt.hash(DEMO_PASSWORD, 10);
    } else {
      const { rows } = await client.query(`SELECT crypt($1, gen_salt('bf', 10)) AS h`, [DEMO_PASSWORD]);
      demoHash = rows[0].h;
    }

    // 1. Seed 10 lecturers (8 ACTIVE + 2 PENDING)
    const teacherIds = {};
    for (const gv of LECTURERS) {
      const { rows } = await client.query(
        `INSERT INTO public.users (login_name, display_name, email, password_hash, role, status, must_change_password)
         VALUES ($1, $2, $3, $4, 'TEACHER', $5, false)
         ON CONFLICT ((lower(login_name))) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               email = EXCLUDED.email,
               status = EXCLUDED.status
         RETURNING id`,
        [gv.login, gv.name, gv.email, demoHash, gv.status]
      );
      teacherIds[gv.login] = rows[0].id;
    }
    const activeTeacherLogins = LECTURERS.filter((g) => g.status === 'ACTIVE').map((g) => g.login);
    const mainTeacherId = teacherIds.gv01;

    // 2. Seed 200 students (sv001..sv200, unique random MSSV 20220000..20229999)
    const studentsDef = generateStudents(200);
    const studentIds = [];
    for (const st of studentsDef) {
      const { rows } = await client.query(
        `INSERT INTO public.users (login_name, display_name, email, student_no, password_hash, role, status, must_change_password)
         VALUES ($1, $2, $3, $4, $5, 'STUDENT', $6, false)
         ON CONFLICT ((lower(login_name))) DO UPDATE
           SET display_name = EXCLUDED.display_name,
               email = EXCLUDED.email,
               student_no = EXCLUDED.student_no,
               status = EXCLUDED.status
         RETURNING id`,
        [st.loginName, st.fullName, st.email, st.studentCode, demoHash, st.status]
      );
      studentIds.push({ id: rows[0].id, studentCode: st.studentCode, fullName: st.fullName });
    }
    console.log(`Seeded lecturers (${LECTURERS.length}) and students (${studentIds.length}).`);

    // 3. Seed 3-level topics tree (6 subjects -> 34 chapters -> 101 topics)
    const subjectsData = JSON.parse(fs.readFileSync(path.join(__dirname, 'subjects.json'), 'utf8'));
    const topicCodeToId = new Map();
    const subjectCodeToId = new Map();
    let chapterCount = 0;
    let topicCount = 0;

    for (let sIdx = 0; sIdx < subjectsData.length; sIdx++) {
      const subj = subjectsData[sIdx];
      const authorId = teacherIds[activeTeacherLogins[sIdx % activeTeacherLogins.length]];
      const { rows: [sRow] } = await client.query(
        `INSERT INTO public.topics (kind, code, name, description, parent_id, sort_order, created_by)
         VALUES ('SUBJECT', $1, $2, $3, NULL, $4, $5)
         ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name, description = EXCLUDED.description
         RETURNING id`,
        [subj.code, subj.name, subj.description || null, sIdx + 1, authorId]
      );
      subjectCodeToId.set(subj.code, sRow.id);

      for (let cIdx = 0; cIdx < subj.chapters.length; cIdx++) {
        const ch = subj.chapters[cIdx];
        chapterCount++;
        const { rows: [cRow] } = await client.query(
          `INSERT INTO public.topics (kind, code, name, parent_id, sort_order, created_by)
           VALUES ('CHAPTER', $1, $2, $3, $4, $5)
           ON CONFLICT (code) DO UPDATE SET name = EXCLUDED.name
           RETURNING id`,
          [ch.code, ch.name, sRow.id, cIdx + 1, authorId]
        );

        for (let tIdx = 0; tIdx < ch.topics.length; tIdx++) {
          const tp = ch.topics[tIdx];
          topicCount++;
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
    console.log(`Seeded topics tree: ${subjectsData.length} subjects, ${chapterCount} chapters, ${topicCount} topics.`);

    // 4. Seed 2,020 questions (20/topic: 10 EASY, 6 MEDIUM, 4 HARD) — idempotent guard
    const { rows: [{ cnt: existingQ }] } = await client.query(`SELECT count(*)::int AS cnt FROM public.questions`);
    let insertedQ = 0;

    if (existingQ === 0) {
      const builtQuestions = buildQuestionsForTopics(subjectsData);
      const rowsToInsert = builtQuestions.map((q, idx) => ({
        topicId: topicCodeToId.get(q.topicCode),
        authorId: teacherIds[activeTeacherLogins[idx % activeTeacherLogins.length]] || mainTeacherId,
        bank: q.bank,
        difficulty: q.difficulty,
        questionType: q.questionType,
        contentBlocks: q.contentBlocks,
        options: q.options,
        answerKey: q.answerKey,
        paramSpec: q.paramSpec || {},
        explanation: q.explanation || null,
        points: q.points ?? 1,
      }));
      insertedQ = await batchInsertQuestions(client, rowsToInsert, 250);
    }
    console.log(`Questions: existing=${existingQ}, inserted=${insertedQ}.`);

    // 5. Seed 8 sample exam rooms (2 FINISHED, 1 CLOSED, 2 RUNNING, 1 PAUSED, 2 WAITING in 1 batch)
    //    Active slot usage = 2 RUNNING + 1 PAUSED = 3 / 5 (<= global limit 5).
    //    WAITING batch demonstrates 1 import of 75 students split into 2 rooms (50 + 25).
    const waitingBatchId = '22222222-2222-4222-8222-222222222201';
    const roomsDef = [
      { code: 'MMT-GK01', title: 'Giữa kỳ Mạng máy tính (Tầng 1-3)', owner: 'gv01', subject: 'SUBJ-MMT', status: 'FINISHED', duration: 2400, qCount: 20, allowReview: true, rosterCount: 45, offsetHours: -96, windowHours: 2, finished: true },
      { code: 'CSDL-QZ2', title: 'Kiểm tra SQL & Thiết kế E-R', owner: 'gv02', subject: 'SUBJ-CSDL', status: 'FINISHED', duration: 1800, qCount: 15, allowReview: true, rosterCount: 40, offsetHours: -72, windowHours: 1.5, finished: true },
      { code: 'CTDL-QZ1', title: 'Quiz Độ phức tạp & Cây BST', owner: 'gv04', subject: 'SUBJ-CTDL', status: 'CLOSED', duration: 1500, qCount: 15, allowReview: false, rosterCount: 38, offsetHours: -48, windowHours: 1.5, closedReason: 'Phát hiện lỗi đề ở câu 7, chủ động đóng phòng và bảo lưu kết quả.' },
      { code: 'MMT-RUN1', title: 'Kiểm tra IPv4/CIDR & Định tuyến', owner: 'gv01', subject: 'SUBJ-MMT', status: 'RUNNING', duration: 2700, qCount: 20, allowReview: true, rosterCount: 40, offsetHours: -0.25, windowHours: 2 },
      { code: 'HDH-RUN2', title: 'Thực hành Tiến trình & Lập lịch CPU', owner: 'gv03', subject: 'SUBJ-HDH', status: 'RUNNING', duration: 2400, qCount: 20, allowReview: true, rosterCount: 36, offsetHours: -0.2, windowHours: 2 },
      { code: 'KTMT-PAU3', title: 'Kiểm tra Pipeline & Bộ nhớ Cache', owner: 'gv06', subject: 'SUBJ-KTMT', status: 'PAUSED', duration: 2100, qCount: 18, allowReview: true, rosterCount: 32, offsetHours: -0.15, windowHours: 2, paused: true },
      { code: 'CSDL-W01', title: 'Cuối kỳ Cơ sở dữ liệu — Phòng 1', owner: 'gv07', subject: 'SUBJ-CSDL', status: 'WAITING', duration: 3600, qCount: 30, allowReview: false, rosterCount: 50, offsetHours: 48, windowHours: 2, batchId: waitingBatchId, batchIndex: 1 },
      { code: 'CSDL-W02', title: 'Cuối kỳ Cơ sở dữ liệu — Phòng 2', owner: 'gv07', subject: 'SUBJ-CSDL', status: 'WAITING', duration: 3600, qCount: 30, allowReview: false, rosterCount: 25, offsetHours: 48, windowHours: 2, batchId: waitingBatchId, batchIndex: 2 },
    ];

    // Check whether 007 columns exist before populating them (safe on both 006 and 007).
    const { rows: roomCols } = await client.query(
      `SELECT column_name FROM information_schema.columns WHERE table_schema = 'public' AND table_name = 'exam_rooms'`
    );
    const has007 = roomCols.some((c) => c.column_name === 'batch_id');

    const batchRosterPool = shuffle(studentIds, roomRand).slice(0, 75);

    for (const r of roomsDef) {
      const startAt = new Date(Date.now() + r.offsetHours * 3600 * 1000);
      const closeAt = new Date(startAt.getTime() + r.windowHours * 3600 * 1000);
      const endsAt = r.status === 'WAITING' ? null : closeAt;
      const pausedAt = r.paused ? new Date(Date.now() - 3 * 60 * 1000) : null;
      const finishedAt = r.finished ? closeAt : null;
      const closedAt = r.status === 'CLOSED' ? closeAt : null;

      let roomRow;
      if (has007) {
        ({ rows: [roomRow] } = await client.query(
          `INSERT INTO public.exam_rooms
             (room_code, title, owner_id, subject_id, status, scheduled_start_at, scheduled_close_at, started_at, ends_at, paused_at, finished_at, closed_at, closed_by, closed_reason, duration_seconds, question_count, allow_review, batch_id, batch_index)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19)
           ON CONFLICT (room_code) DO UPDATE SET title = EXCLUDED.title, status = EXCLUDED.status
           RETURNING id`,
          [
            r.code,
            r.title,
            teacherIds[r.owner],
            subjectCodeToId.get(r.subject),
            r.status,
            startAt,
            closeAt,
            r.status === 'WAITING' ? null : startAt,
            endsAt,
            pausedAt,
            finishedAt,
            closedAt,
            r.status === 'CLOSED' ? teacherIds[r.owner] : null,
            r.closedReason || null,
            r.duration,
            r.qCount,
            r.allowReview,
            r.batchId || null,
            r.batchIndex || null,
          ]
        ));
      } else {
        ({ rows: [roomRow] } = await client.query(
          `INSERT INTO public.exam_rooms
             (room_code, title, owner_id, subject_id, status, scheduled_start_at, scheduled_close_at, started_at, ends_at, duration_seconds, question_count, allow_review)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
           ON CONFLICT (room_code) DO UPDATE SET title = EXCLUDED.title, status = EXCLUDED.status
           RETURNING id`,
          [
            r.code,
            r.title,
            teacherIds[r.owner],
            subjectCodeToId.get(r.subject),
            r.status,
            startAt,
            closeAt,
            r.status === 'WAITING' ? null : startAt,
            endsAt,
            r.duration,
            r.qCount,
            r.allowReview,
          ]
        ));
      }

      if (has007 && r.paused) {
        await client.query(
          `INSERT INTO public.room_pause_history (room_id, paused_at, paused_by, reason)
           VALUES ($1, $2, $3, $4)
           ON CONFLICT (room_id) WHERE resumed_at IS NULL DO NOTHING`,
          [roomRow.id, pausedAt, teacherIds[r.owner], 'Tạm dừng kiểm tra sự cố mạng cục bộ.']
        );
      }

      // Batch rooms partition 75 distinct students into 50 + 25; other rooms pick 32-45 randomly.
      const roster = r.batchId
        ? batchRosterPool.slice(r.batchIndex === 1 ? 0 : 50, r.batchIndex === 1 ? 50 : 75)
        : shuffle(studentIds, roomRand).slice(0, r.rosterCount);
      for (const st of roster) {
        await client.query(
          `INSERT INTO public.room_participants (room_id, user_id, status)
           VALUES ($1, $2, $3)
           ON CONFLICT (room_id, user_id) DO NOTHING`,
          [roomRow.id, st.id, r.status === 'WAITING' ? 'REGISTERED' : 'JOINED']
        );
      }

      // Realistic sample submitted attempts for FINISHED & CLOSED rooms
      if (r.status === 'FINISHED' || r.status === 'CLOSED') {
        for (let i = 0; i < roster.length; i++) {
          const st = roster[i];
          const minCorrect = Math.floor(r.qCount * 0.35);
          const correct = minCorrect + ((i * 7 + st.studentCode.charCodeAt(7)) % (r.qCount - minCorrect + 1));
          const answered = Math.min(r.qCount, correct + (i % 3));
          const score = Math.round((correct / r.qCount) * 1000) / 100;
          const submittedAt = new Date(startAt.getTime() + (8 + (i % 15)) * 60 * 1000);
          const fp = crypto.createHash('sha256').update(`${r.code}:${st.studentCode}`).digest('hex').slice(0, 32);

          await client.query(
            `INSERT INTO public.attempts
               (kind, room_id, user_id, status, pass_score_snapshot, paper_fingerprint, started_at, ends_at, submitted_at, answered_count, correct_count, total_count, score, passed)
             VALUES ('EXAM', $1, $2, 'SUBMITTED', 5.0, $3, $4, $5, $6, $7, $8, $9, $10, $11)
             ON CONFLICT (room_id, user_id) WHERE kind = 'EXAM' DO NOTHING`,
            [roomRow.id, st.id, fp, startAt, endsAt, submittedAt, answered, correct, r.qCount, score, score >= 5.0]
          );
        }
      }
    }

    await client.query('COMMIT');
    console.log('Seed completed successfully!');
    console.log(`Demo password for gv01..gv10 and sv001..sv200: ${DEMO_PASSWORD}`);
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Seed failed:', err);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  main();
}

module.exports = { LECTURERS, generateStudents };

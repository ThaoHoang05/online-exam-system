'use strict';

/*
 * CV-22: Danh sách và chi tiết phòng thi.
 * Các thao tác tạo/sửa phòng, roster, lifecycle và timer sẽ được bổ sung
 * trong các phần tiếp theo của module này.
 */

const crypto = require('node:crypto');
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { register } = require('./auth/registry');
const { audit } = require('./audit');
const { sealResult, openResult } = require('./result-crypto');
const { checkMatrix } = require('./question-selector');
const { assertUuid } = require('./auth/scope');

const badRequest = () => new RequestError('BAD_REQUEST');

function formatRoom(row) {
  return {
    id: row.id,
    roomCode: row.room_code,
    title: row.title,
    ownerId: row.owner_id,
    ownerName: row.owner_name,
    subjectId: row.subject_id,
    subjectName: row.subject_name,
    status: row.status,
    batchId: row.batch_id,
    batchIndex: row.batch_index,
    batchTotal: row.batch_total ?? null,
    scheduledStartAt: row.scheduled_start_at,
    scheduledCloseAt: row.scheduled_close_at,
    startedAt: row.started_at,
    endsAt: row.ends_at,
    pausedAt: row.paused_at,
    finishedAt: row.finished_at,
    closedAt: row.closed_at,
    closedByName: row.closed_by_name,
    closedReason: row.closed_reason,
    durationSeconds: row.duration_seconds,
    extraSeconds: row.extra_seconds,
    drawLeadMinutes: row.draw_lead_minutes,
    shuffleQuestions: row.shuffle_questions,
    allowReview: row.allow_review,
    questionCount: row.question_count,
    maxParticipants: row.max_participants,
    participantCount: row.participant_count,
    myAttemptStatus: row.my_attempt_status ?? null,
  };
}

/** Kèm lý do phòng chờ chưa sinh được đề, chỉ dành cho người quản lý phòng. */
function withPrepareError(row) {
  return { ...formatRoom(row), prepareError: row.status === 'WAITING' ? prepareErrors.get(row.id) ?? null : null };
}

const ROOM_SELECT = `
  SELECT
    r.id,
    r.room_code,
    r.title,
    r.owner_id,
    owner.display_name AS owner_name,
    r.subject_id,
    subject.name AS subject_name,
    r.status,
    r.batch_id,
    r.batch_index,
    r.scheduled_start_at,
    r.scheduled_close_at,
    r.started_at,
    r.ends_at,
    r.paused_at,
    r.finished_at,
    r.closed_at,
    closer.display_name AS closed_by_name,
    r.closed_reason,
    r.duration_seconds,
    r.extra_seconds,
    r.draw_lead_minutes,
    r.shuffle_questions,
    r.allow_review,
    r.question_count,
    r.max_participants,
    r.matrix_config,
    (
      SELECT count(*)::int
      FROM room_participants rp
      WHERE rp.room_id = r.id AND rp.status <> 'KICKED'
    ) AS participant_count,
    (
      SELECT a.status
      FROM attempts a
      WHERE a.room_id = r.id AND a.user_id = $1 AND a.kind = 'EXAM'
      LIMIT 1
    ) AS my_attempt_status,
    (
      SELECT count(*)::int
      FROM exam_rooms sibling
      WHERE sibling.batch_id = r.batch_id
    ) AS batch_total
  FROM exam_rooms r
  JOIN users owner ON owner.id = r.owner_id
  LEFT JOIN topics subject ON subject.id = r.subject_id
  LEFT JOIN users closer ON closer.id = r.closed_by
`;

async function listRooms(ctx, body = {}) {
  const scope = body.scope ?? 'MINE';
  const status = body.status ?? 'ALL';
  const query = typeof body.query === 'string' ? body.query.trim() : '';

  if (!['MINE', 'ALL', 'STUDENT'].includes(scope)) throw badRequest();
  if (!['ALL', 'WAITING', 'RUNNING', 'PAUSED', 'FINISHED', 'CLOSED'].includes(status)) {
    throw badRequest();
  }
  if (query.length > 120 || query.includes('\0')) throw badRequest();

  const values = [ctx.user.id];
  const conditions = [];

  if (ctx.user.role === 'STUDENT') {
    if (scope !== 'STUDENT' && scope !== 'MINE') throw new RequestError('FORBIDDEN');
    conditions.push(`
      EXISTS (
        SELECT 1 FROM room_participants rp
        WHERE rp.room_id = r.id
          AND rp.user_id = $1
          AND rp.status <> 'KICKED'
      )
    `);
  } else if (ctx.user.role === 'TEACHER') {
    if (scope === 'ALL' || scope === 'STUDENT') throw new RequestError('FORBIDDEN');
    conditions.push('r.owner_id = $1');
  } else if (ctx.user.role !== 'ADMIN') {
    throw new RequestError('FORBIDDEN');
  } else if (scope === 'MINE') {
    conditions.push('r.owner_id = $1');
  }

  if (status !== 'ALL') {
    values.push(status);
    conditions.push(`r.status = $${values.length}`);
  }

  if (query) {
    values.push(`%${query.replace(/[\\%_]/g, '\\$&')}%`);
    const n = values.length;
    conditions.push(`(
      r.room_code ILIKE $${n} ESCAPE '\\'
      OR r.title ILIKE $${n} ESCAPE '\\'
      OR owner.display_name ILIKE $${n} ESCAPE '\\'
      OR subject.name ILIKE $${n} ESCAPE '\\'
    )`);
  }

  const where = conditions.length ? `WHERE ${conditions.join(' AND ')}` : '';

  const { rows } = await ctx.db.query(
    `${ROOM_SELECT}
     ${where}
     ORDER BY
       CASE r.status
         WHEN 'RUNNING' THEN 1
         WHEN 'PAUSED' THEN 2
         WHEN 'WAITING' THEN 3
         WHEN 'FINISHED' THEN 4
         ELSE 5
       END,
       r.scheduled_start_at ASC NULLS LAST,
       r.created_at DESC`,
    values,
  );

  const { rows: [{ active_slots: activeSlots, max_slots: maxSlots }] } = await ctx.db.query(`
    SELECT
      count(*) FILTER (WHERE status IN ('RUNNING', 'PAUSED'))::int AS active_slots,
      ${MAX_CONCURRENT_ROOMS}::int AS max_slots
    FROM exam_rooms
    WHERE status IN ('RUNNING', 'PAUSED')
  `);

  return {
    rooms: rows.map((row) => (ctx.user.role === 'STUDENT' ? formatRoom(row) : withPrepareError(row))),
    systemActiveSlots: activeSlots,
    maxRunningRooms: maxSlots,
  };
}

async function getRoomDetail(ctx, body = {}) {
  const roomId = body.roomId;
  assertUuid(roomId);

  const { rows: [room] } = await ctx.db.query(
    `${ROOM_SELECT} WHERE r.id = $2`,
    [ctx.user.id, roomId],
  );

  if (!room) throw new RequestError('NOT_FOUND');

  const isStudent = ctx.user.role === 'STUDENT';
  const isAdmin = ctx.user.role === 'ADMIN';

  if (isStudent) {
    const { rows: [membership] } = await ctx.db.query(
      `UPDATE room_participants
       SET status = 'JOINED',
           joined_at = COALESCE(joined_at, now()),
           last_seen_at = now()
       WHERE room_id = $1
         AND user_id = $2
         AND status <> 'KICKED'
       RETURNING id`,
      [roomId, ctx.user.id],
    );
    if (!membership) throw new RequestError('FORBIDDEN');
  } else if (!isAdmin && room.owner_id !== ctx.user.id) {
    throw new RequestError('FORBIDDEN');
  }

  const participantSql = `
    SELECT
      rp.id,
      rp.user_id,
      u.display_name AS full_name,
      u.student_no AS student_code,
      u.email,
      rp.status,
      rp.added_source,
      rp.extra_seconds,
      (
        SELECT count(*)::int
        FROM attempt_answers aa
        JOIN attempts ans_a ON ans_a.id = aa.attempt_id
        WHERE ans_a.room_id = rp.room_id
          AND ans_a.user_id = rp.user_id
          AND ans_a.kind = 'EXAM'
      ) AS saved_answers,
      a.id AS attempt_id,
      a.status AS attempt_status,
      a.started_at AS attempt_started_at,
      a.submitted_at,
      a.answered_count,
      a.correct_count,
      a.total_count,
      a.score,
      a.passed,
      a.result_enc,
      a.result_iv,
      a.result_tag
    FROM room_participants rp
    JOIN users u ON u.id = rp.user_id
    LEFT JOIN attempts a
      ON a.room_id = rp.room_id
     AND a.user_id = rp.user_id
     AND a.kind = 'EXAM'
    WHERE rp.room_id = $1
      AND rp.status <> 'KICKED'
    ORDER BY u.student_no NULLS LAST, u.display_name
  `;

  const participantQuery = isStudent
    ? ctx.db.query(`${participantSql.replace(
        'WHERE rp.room_id = $1',
        'WHERE rp.room_id = $1 AND rp.user_id = $2',
      )}`, [roomId, ctx.user.id])
    : ctx.db.query(participantSql, [roomId]);

  const [participantResult, pauseResult] = await Promise.all([
    participantQuery,
    ctx.db.query(
      `SELECT
         h.id,
         h.paused_at,
         h.resumed_at,
         paused_by.display_name AS paused_by_name,
         resumed_by.display_name AS resumed_by_name,
         h.reason
       FROM room_pause_history h
       JOIN users paused_by ON paused_by.id = h.paused_by
       LEFT JOIN users resumed_by ON resumed_by.id = h.resumed_by
       WHERE h.room_id = $1
       ORDER BY h.paused_at ASC`,
      [roomId],
    ),
  ]);

  const participants = participantResult.rows.map((p) => {
    const isSubmitted = p.attempt_status === 'SUBMITTED' || p.attempt_status === 'AUTO_SUBMITTED';
    const startedMs = p.attempt_started_at ? new Date(p.attempt_started_at).getTime() : null;
    const submittedMs = p.submitted_at ? new Date(p.submitted_at).getTime() : null;
    const durationSeconds =
      startedMs !== null && submittedMs !== null && submittedMs >= startedMs
        ? Math.round((submittedMs - startedMs) / 1000)
        : 0;
    const result = openResult(p.attempt_id, p);

    return {
      id: p.id,
      userId: p.user_id,
      fullName: p.full_name,
      studentCode: p.student_code,
      email: p.email,
      status: p.status,
      addedSource: p.added_source,
      extraSeconds: p.extra_seconds,
      online: Boolean(ctx.isUserOnline?.(p.user_id)),
      savedAnswers: p.saved_answers,
      attemptStatus: p.attempt_status,
      submittedAt: p.submitted_at,
      score: result.score,
      submission: isSubmitted && p.attempt_id
        ? {
            attemptId: p.attempt_id,
            status: p.attempt_status,
            startedAt: p.attempt_started_at,
            submittedAt: p.submitted_at,
            durationSeconds,
            answeredCount: Number(p.answered_count ?? 0),
            correctCount: result.correctCount ?? 0,
            totalCount: Number(p.total_count ?? room.question_count ?? 0),
            score: result.score ?? 0,
            passed: Boolean(result.passed),
          }
        : null,
    };
  });

  return {
    room: {
      ...(isStudent ? formatRoom(room) : withPrepareError(room)),
      matrixConfig: room.matrix_config ?? [],
      participants,
      pauseHistory: pauseResult.rows.map((p) => ({
        id: p.id,
        pausedAt: p.paused_at,
        resumedAt: p.resumed_at,
        pausedByName: p.paused_by_name,
        resumedByName: p.resumed_by_name,
        reason: p.reason,
      })),
    },
  };
}


const MAX_ROOMS_PER_BATCH = 5;
const MAX_CONCURRENT_ROOMS = 5;
const MAX_STUDENTS_PER_BATCH = 250;
const MIN_ROOM_GAP_MINUTES = 30;

/** Lỗi sinh đề của phòng chờ: roomId -> { code, shortages }. Scheduler ghi; mất khi khởi động lại nhưng được ghi lại ở lần thử kế tiếp. */
const prepareErrors = new Map();

function parseDate(value, field) {
  if (typeof value !== 'string' && !(value instanceof Date)) {
    throw new RequestError('BAD_REQUEST', { field });
  }
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) throw new RequestError('BAD_REQUEST', { field });
  return date;
}

function validateCreatePayload(body) {
  if (!body || typeof body !== 'object') throw badRequest();

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || [...title].length > 120) {
    throw new RequestError('BAD_REQUEST', { field: 'title' });
  }

  assertUuid(body.subjectId);

  const start = parseDate(body.scheduledStartAt, 'scheduledStartAt');
  const close = parseDate(body.scheduledCloseAt, 'scheduledCloseAt');

  if (start.getTime() <= Date.now()) {
    throw new RequestError('BAD_REQUEST', { field: 'scheduledStartAt', reason: 'START_IN_PAST' });
  }

  if (close <= start) throw new RequestError('BAD_REQUEST', { field: 'scheduledCloseAt' });

  if (!Number.isInteger(body.durationSeconds)
      || body.durationSeconds < 300
      || body.durationSeconds > 10800) {
    throw new RequestError('BAD_REQUEST', { field: 'durationSeconds' });
  }

  if (!Number.isInteger(body.drawLeadMinutes)
      || body.drawLeadMinutes < 5
      || body.drawLeadMinutes > 15) {
    throw new RequestError('BAD_REQUEST', { field: 'drawLeadMinutes' });
  }

  if (typeof body.shuffleQuestions !== 'boolean'
      || typeof body.allowReview !== 'boolean') {
    throw new RequestError('BAD_REQUEST');
  }

  if (!Number.isInteger(body.maxParticipants)
      || body.maxParticipants < 1
      || body.maxParticipants > 50) {
    throw new RequestError('BAD_REQUEST', { field: 'maxParticipants' });
  }

  if (!['MANUAL', 'EXCEL'].includes(body.source)) {
    throw new RequestError('BAD_REQUEST', { field: 'source' });
  }

  if (!Array.isArray(body.students)) throw new RequestError('BAD_REQUEST', { field: 'students' });

  const students = [];
  const seen = new Set();

  for (let i = 0; i < body.students.length; i++) {
    const student = body.students[i];
    const studentCode = typeof student?.studentCode === 'string'
      ? student.studentCode.trim()
      : '';

    if (!studentCode || studentCode.length > 32 || /\p{Cc}/u.test(studentCode)) {
      throw new RequestError('BAD_REQUEST', {
        field: 'students',
        row: i + 1,
        studentCode,
        reason: 'INVALID_STUDENT_CODE',
      });
    }

    const normalized = studentCode.toLowerCase();
    if (seen.has(normalized)) {
      throw new RequestError('DUPLICATE', {
        field: 'students',
        row: i + 1,
        studentCode,
        reason: 'DUPLICATE_IN_BATCH',
      });
    }
    seen.add(normalized);
    students.push({ studentCode });
  }

  const maxBatch = Math.min(
    MAX_STUDENTS_PER_BATCH,
    body.maxParticipants * MAX_ROOMS_PER_BATCH,
  );

  if (students.length > maxBatch) {
    throw new RequestError('IMPORT_TOO_LARGE', {
      max: maxBatch,
      capacityPerRoom: body.maxParticipants,
      maxRooms: MAX_ROOMS_PER_BATCH,
    });
  }

  return {
    title,
    subjectId: body.subjectId,
    start,
    close,
    durationSeconds: body.durationSeconds,
    drawLeadMinutes: body.drawLeadMinutes,
    shuffleQuestions: body.shuffleQuestions,
    allowReview: body.allowReview,
    maxParticipants: body.maxParticipants,
    matrixConfig: body.matrixConfig,
    source: body.source,
    students,
  };
}

async function validateSchedule(tx, start, close, proposedRoomCount, excludeRoomIds = []) {
  const { rows: existing } = await tx.query(
    `SELECT id, batch_id, scheduled_start_at, scheduled_close_at
     FROM exam_rooms
     WHERE status IN ('WAITING', 'RUNNING', 'PAUSED')
       AND scheduled_start_at IS NOT NULL
       AND scheduled_close_at IS NOT NULL
       AND (
         status <> 'WAITING'
         OR scheduled_close_at > now()
       )
       AND NOT (id = ANY($1::uuid[]))
     FOR UPDATE`,
    [excludeRoomIds],
  );

  // Mỗi phòng chiếm 1 suất trong khoảng [scheduled_start_at, scheduled_close_at + 30 phút).
  // Hai giảng viên được tổ chức thi cùng giờ miễn là tại mọi thời điểm tổng số phòng <= MAX_CONCURRENT_ROOMS.
  const gapMs = MIN_ROOM_GAP_MINUTES * 60 * 1000;
  const events = [];

  for (const room of existing) {
    events.push(
      { time: new Date(room.scheduled_start_at).getTime(), delta: 1 },
      { time: new Date(room.scheduled_close_at).getTime() + gapMs, delta: -1 },
    );
  }

  for (let i = 0; i < proposedRoomCount; i++) {
    events.push(
      { time: start.getTime(), delta: 1 },
      { time: close.getTime() + gapMs, delta: -1 },
    );
  }

  // Kết thúc (+30p đệm) trước khi bắt đầu tại cùng thời điểm (09:30 >= 09:30 là hợp lệ).
  events.sort((a, b) => a.time - b.time || a.delta - b.delta);

  let concurrent = 0;
  let maximum = 0;

  for (const event of events) {
    concurrent += event.delta;
    maximum = Math.max(maximum, concurrent);
  }

  if (maximum > MAX_CONCURRENT_ROOMS) {
    throw new RequestError('ROOM_CAPACITY_EXCEEDED', {
      maxConcurrentRooms: MAX_CONCURRENT_ROOMS,
      maxObserved: maximum,
      proposedRoomCount,
      minGapMinutes: MIN_ROOM_GAP_MINUTES,
    });
  }
}

/** Một thí sinh chỉ ở trong một phòng thi tại một thời điểm. Gọi khi đang giữ khóa lịch chung. */
async function assertStudentsFree(tx, studentIds, start, close, excludeRoomIds = []) {
  const { rows } = await tx.query(
    `SELECT DISTINCT u.student_no
     FROM room_participants rp
     JOIN exam_rooms r ON r.id = rp.room_id
     JOIN users u ON u.id = rp.user_id
     WHERE rp.user_id = ANY($1::uuid[])
       AND rp.status <> 'KICKED'
       AND r.status IN ('WAITING', 'RUNNING', 'PAUSED')
       AND r.scheduled_start_at < $3
       AND r.scheduled_close_at > $2
       AND NOT (r.id = ANY($4::uuid[]))
     ORDER BY u.student_no`,
    [studentIds, start, close, excludeRoomIds],
  );

  if (rows.length) {
    throw new RequestError('STUDENT_SCHEDULE_CONFLICT', {
      studentCodes: rows.map((row) => row.student_no),
    });
  }
}

// Chỉ tài khoản sinh viên đang hoạt động mới xếp được vào phòng
async function findStudents(db, codes, lock = '') {
  const { rows: students } = await db.query(
    `SELECT id, student_no, display_name, email
     FROM users
     WHERE lower(student_no) = ANY($1::text[])
       AND role = 'STUDENT'
       AND status = 'ACTIVE'
     ${lock}`,
    [codes.map((code) => code.toLowerCase())],
  );
  const studentByCode = new Map(students.map((student) => [student.student_no.toLowerCase(), student]));
  return { students, studentByCode, invalidCodes: codes.filter((code) => !studentByCode.has(code.toLowerCase())) };
}

// Kiểm tra MSSV ngay lúc giảng viên nhập; tạo phòng và thêm thí sinh vẫn tự kiểm tra lại
async function checkRosterCodes(ctx, body) {
  const codes = body?.studentCodes;
  if (!Array.isArray(codes) || codes.length > MAX_STUDENTS_PER_BATCH
    || codes.some((code) => typeof code !== 'string' || /\p{Cc}/u.test(code))) {
    throw new RequestError('BAD_REQUEST', { field: 'studentCodes' });
  }
  return { invalidCodes: (await findStudents(ctx.db, codes)).invalidCodes };
}

async function createRoomBatch(ctx, body) {
  if (!['ADMIN', 'TEACHER'].includes(ctx.user.role)) {
    throw new RequestError('FORBIDDEN');
  }

  const input = validateCreatePayload(body);
  const roomCount = Math.max(
    1,
    Math.ceil(input.students.length / input.maxParticipants),
  );

  const batchId = crypto.randomUUID();
  const created = await ctx.transaction(async (tx) => {
    // Khóa toàn cục để hai giáo viên không đồng thời vượt giới hạn lịch.
    await tx.query(
      `SELECT pg_advisory_xact_lock(hashtext('online-exam-room-schedule'))`,
    );

    const { rows: [subject] } = await tx.query(
      `SELECT id, name
       FROM topics
       WHERE id = $1 AND kind = 'SUBJECT' AND is_active = true`,
      [input.subjectId],
    );

    if (!subject) throw new RequestError('NOT_FOUND', { field: 'subjectId' });

    const matrixCheck = await checkMatrix(tx, {
      bank: 'EXAM',
      matrix: input.matrixConfig,
    });

    if (!matrixCheck.ok) {
      throw new RequestError('INSUFFICIENT_QUESTIONS', {
        shortages: matrixCheck.shortages,
      });
    }

    const studentCodes = input.students.map((s) => s.studentCode);

    const { students, studentByCode, invalidCodes } = await findStudents(tx, studentCodes, 'FOR SHARE');
    if (invalidCodes.length) throw new RequestError('INVALID_STUDENTS', { studentCodes: invalidCodes });

    await assertStudentsFree(tx, students.map((student) => student.id), input.start, input.close);
    await validateSchedule(tx, input.start, input.close, roomCount);

    const rooms = [];

    for (let index = 0; index < roomCount; index++) {
      const roomCode = `EX${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
      const roomTitle = roomCount > 1
        ? `${input.title} (${index + 1}/${roomCount})`
        : input.title;

      const { rows: [room] } = await tx.query(
        `INSERT INTO exam_rooms (
           room_code, title, owner_id, subject_id, status,
           scheduled_start_at, scheduled_close_at,
           duration_seconds, draw_lead_minutes,
           shuffle_questions, allow_review,
           max_participants, question_count, matrix_config,
           batch_id, batch_index
         )
         VALUES (
           $1, $2, $3, $4, 'WAITING',
           $5, $6, $7, $8, $9, $10, $11, $12, $13::jsonb, $14, $15
         )
         RETURNING id, room_code`,
        [
          roomCode,
          roomTitle,
          ctx.user.id,
          input.subjectId,
          input.start,
          input.close,
          input.durationSeconds,
          input.drawLeadMinutes,
          input.shuffleQuestions,
          input.allowReview,
          input.maxParticipants,
          matrixCheck.totalRequested,
          JSON.stringify(input.matrixConfig),
          batchId,
          index + 1,
        ],
      );

      rooms.push(room);
    }

    let studentIndex = 0;

    for (let roomIndex = 0; roomIndex < rooms.length; roomIndex++) {
      const room = rooms[roomIndex];
      const assigned = students.slice(
        studentIndex,
        studentIndex + input.maxParticipants,
      );
      studentIndex += assigned.length;

      for (const student of assigned) {
        await tx.query(
          `INSERT INTO room_participants (
             room_id, user_id, status, added_source, added_by
           )
           VALUES ($1, $2, 'REGISTERED', $3, $4)`,
          [room.id, student.id, input.source, ctx.user.id],
        );
      }
    }

    const roomIds = rooms.map((room) => room.id);
    const { rows } = await tx.query(
      `${ROOM_SELECT}
       WHERE r.id = ANY($2::uuid[])
       ORDER BY r.batch_index`,
      [ctx.user.id, roomIds],
    );

    return rows;
  });

  await audit(ctx, 'room.create', {
    entityType: 'exam_room',
    entityId: batchId,
    details: {
      batchId,
      roomCount,
      studentCount: input.students.length,
      subjectId: input.subjectId,
    },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_CREATED',
    batchId,
    roomIds: created.map((room) => room.id),
  });

  return {
    rooms: created.map(formatRoom),
    createdRooms: created.map(formatRoom),
    errors: [],
  };
}


async function updateRoomConfig(ctx, body) {
  assertUuid(body?.roomId);

  const title = typeof body.title === 'string' ? body.title.trim() : '';
  if (!title || [...title].length > 120) {
    throw new RequestError('BAD_REQUEST', { field: 'title' });
  }

  const start = parseDate(body.scheduledStartAt, 'scheduledStartAt');
  const close = parseDate(body.scheduledCloseAt, 'scheduledCloseAt');

  if (start.getTime() <= Date.now()) {
    throw new RequestError('BAD_REQUEST', { field: 'scheduledStartAt', reason: 'START_IN_PAST' });
  }

  if (close <= start) {
    throw new RequestError('BAD_REQUEST', { field: 'scheduledCloseAt' });
  }

  if (
    !Number.isInteger(body.durationSeconds) ||
    body.durationSeconds < 300 ||
    body.durationSeconds > 10800 ||
    !Number.isInteger(body.drawLeadMinutes) ||
    body.drawLeadMinutes < 5 ||
    body.drawLeadMinutes > 15 ||
    typeof body.shuffleQuestions !== 'boolean' ||
    typeof body.allowReview !== 'boolean' ||
    !Number.isInteger(body.maxParticipants) ||
    body.maxParticipants < 1 ||
    body.maxParticipants > 50
  ) {
    throw badRequest();
  }

  const updated = await ctx.transaction(async (tx) => {
    await tx.query(
      `SELECT pg_advisory_xact_lock(hashtext('online-exam-room-schedule'))`
    );

    const { rows: [target] } = await tx.query(
      `SELECT id, owner_id, batch_id, status
       FROM exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [body.roomId],
    );

    if (!target) throw new RequestError('NOT_FOUND');

    if (ctx.user.role !== 'ADMIN' && target.owner_id !== ctx.user.id) {
      throw new RequestError('FORBIDDEN');
    }

    const batchRooms = target.batch_id
      ? (await tx.query(
          `SELECT id, status
           FROM exam_rooms
           WHERE batch_id = $1
           ORDER BY batch_index
           FOR UPDATE`,
          [target.batch_id],
        )).rows
      : [target];

    if (batchRooms.some((room) => room.status !== 'WAITING')) {
      throw new RequestError('ROOM_NOT_WAITING');
    }

    const roomIds = batchRooms.map((room) => room.id);

    const { rows: [matrixState] } = await tx.query(
      `SELECT
         EXISTS (
           SELECT 1
           FROM public.exam_rooms
           WHERE id = ANY($1::uuid[])
             AND matrix_config IS DISTINCT FROM $2::jsonb
         ) AS changed,
         EXISTS (
           SELECT 1
           FROM public.attempts
           WHERE room_id = ANY($1::uuid[])
             AND kind = 'EXAM'
         ) AS has_attempts`,
      [roomIds, JSON.stringify(body.matrixConfig)],
    );

    if (matrixState.changed && matrixState.has_attempts) {
      throw new RequestError('MATRIX_ALREADY_DRAWN');
    }

    const { rows: counts } = await tx.query(
      `SELECT room_id, count(*)::int AS participant_count
       FROM room_participants
       WHERE room_id = ANY($1::uuid[])
         AND status <> 'KICKED'
       GROUP BY room_id`,
      [roomIds],
    );

    if (counts.some((row) => row.participant_count > body.maxParticipants)) {
      throw new RequestError('ROOM_CAPACITY_EXCEEDED', {
        reason: 'CAPACITY_BELOW_CURRENT_ROSTER',
        maxParticipants: body.maxParticipants,
      });
    }

    const matrixCheck = await checkMatrix(tx, {
      bank: 'EXAM',
      matrix: body.matrixConfig,
    });

    if (!matrixCheck.ok) {
      throw new RequestError('INSUFFICIENT_QUESTIONS', {
        shortages: matrixCheck.shortages,
      });
    }

    const { rows: members } = await tx.query(
      `SELECT user_id
       FROM room_participants
       WHERE room_id = ANY($1::uuid[])
         AND status <> 'KICKED'`,
      [roomIds],
    );
    await assertStudentsFree(tx, members.map((row) => row.user_id), start, close, roomIds);
    await validateSchedule(tx, start, close, roomIds.length, roomIds);

    // Cả đợt dùng chung cấu hình nhưng mỗi phòng giữ số thứ tự riêng trong tên.
    const isBatch = roomIds.length > 1;

    await tx.query(
      `UPDATE exam_rooms
       SET title = $2::text || CASE WHEN $12::boolean
             THEN ' (' || batch_index || '/' || cardinality($1::uuid[]) || ')'
             ELSE '' END,
           scheduled_start_at = $3,
           scheduled_close_at = $4,
           duration_seconds = $5,
           draw_lead_minutes = $6,
           shuffle_questions = $7,
           allow_review = $8,
           max_participants = $9,
           question_count = $10,
           matrix_config = $11::jsonb,
           updated_at = clock_timestamp()
       WHERE id = ANY($1::uuid[])`,
      [
        roomIds,
        isBatch ? title.replace(/ \([0-9]+\/[0-9]+\)$/, '') : title,
        start,
        close,
        body.durationSeconds,
        body.drawLeadMinutes,
        body.shuffleQuestions,
        body.allowReview,
        body.maxParticipants,
        matrixCheck.totalRequested,
        JSON.stringify(body.matrixConfig),
        isBatch,
      ],
    );

    const { rows } = await tx.query(
      `${ROOM_SELECT}
       WHERE r.id = ANY($2::uuid[])
       ORDER BY r.batch_index NULLS FIRST`,
      [ctx.user.id, roomIds],
    );

    return rows;
  });

  for (const room of updated) prepareErrors.delete(room.id);

  await audit(ctx, 'room.edit', {
    entityType: 'exam_room',
    entityId: body.roomId,
    details: { updatedRoomCount: updated.length },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_UPDATED',
    roomIds: updated.map((room) => room.id),
  });

  return {
    ...await getRoomDetail(ctx, { roomId: body.roomId }),
    rooms: updated.map(formatRoom),
  };
}

async function deleteWaitingRoom(ctx, body) {
  assertUuid(body?.roomId);

  const deletedRoomIds = await ctx.transaction(async (tx) => {
    await tx.query(
      `SELECT pg_advisory_xact_lock(hashtext('online-exam-room-schedule'))`
    );

    const { rows: [targetRoom] } = await tx.query(
      `SELECT id, owner_id, status, batch_id
       FROM exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [body.roomId],
    );

    if (!targetRoom) throw new RequestError('NOT_FOUND');

    if (ctx.user.role !== 'ADMIN' && targetRoom.owner_id !== ctx.user.id) {
      throw new RequestError('FORBIDDEN');
    }

    const { rows: rooms } = await tx.query(
      `SELECT id, owner_id, status, batch_id
       FROM exam_rooms
       WHERE ($1::uuid IS NOT NULL AND batch_id = $1)
          OR id = $2
       ORDER BY id
       FOR UPDATE`,
      [targetRoom.batch_id, body.roomId],
    );

    if (rooms.length === 0) throw new RequestError('NOT_FOUND');

    if (rooms.some((room) => room.owner_id !== targetRoom.owner_id)) {
      throw new RequestError('FORBIDDEN');
    }

    if (rooms.some((room) => room.status !== 'WAITING')) {
      throw new RequestError('ROOM_NOT_WAITING');
    }

    const roomIds = rooms.map((room) => room.id);

    const { rows: [history] } = await tx.query(
      `SELECT
         EXISTS (
           SELECT 1 FROM attempts WHERE room_id = ANY($1::uuid[])
         ) AS has_attempts,
         EXISTS (
           SELECT 1 FROM room_pause_history WHERE room_id = ANY($1::uuid[])
         ) AS has_pause_history`,
      [roomIds],
    );

    if (history.has_attempts || history.has_pause_history) {
      throw new RequestError('HAS_HISTORY');
    }

    await tx.query(
      `DELETE FROM room_participants
       WHERE room_id = ANY($1::uuid[])`,
      [roomIds],
    );

    await tx.query(
      `DELETE FROM exam_rooms
       WHERE id = ANY($1::uuid[])`,
      [roomIds],
    );

    return roomIds;
  });

  for (const id of deletedRoomIds) prepareErrors.delete(id);

  await audit(ctx, 'room.delete', {
    entityType: 'exam_room',
    entityId: body.roomId,
    details: {
      deleted: true,
      deletedRoomIds,
      deletedRoomCount: deletedRoomIds.length,
    },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_DELETED',
    roomId: body.roomId,
    roomIds: deletedRoomIds,
  });

  return {
    ok: true,
    deletedRoomIds,
  };
}

async function addRosterStudents(ctx, body) {
  assertUuid(body?.roomId);

  if (!['MANUAL', 'EXCEL'].includes(body.source)) {
    throw new RequestError('BAD_REQUEST', { field: 'source' });
  }

  if (!Array.isArray(body.students) || body.students.length === 0) {
    throw new RequestError('BAD_REQUEST', { field: 'students' });
  }

  const codes = [];
  const seen = new Set();

  for (let i = 0; i < body.students.length; i++) {
    const code = typeof body.students[i]?.studentCode === 'string'
      ? body.students[i].studentCode.trim()
      : '';

    if (!code || code.length > 32 || /\p{Cc}/u.test(code)) {
      throw new RequestError('BAD_REQUEST', {
        field: 'students',
        row: i + 1,
        reason: 'INVALID_STUDENT_CODE',
      });
    }

    const normalized = code.toLowerCase();

    if (seen.has(normalized)) {
      throw new RequestError('DUPLICATE', {
        field: 'students',
        row: i + 1,
        studentCode: code,
        reason: 'DUPLICATE_IN_BATCH',
      });
    }

    seen.add(normalized);
    codes.push(code);
  }

  const result = await ctx.transaction(async (tx) => {
    await tx.query(
      `SELECT pg_advisory_xact_lock(hashtext('online-exam-room-schedule'))`,
    );

    const { rows: [target] } = await tx.query(
      `SELECT *
       FROM exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [body.roomId],
    );

    if (!target) throw new RequestError('NOT_FOUND');

    if (ctx.user.role !== 'ADMIN' && target.owner_id !== ctx.user.id) {
      throw new RequestError('FORBIDDEN');
    }

    if (target.status !== 'WAITING') {
      throw new RequestError('ROOM_NOT_WAITING');
    }

    const batchRooms = target.batch_id
      ? (await tx.query(
          `SELECT *
           FROM exam_rooms
           WHERE batch_id = $1
           ORDER BY batch_index
           FOR UPDATE`,
          [target.batch_id],
        )).rows
      : [target];

    if (batchRooms.some((room) => room.status !== 'WAITING')) {
      throw new RequestError('ROOM_NOT_WAITING');
    }

    if (batchRooms.length > MAX_ROOMS_PER_BATCH) {
      throw new RequestError('ROOM_CAPACITY_EXCEEDED');
    }

    const roomIds = batchRooms.map((room) => room.id);
    const capacity = target.max_participants;

    if (batchRooms.some((room) =>
      room.owner_id !== target.owner_id ||
      room.subject_id !== target.subject_id ||
      room.max_participants !== capacity
    )) {
      throw new RequestError('ROOM_BATCH_CONFIG_MISMATCH');
    }

    const { rows: counts } = await tx.query(
      `SELECT room_id, count(*)::int AS participant_count
       FROM room_participants
       WHERE room_id = ANY($1::uuid[])
         AND status <> 'KICKED'
       GROUP BY room_id`,
      [roomIds],
    );

    const countByRoom = new Map(
      counts.map((row) => [row.room_id, row.participant_count]),
    );

    const currentTotal = counts.reduce(
      (sum, row) => sum + row.participant_count,
      0,
    );

    if (currentTotal + codes.length > MAX_STUDENTS_PER_BATCH) {
      throw new RequestError('IMPORT_TOO_LARGE', {
        max: MAX_STUDENTS_PER_BATCH,
        current: currentTotal,
        adding: codes.length,
      });
    }

    const { students, studentByCode, invalidCodes } = await findStudents(tx, codes, 'FOR SHARE');
    if (invalidCodes.length) throw new RequestError('INVALID_STUDENTS', { studentCodes: invalidCodes });

    const studentIds = codes.map(
      (code) => studentByCode.get(code.toLowerCase()).id,
    );

    const { rows: existingMembers } = await tx.query(
      `SELECT rp.user_id, u.student_no
       FROM room_participants rp
       JOIN users u ON u.id = rp.user_id
       WHERE rp.room_id = ANY($1::uuid[])
         AND rp.user_id = ANY($2::uuid[])
         AND rp.status <> 'KICKED'`,
      [roomIds, studentIds],
    );

    if (existingMembers.length) {
      throw new RequestError('DUPLICATE', {
        reason: 'STUDENT_ALREADY_IN_BATCH',
        studentCodes: existingMembers.map((row) => row.student_no),
      });
    }

    // Bị xóa sau khi đã sinh đề thì đề đã hủy và không rút lại: thêm lại sẽ làm cả phòng không mở được (FR-21)
    const { rows: removedAfterDraw } = await tx.query(
      `SELECT DISTINCT u.student_no
       FROM room_participants rp
       JOIN attempts a
         ON a.room_id = rp.room_id
        AND a.user_id = rp.user_id
        AND a.kind = 'EXAM'
       JOIN users u ON u.id = rp.user_id
       WHERE rp.room_id = ANY($1::uuid[])
         AND rp.user_id = ANY($2::uuid[])
         AND rp.status = 'KICKED'
       ORDER BY u.student_no`,
      [roomIds, studentIds],
    );

    if (removedAfterDraw.length) {
      throw new RequestError('STUDENT_REMOVED_AFTER_DRAW', {
        studentCodes: removedAfterDraw.map((row) => row.student_no),
      });
    }

    await assertStudentsFree(tx, studentIds, target.scheduled_start_at, target.scheduled_close_at, roomIds);

    const assignments = [];
    let remaining = codes.map(
      (code) => studentByCode.get(code.toLowerCase()),
    );

    // Lấp chỗ trống của các phòng đang có trước.
    for (const room of batchRooms) {
      const occupied = countByRoom.get(room.id) ?? 0;
      const free = Math.max(0, capacity - occupied);
      const assigned = remaining.splice(0, free);

      for (const student of assigned) {
        assignments.push({
          roomId: room.id,
          student,
        });
      }
    }

    const overflowCount = Math.ceil(remaining.length / capacity);
    const finalRoomCount = batchRooms.length + overflowCount;

    if (finalRoomCount > MAX_ROOMS_PER_BATCH) {
      throw new RequestError('ROOM_CAPACITY_EXCEEDED', {
        maxRooms: MAX_ROOMS_PER_BATCH,
        currentRooms: batchRooms.length,
        requiredRooms: overflowCount,
      });
    }

    if (overflowCount > 0) {
      const allBatchRoomIds = batchRooms.map((room) => room.id);

      await validateSchedule(
        tx,
        new Date(target.scheduled_start_at),
        new Date(target.scheduled_close_at),
        finalRoomCount,
        allBatchRoomIds,
      );
    }

    let batchId = target.batch_id;

    if (overflowCount > 0 && !batchId) {
      batchId = crypto.randomUUID();

      await tx.query(
        `UPDATE exam_rooms
         SET batch_id = $2, batch_index = 1
         WHERE id = $1`,
        [target.id, batchId],
      );
    }

    const baseTitle = target.title.replace(/ \([0-9]+\/[0-9]+\)$/, '');

    for (let i = 0; i < overflowCount; i++) {
      const batchIndex = batchRooms.length + i + 1;
      const roomCode = `EX${crypto.randomBytes(5).toString('hex').toUpperCase()}`;

      const { rows: [newRoom] } = await tx.query(
        `INSERT INTO exam_rooms (
           room_code, title, owner_id, subject_id, status,
           scheduled_start_at, scheduled_close_at,
           duration_seconds, draw_lead_minutes,
           shuffle_questions, allow_review,
           max_participants, question_count, matrix_config,
           batch_id, batch_index
         )
         VALUES (
           $1, $2, $3, $4, 'WAITING',
           $5, $6, $7, $8, $9, $10, $11, $12, $13,
           $14, $15
         )
         RETURNING id`,
        [
          roomCode,
          `${baseTitle} (${batchIndex}/${finalRoomCount})`,
          target.owner_id,
          target.subject_id,
          target.scheduled_start_at,
          target.scheduled_close_at,
          target.duration_seconds,
          target.draw_lead_minutes,
          target.shuffle_questions,
          target.allow_review,
          target.max_participants,
          target.question_count,
          JSON.stringify(target.matrix_config),
          batchId,
          batchIndex,
        ],
      );

      batchRooms.push({ id: newRoom.id });
    }

    if (overflowCount > 0) {
      // Đồng bộ tên và batch_index cho cả batch.
      for (let i = 0; i < batchRooms.length; i++) {
        await tx.query(
          `UPDATE exam_rooms
           SET batch_id = $2,
               batch_index = $3,
               title = $4,
               updated_at = clock_timestamp()
           WHERE id = $1`,
          [
            batchRooms[i].id,
            batchId,
            i + 1,
            `${baseTitle} (${i + 1}/${finalRoomCount})`,
          ],
        );
      }
    }

    let roomIndex = batchRooms.length - overflowCount;

    while (remaining.length > 0) {
      const room = batchRooms[roomIndex++];
      const assigned = remaining.splice(0, capacity);

      for (const student of assigned) {
        assignments.push({
          roomId: room.id,
          student,
        });
      }
    }

    for (const assignment of assignments) {
      await tx.query(
        `INSERT INTO room_participants (
           room_id, user_id, status, added_source, added_by
         )
         VALUES ($1, $2, 'REGISTERED', $3, $4)
         ON CONFLICT (room_id, user_id)
         DO UPDATE SET
           status = 'REGISTERED',
           added_source = EXCLUDED.added_source,
           added_by = EXCLUDED.added_by
         WHERE room_participants.status = 'KICKED'`,
        [
          assignment.roomId,
          assignment.student.id,
          body.source,
          ctx.user.id,
        ],
      );
    }

    const finalIds = batchRooms.map((room) => room.id);

    const { rows } = await tx.query(
      `${ROOM_SELECT}
       WHERE r.id = ANY($2::uuid[])
       ORDER BY r.batch_index NULLS FIRST`,
      [ctx.user.id, finalIds],
    );

    return {
      rooms: rows,
      addedCount: assignments.length,
      batchId,
    };
  });

  await audit(ctx, 'room.roster_add', {
    entityType: 'exam_room',
    entityId: body.roomId,
    details: {
      operation: 'roster_add',
      addedCount: result.addedCount,
      batchId: result.batchId,
    },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_ROSTER_CHANGED',
    batchId: result.batchId,
    roomIds: result.rooms.map((room) => room.id),
  });

  return {
    rooms: result.rooms.map(formatRoom),
    createdRooms: result.rooms.map(formatRoom),
    errors: [],
  };
}

async function removeRosterStudent(ctx, body) {
  assertUuid(body?.roomId);
  assertUuid(body?.userId);

  await ctx.transaction(async (tx) => {
    const { rows: [room] } = await tx.query(
      `SELECT id, owner_id, status
       FROM exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [body.roomId],
    );

    if (!room) throw new RequestError('NOT_FOUND');

    if (ctx.user.role !== 'ADMIN' && room.owner_id !== ctx.user.id) {
      throw new RequestError('FORBIDDEN');
    }

    if (room.status !== 'WAITING') {
      throw new RequestError('ROOM_NOT_WAITING');
    }

    const { rows: [participant] } = await tx.query(
      `SELECT id, status
       FROM room_participants
       WHERE room_id = $1 AND user_id = $2
       FOR UPDATE`,
      [body.roomId, body.userId],
    );

    if (!participant || participant.status === 'KICKED') {
      throw new RequestError('PARTICIPANT_NOT_FOUND');
    }

  await tx.query(
  `UPDATE public.attempts
   SET status = 'CANCELLED',
       remaining_seconds = 0,
       last_timer_updated_at = now()
   WHERE room_id = $1
     AND user_id = $2
     AND kind = 'EXAM'
     AND status = 'READY'`,
  [body.roomId, body.userId],
);

  await tx.query(
  `UPDATE room_participants
   SET status = 'KICKED'
   WHERE id = $1`,
  [participant.id],
);
  });

  await audit(ctx, 'room.roster_remove', {
    entityType: 'exam_room',
    entityId: body.roomId,
    details: {
      operation: 'roster_remove',
      userId: body.userId,
    },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_ROSTER_CHANGED',
    roomId: body.roomId,
    userId: body.userId,
  });

  return { ok: true };
}


function roomSameOptionSet(left, right) {
  if (!Array.isArray(left) || !Array.isArray(right)) return false;
  if (left.length !== right.length) return false;

  const a = new Set(left);
  const b = new Set(right);

  if (a.size !== left.length || b.size !== right.length) return false;
  return [...a].every((id) => b.has(id));
}

/** Nộp và chấm các bài chưa nộp của phòng. Phải đang giữ khóa dòng của phòng. onlyExpired: chỉ các bài đã hết giờ. */
async function finalizeRoomAttempts(tx, roomId, roomPassScore, { onlyExpired = false } = {}) {
  const { rows: attempts } = await tx.query(
    `SELECT *
     FROM public.attempts
     WHERE room_id = $1
       AND kind = 'EXAM'
       AND status IN ('READY', 'IN_PROGRESS')
       AND (NOT $2::boolean OR (status = 'IN_PROGRESS' AND ends_at <= now()))
     ORDER BY id
     FOR UPDATE`,
    [roomId, onlyExpired],
  );

  const submitted = [];
  let cancelledCount = 0;

  for (const attempt of attempts) {
    if (attempt.status === 'READY') {
      await tx.query(
        `UPDATE public.attempts
         SET status = 'CANCELLED',
             remaining_seconds = 0,
             last_timer_updated_at = now()
         WHERE id = $1 AND status = 'READY'`,
        [attempt.id],
      );
      cancelledCount++;
      continue;
    }

    const { rows: answers } = await tx.query(
      `SELECT question_id, answer_value
       FROM public.attempt_answers
       WHERE attempt_id = $1`,
      [attempt.id],
    );

    const savedAnswers = new Map(
      answers.map((row) => [row.question_id, row.answer_value]),
    );

    const paper = Array.isArray(attempt.paper_questions)
      ? attempt.paper_questions
      : [];
    const gradingKeys = attempt.grading_keys ?? {};

    let totalPoints = 0;
    let earnedPoints = 0;
    let answeredCount = 0;
    let correctCount = 0;

    for (const question of paper) {
      const questionId =
        question?.id ?? question?.questionId ?? question?.question_id;
      const points = Number(question?.points ?? 0);

      if (
        !questionId
        || !Number.isFinite(points)
        || points < 0
      ) {
        throw new RequestError('INVALID_PAPER_DATA');
      }

      totalPoints += points;

      const savedAnswer = savedAnswers.get(questionId);
      if (!savedAnswer) continue;

      const selectedIds = savedAnswer.optionIds;
      if (!Array.isArray(selectedIds) || selectedIds.length === 0) {
        continue;
      }

      answeredCount++;

      const correctIds =
        gradingKeys[questionId]?.optionIds
        ?? gradingKeys[questionId]?.answerKey?.optionIds;

      if (roomSameOptionSet(selectedIds, correctIds)) {
        correctCount++;
        earnedPoints += points;
      }
    }

    const score = totalPoints > 0
      ? Math.round((earnedPoints / totalPoints) * 1000) / 100
      : 0;

    const passScore = Number(
      attempt.pass_score_snapshot ?? roomPassScore
    );

    if (!Number.isFinite(passScore) || passScore < 0 || passScore > 10) {
      throw new RequestError('INVALID_ATTEMPT_DATA');
    }
    const passed = score >= passScore;

    const { rowCount } = await tx.query(
      `UPDATE public.attempts
       SET status = 'AUTO_SUBMITTED',
           submitted_at = now(),
           answered_count = $2,
           total_count = $3,
           result_enc = $4,
           result_iv = $5,
           result_tag = $6,
           key_version = $7,
           remaining_seconds = 0,
           last_timer_updated_at = now()
       WHERE id = $1
         AND status = 'IN_PROGRESS'`,
      [
        attempt.id,
        answeredCount,
        paper.length,
        ...sealResult(attempt.id, { correctCount, score, passed }),
      ],
    );

    if (rowCount) {
      submitted.push({ attemptId: attempt.id, answeredCount, totalCount: paper.length });
    }
  }

  return { submitted, submittedCount: submitted.length, cancelledCount };
}

async function changeRoomStatus(ctx, body) {
  assertUuid(body?.roomId);

  const action = body.action;
  const allowedActions = ['PAUSE', 'RESUME', 'FINISH', 'CLOSE'];

  if (!allowedActions.includes(action)) {
    throw new RequestError('BAD_REQUEST', { field: 'action' });
  }

  const reason = typeof body.reason === 'string'
    ? body.reason.trim()
    : '';

  if (reason.length > 500) {
    throw new RequestError('BAD_REQUEST', { field: 'reason' });
  }

  if (action === 'CLOSE' && !reason) {
    throw new RequestError('BAD_REQUEST', {
      field: 'reason',
      reason: 'REQUIRED_FOR_EMERGENCY_CLOSE',
    });
  }

  const result = await ctx.transaction(async (tx) => {
    const { rows: [room] } = await tx.query(
      `SELECT id, owner_id, status, scheduled_close_at, pass_score
       FROM public.exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [body.roomId],
    );

    if (!room) throw new RequestError('NOT_FOUND');

    if (ctx.user.role !== 'ADMIN' && room.owner_id !== ctx.user.id) {
      throw new RequestError('FORBIDDEN');
    }

    let nextStatus = room.status;
    let submittedCount = 0;
    let cancelledCount = 0;

    if (action === 'PAUSE') {
      if (room.status !== 'RUNNING') {
        throw new RequestError('ROOM_NOT_RUNNING');
      }

      // Đóng băng thời gian còn lại của các bài đang làm.
      await tx.query(
        `UPDATE public.attempts
         SET remaining_seconds = GREATEST(
               0,
               CEIL(EXTRACT(EPOCH FROM (ends_at - now())))::integer
             ),
             last_timer_updated_at = now()
         WHERE room_id = $1
           AND kind = 'EXAM'
           AND status = 'IN_PROGRESS'`,
        [room.id],
      );

      await tx.query(
        `UPDATE public.exam_rooms
         SET status = 'PAUSED',
             paused_at = now(),
             updated_at = now()
         WHERE id = $1 AND status = 'RUNNING'`,
        [room.id],
      );

      await tx.query(
        `INSERT INTO public.room_pause_history (
           room_id, paused_at, paused_by, reason
         )
         VALUES ($1, now(), $2, $3)`,
        [room.id, ctx.user.id, reason || null],
      );

      nextStatus = 'PAUSED';
    }

    if (action === 'RESUME') {
      if (room.status !== 'PAUSED') {
        throw new RequestError('ROOM_NOT_PAUSED');
      }

      if (
        room.scheduled_close_at
        && new Date(room.scheduled_close_at).getTime() <= Date.now()
      ) {
        throw new RequestError('ROOM_SCHEDULE_CLOSED');
      }

      // Chỉ khôi phục số giây còn lại, không cộng thời gian pause.
      await tx.query(
        `UPDATE public.attempts
         SET ends_at = LEAST(
               now() + COALESCE(remaining_seconds, 0) * interval '1 second',
               $2::timestamptz
             ),
             last_timer_updated_at = now()
         WHERE room_id = $1
           AND kind = 'EXAM'
           AND status = 'IN_PROGRESS'`,
        [room.id, room.scheduled_close_at],
      );

      await tx.query(
        `UPDATE public.exam_rooms
         SET status = 'RUNNING',
             paused_at = NULL,
             updated_at = now()
         WHERE id = $1 AND status = 'PAUSED'`,
        [room.id],
      );

      const { rowCount } = await tx.query(
        `UPDATE public.room_pause_history
         SET resumed_at = now(),
             resumed_by = $2
         WHERE room_id = $1
           AND resumed_at IS NULL`,
        [room.id, ctx.user.id],
      );

      if (rowCount !== 1) {
        throw new RequestError('PAUSE_HISTORY_INVALID');
      }

      nextStatus = 'RUNNING';
    }

    if (action === 'FINISH') {
      if (!['RUNNING', 'PAUSED'].includes(room.status)) {
        throw new RequestError('ROOM_CANNOT_FINISH');
      }

      const finalized = await finalizeRoomAttempts(tx, room.id, room.pass_score);
      submittedCount = finalized.submittedCount;
      cancelledCount = finalized.cancelledCount;

      await tx.query(
        `UPDATE public.room_pause_history
         SET resumed_at = now(),
             resumed_by = $2
         WHERE room_id = $1
           AND resumed_at IS NULL`,
        [room.id, ctx.user.id],
      );

      await tx.query(
        `UPDATE public.exam_rooms
         SET status = 'FINISHED',
             finished_at = now(),
             paused_at = NULL,
             updated_at = now()
         WHERE id = $1`,
        [room.id],
      );

      nextStatus = 'FINISHED';
    }

    if (action === 'CLOSE') {
      if (!['WAITING', 'RUNNING', 'PAUSED', 'FINISHED'].includes(room.status)) {
        throw new RequestError('ROOM_CANNOT_CLOSE');
      }

      const finalized = await finalizeRoomAttempts(tx, room.id, room.pass_score);
      submittedCount = finalized.submittedCount;
      cancelledCount = finalized.cancelledCount;

      await tx.query(
        `UPDATE public.room_pause_history
         SET resumed_at = now(),
             resumed_by = $2
         WHERE room_id = $1
           AND resumed_at IS NULL`,
        [room.id, ctx.user.id],
      );

      await tx.query(
        `UPDATE public.exam_rooms
         SET status = 'CLOSED',
             closed_at = now(),
             closed_by = $2,
             closed_reason = $3,
             paused_at = NULL,
             finished_at = COALESCE(finished_at, now()),
             updated_at = now()
         WHERE id = $1`,
        [room.id, ctx.user.id, reason || 'CLOSED_BY_MANAGER'],
      );

      nextStatus = 'CLOSED';
    }

    return {
      roomId: room.id,
      previousStatus: room.status,
      status: nextStatus,
      submittedCount,
      cancelledCount,
    };
  });

  const auditAction = {
    PAUSE: 'room.pause',
    RESUME: 'room.resume',
    FINISH: 'room.finish',
    CLOSE: 'room.force_close',
  }[action];

  await audit(ctx, auditAction, {
    entityType: 'exam_room',
    entityId: result.roomId,
    details: {
      action,
      previousStatus: result.previousStatus,
      status: result.status,
      submittedCount: result.submittedCount,
      cancelledCount: result.cancelledCount,
      reason: reason || null,
    },
  });

  ctx.broadcastNotice?.({
    kind: 'ROOM_STATUS_CHANGED',
    roomId: result.roomId,
    status: result.status,
  });

  return getRoomDetail(ctx, { roomId: result.roomId });
}

register(MSG.ROOM_STATUS_CHANGE, {
  action: 'room.forceClose',
  handler: changeRoomStatus,
});

register(MSG.ROOM_ROSTER_ADD, {
  action: 'room.manage',
  handler: addRosterStudents,
});

register(MSG.ROOM_ROSTER_CHECK, {
  action: 'room.manage',
  handler: checkRosterCodes,
});

register(MSG.ROOM_ROSTER_REMOVE, {
  action: 'room.manage',
  handler: removeRosterStudent,
});

register(MSG.ROOM_UPDATE, {
  action: 'room.manage',
  handler: updateRoomConfig,
});

register(MSG.ROOM_DELETE, {
  action: 'room.manage',
  handler: deleteWaitingRoom,
});

register(MSG.ROOM_CREATE, {
  action: 'room.manage',
  handler: createRoomBatch,
});

register(MSG.ROOM_LIST, {
  action: 'room.list',
  handler: listRooms,
});

register(MSG.ROOM_DETAIL, {
  action: 'room.list',
  handler: getRoomDetail,
});

module.exports = {
  listRooms,
  getRoomDetail,
  formatRoom,
  finalizeRoomAttempts,
  prepareErrors,
};

'use strict';

const { inTransaction } = require('./db');
const { selectQuestionsForPaper } = require('./question-selector');
const { audit } = require('./audit');
const { autoSubmitExpiredAttempts } = require('./attempt-expiry-worker');
const { prepareErrors } = require('./rooms');

const INTERVAL_MS = 1000;
const SCHEDULE_LOCK = `SELECT pg_advisory_xact_lock(hashtext('online-exam-room-schedule'))`;

async function prepareRoom(pool, roomId, broadcastNotice, log) {
  const result = await inTransaction(pool, async (tx) => {
    // Dùng chung khóa với các thao tác tạo/sửa lịch và thêm roster.
    await tx.query(SCHEDULE_LOCK);

    const { rows: [room] } = await tx.query(
      `SELECT id, title, status, subject_id, matrix_config,
              scheduled_start_at, scheduled_close_at,
              draw_lead_minutes, shuffle_questions, pass_score,
              duration_seconds
       FROM exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId],
    );

    if (!room || room.status !== 'WAITING') {
      return { started: false };
    }

    const now = new Date();
    const startAt = new Date(room.scheduled_start_at);
    const closeAt = new Date(room.scheduled_close_at);
    const prepareAt = new Date(
      startAt.getTime() - room.draw_lead_minutes * 60 * 1000,
    );

    if (now >= closeAt) return { started: false };
    if (now < prepareAt) {
      return { started: false };
    }

    // Chỉ lấy thí sinh chưa bị loại khỏi phòng (kèm student_no để tham số hóa đề theo MSSV).
    const { rows: participants } = await tx.query(
      `SELECT rp.user_id, u.student_no
       FROM room_participants rp
       JOIN users u ON u.id = rp.user_id
       WHERE rp.room_id = $1 AND rp.status <> 'KICKED'
       ORDER BY rp.user_id`,
      [room.id],
    );

    if (participants.length === 0) {
      return { started: false };
    }

    // Chuẩn bị đề riêng cho từng sinh viên.
    for (const participant of participants) {
      const { rows: [existing] } = await tx.query(
        `SELECT id, status
         FROM attempts
         WHERE room_id = $1
           AND user_id = $2
           AND kind = 'EXAM'`,
        [room.id, participant.user_id],
      );

      if (existing) {
        // Không bao giờ rút lại hoặc ghi đè đề đã chuẩn bị.
        if (existing.status !== 'READY') {
          throw new Error(
            `Unexpected attempt status ${existing.status} for room ${room.id}`,
          );
        }
        continue;
      }

      const paper = await selectQuestionsForPaper(tx, {
        bank: 'EXAM',
        matrix: room.matrix_config,
        markUsedInExam: true,
        shuffleQuestions: room.shuffle_questions,
        shuffleOptions: true,
        studentNo: participant.student_no,
        userId: participant.user_id,
      });

      await tx.query(
        `INSERT INTO attempts (
           kind,
           room_id,
           topic_id,
           user_id,
           status,
           pass_score_snapshot,
           paper_fingerprint,
           param_values,
           paper_questions,
           grading_keys,
           total_count
         )
         VALUES (
           'EXAM',
           $1, $2, $3, 'READY',
           $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9
         )`,
        [
          room.id,
          room.subject_id,
          participant.user_id,
          room.pass_score,
          paper.paperFingerprint,
          JSON.stringify(paper.paramValues ?? {}),
          JSON.stringify(paper.paperQuestions),
          JSON.stringify(paper.gradingKeys),
          paper.paperQuestions.length,
        ],
      );
    }

    // Chưa đến giờ thi: chỉ chuẩn bị đề, giữ WAITING.
    if (now < startAt) {
      return {
        started: false,
        preparedCount: participants.length,
      };
    }

    // Không bắt đầu một ca thi đã quá hạn đóng.
    if (now >= closeAt) {
      return {
        started: false,
        preparedCount: participants.length,
      };
    }

    // Chỉ bắt đầu khi TẤT CẢ thí sinh đều có đề READY.
    const { rows: [readiness] } = await tx.query(
      `SELECT
         count(*)::int AS participant_count,
         count(a.id)::int AS ready_count
       FROM room_participants rp
       LEFT JOIN attempts a
         ON a.room_id = rp.room_id
        AND a.user_id = rp.user_id
        AND a.kind = 'EXAM'
        AND a.status = 'READY'
       WHERE rp.room_id = $1
         AND rp.status <> 'KICKED'`,
      [room.id],
    );

    if (
      readiness.participant_count === 0
      || readiness.participant_count !== readiness.ready_count
    ) {
      return {
        started: false,
        preparedCount: readiness.ready_count,
        participantCount: readiness.participant_count,
      };
    }

    const { rowCount } = await tx.query(
      `UPDATE exam_rooms
       SET status = 'RUNNING',
           started_at = scheduled_start_at,
           ends_at = scheduled_close_at,
           updated_at = now()
       WHERE id = $1 AND status = 'WAITING'`,
      [room.id],
    );

    if (rowCount !== 1) {
      return { started: false };
    }

    // Bắt đầu đồng bộ tất cả bài thi tại scheduled_start_at.
    // Không phụ thuộc thời điểm từng sinh viên mở giao diện.
    const { rowCount: activatedCount } = await tx.query(
      `UPDATE public.attempts a
       SET status = 'IN_PROGRESS',
           started_at = r.scheduled_start_at,
           duration_seconds_snapshot = COALESCE(
             a.duration_seconds_snapshot,
             r.duration_seconds
           ),
           ends_at = LEAST(
             r.scheduled_start_at
               + COALESCE(a.duration_seconds_snapshot, r.duration_seconds)
                 * interval '1 second',
             r.scheduled_close_at
           ),
           remaining_seconds = GREATEST(
             0,
             CEIL(EXTRACT(EPOCH FROM (
               LEAST(
                 r.scheduled_start_at
                   + COALESCE(a.duration_seconds_snapshot, r.duration_seconds)
                     * interval '1 second',
                 r.scheduled_close_at
               ) - now()
             )))::integer
           ),
           last_timer_updated_at = now()
       FROM public.exam_rooms r
       WHERE r.id = $1
         AND a.room_id = r.id
         AND a.kind = 'EXAM'
         AND a.status = 'READY'`,
      [room.id],
    );

    if (activatedCount !== readiness.ready_count) {
      throw new Error(
        `Attempt activation mismatch for room ${room.id}: `
        + `${activatedCount}/${readiness.ready_count}`,
      );
    }

    return {
      started: true,
      roomId: room.id,
      title: room.title,
      preparedCount: participants.length,
    };
  });

  if (result.started) {
    await audit(
      { db: pool, user: null, ip: null },
      'room.start',
      {
        entityType: 'exam_room',
        entityId: result.roomId,
        details: {
          source: 'scheduler',
          preparedCount: result.preparedCount,
        },
      },
    );

    broadcastNotice?.({
      kind: 'ROOM_STATUS_CHANGED',
      roomId: result.roomId,
    });

    log?.(
      `room ${result.roomId} automatically started; `
      + `${result.preparedCount} attempts IN_PROGRESS`,
    );
  }

  return result;
}

/** Phòng không sinh được đề vì thiếu câu: báo chủ phòng một lần, giữ lý do để trang phòng thi hiện tới khi hết lỗi. */
function reportShortage(room, error, notifyUser, log) {
  const known = prepareErrors.has(room.id);
  prepareErrors.set(room.id, { code: error.code, shortages: error.extra?.shortages ?? [] });
  if (known) return;
  log(`room scheduler failed for ${room.id}: ${error.code}`);
  notifyUser?.(room.owner_id, { kind: 'ROOM_PREPARE_FAILED', roomId: room.id, title: room.title });
}

function startRoomScheduler({ pool, broadcastNotice, notifyUser, log = console.log }) {
  let stopped = false;
  let running = false;

  async function tick() {
    if (stopped || running) return;
    running = true;

    try {
      // Tự động nộp các bài đã hết hạn.
      try {
        await autoSubmitExpiredAttempts(pool, { broadcastNotice, log });
      } catch (error) {
        log(
          `attempt expiry worker failed: `
          + `${error.code || error.message || 'UNKNOWN_ERROR'}`,
        );
      }

      const { rows } = await pool.query(
        `SELECT id, owner_id, title
         FROM exam_rooms
         WHERE status = 'WAITING'
           AND scheduled_start_at IS NOT NULL
           AND scheduled_close_at IS NOT NULL
           AND scheduled_start_at
               - draw_lead_minutes * interval '1 minute' <= now()
           AND scheduled_close_at > now()
         ORDER BY scheduled_start_at ASC
         LIMIT 100`,
      );

      for (const room of rows) {
        if (stopped) break;

        try {
          await prepareRoom(pool, room.id, broadcastNotice, log);
          prepareErrors.delete(room.id);
        } catch (error) {
          if (error.code === 'INSUFFICIENT_QUESTIONS') {
            reportShortage(room, error, notifyUser, log);
            continue;
          }
          log(
            `room scheduler failed for ${room.id}: `
            + `${error.code || error.message || 'UNKNOWN_ERROR'}`,
          );
        }
      }
    } catch (error) {
      log(
        `room scheduler tick failed: `
        + `${error.code || error.message || 'UNKNOWN_ERROR'}`,
      );
    } finally {
      running = false;
    }
  }

  const timer = setInterval(tick, INTERVAL_MS);
  timer.unref?.();

  // Chạy ngay khi backend khởi động.
  void tick();

  log('room scheduler started');

  return function stopRoomScheduler() {
    stopped = true;
    clearInterval(timer);
    log('room scheduler stopped');
  };
}

module.exports = { startRoomScheduler, prepareRoom };

'use strict';

const { inTransaction } = require('./db');
const { audit } = require('./audit');
const { finalizeRoomAttempts } = require('./rooms');

/**
 * Chốt một phòng: nộp các bài hết giờ, hoặc kết thúc cả phòng nếu phòng đang tạm dừng mà đã tới giờ đóng.
 * Khóa phòng trước rồi mới khóa bài thi, cùng thứ tự với lưu, nộp bài và điều khiển phòng để không khóa chéo nhau.
 */
async function finalizeDueRoom(pool, roomId) {
  return inTransaction(pool, async (tx) => {
    const { rows: [room] } = await tx.query(
      `SELECT id, status, pass_score, scheduled_close_at <= now() AS closing
       FROM public.exam_rooms
       WHERE id = $1
       FOR UPDATE`,
      [roomId],
    );

    const closedWhilePaused = room?.status === 'PAUSED' && room.closing;
    if (room?.status !== 'RUNNING' && !closedWhilePaused) return { submitted: [] };

    const { submitted } = await finalizeRoomAttempts(tx, room.id, room.pass_score, {
      onlyExpired: !closedWhilePaused,
    });

    if (closedWhilePaused) {
      await tx.query(
        `UPDATE public.room_pause_history
         SET resumed_at = now()
         WHERE room_id = $1 AND resumed_at IS NULL`,
        [room.id],
      );
    }

    const { rowCount } = await tx.query(
      `UPDATE public.exam_rooms r
       SET status = 'FINISHED',
           finished_at = now(),
           paused_at = NULL,
           updated_at = now()
       WHERE r.id = $1
         AND ($2 OR (
           EXISTS (
             SELECT 1
             FROM public.room_participants rp
             WHERE rp.room_id = r.id
               AND rp.status <> 'KICKED'
           )
           AND NOT EXISTS (
             SELECT 1
             FROM public.room_participants rp
             LEFT JOIN public.attempts a
               ON a.room_id = rp.room_id
              AND a.user_id = rp.user_id
              AND a.kind = 'EXAM'
             WHERE rp.room_id = r.id
               AND rp.status <> 'KICKED'
               AND (
                 a.id IS NULL
                 OR a.status NOT IN ('SUBMITTED', 'AUTO_SUBMITTED')
               )
           )
         ))`,
      [room.id, closedWhilePaused],
    );

    return { submitted, closedWhilePaused, finished: rowCount > 0 };
  });
}

async function autoSubmitExpiredAttempts(pool, { broadcastNotice, log = console.log } = {}) {
  const { rows: due } = await pool.query(
    `SELECT r.id
     FROM public.exam_rooms r
     WHERE (r.status = 'PAUSED' AND r.scheduled_close_at <= now())
        OR (r.status = 'RUNNING' AND EXISTS (
          SELECT 1
          FROM public.attempts a
          WHERE a.room_id = r.id
            AND a.kind = 'EXAM'
            AND a.status = 'IN_PROGRESS'
            AND a.ends_at <= now()
        ))`,
  );

  const system = { db: pool, user: null, ip: null };

  for (const { id: roomId } of due) {
    // Một phòng lỗi không được chặn việc nộp bài của các phòng khác.
    try {
      const result = await finalizeDueRoom(pool, roomId);

      for (const { attemptId, ...details } of result.submitted) {
        await audit(system, 'exam.auto_submit', {
          entityType: 'attempt',
          entityId: attemptId,
          result: 'SUCCESS',
          details: { source: 'auto_submit', ...details },
        });
        log(`attempt ${attemptId} automatically submitted`);
      }

      if (result.closedWhilePaused) {
        await audit(system, 'room.finish', {
          entityType: 'exam_room',
          entityId: roomId,
          details: { source: 'scheduler', previousStatus: 'PAUSED', submittedCount: result.submitted.length },
        });
        log(`room ${roomId} reached its closing time while paused; finished`);
      }

      if (result.finished) broadcastNotice?.({ kind: 'ROOM_STATUS_CHANGED', roomId, status: 'FINISHED' });
    } catch (error) {
      log(`attempt expiry worker failed for room ${roomId}: ${error.code || error.message || 'UNKNOWN_ERROR'}`);
    }
  }
}

module.exports = { autoSubmitExpiredAttempts };

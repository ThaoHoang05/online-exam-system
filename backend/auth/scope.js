'use strict';
/*
 * Kiểm tra phạm vi cho handler. Ném NOT_FOUND nếu đối tượng không tồn tại, FORBIDDEN nếu ngoài phạm vi.
 * ctx.scope là phạm vi của vai trò hiện tại với quyền của lệnh, lấy từ permissions.js.
 */
const { RequestError } = require('../errors');

const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const assertUuid = (id) => {
  if (typeof id !== 'string' || !UUID.test(id)) throw new RequestError('BAD_REQUEST');
};

const forbidden = (entityType, entityId, extra) =>
  Object.assign(new RequestError('FORBIDDEN', extra), { entityType, entityId });

/** ownerByScope: phạm vi -> id người sở hữu theo phạm vi đó, hoặc true nếu ai cũng được */
function assertScope(ctx, entityType, entityId, ownerByScope) {
  // Quyền không có phạm vi mà lại gọi hàm này là lỗi lập trình: từ chối, không được ngầm cho qua
  if (!Object.hasOwn(ownerByScope, ctx.scope)) throw new Error(`${ctx.action}: scope ${ctx.scope} is not valid for ${entityType}`);
  const owner = ownerByScope[ctx.scope];
  if (owner !== true && owner !== ctx.user.id) throw forbidden(entityType, entityId);
}

async function findOne(ctx, sql, id) {
  assertUuid(id);
  const { rows: [row] } = await ctx.db.query(sql, [id]);
  if (!row) throw new RequestError('NOT_FOUND');
  return row;
}

async function assertQuestionOwner(ctx, questionId) {
  const q = await findOne(ctx, 'SELECT author_id FROM questions WHERE id = $1', questionId);
  assertScope(ctx, 'question', questionId, { all: true, unused: true, own: q.author_id, ownUnused: q.author_id });
}

async function assertRoomOwner(ctx, roomId) {
  const r = await findOne(ctx, 'SELECT owner_id FROM exam_rooms WHERE id = $1', roomId);
  assertScope(ctx, 'room', roomId, { all: true, own: r.owner_id, ownRoom: r.owner_id });
}

/** Bài luyện tập không thuộc phòng nào (owner_id NULL) nên giảng viên không xem được của người khác. */
async function assertAttemptOwner(ctx, attemptId) {
  const a = await findOne(ctx,
    'SELECT a.user_id, r.owner_id FROM attempts a LEFT JOIN exam_rooms r ON r.id = a.room_id WHERE a.id = $1', attemptId);
  assertScope(ctx, 'attempt', attemptId, { all: true, own: a.user_id, ownRoom: a.owner_id });
}

/*
 * Hai hàm dưới phải nhận tx của chính transaction sẽ xóa. FOR UPDATE giữ kết quả "chưa dùng" đúng tới lúc xóa xong,
 * nhưng đề (attempts.paper_questions) và ma trận (exam_rooms.matrix_config) là JSON, không có khóa ngoại:
 * lệnh ghi hai cột đó phải tự khóa câu hỏi, chủ đề, xem backend/README.md.
 */

async function assertQuestionUnused(tx, questionId) {
  assertUuid(questionId);
  const { rows: [q] } = await tx.query('SELECT used_in_exam FROM questions WHERE id = $1 FOR UPDATE', [questionId]);
  if (!q) throw new RequestError('NOT_FOUND');
  if (q.used_in_exam) throw forbidden('question', questionId, { reason: 'IN_USE' });
}

async function assertCatalogUnused(tx, { topicId }) {
  assertUuid(topicId);
  const { rowCount } = await tx.query('SELECT 1 FROM topics WHERE id = $1 FOR UPDATE', [topicId]);
  if (rowCount === 0) throw new RequestError('NOT_FOUND');
  const { rows: [{ used }] } = await tx.query(
    `SELECT EXISTS (SELECT 1 FROM topics WHERE parent_id = $1)
         OR EXISTS (SELECT 1 FROM questions WHERE topic_id = $1)
         OR EXISTS (SELECT 1 FROM attempts WHERE topic_id = $1)
         OR EXISTS (SELECT 1 FROM exam_rooms WHERE subject_id = $1
                      OR matrix_config @> jsonb_build_array(jsonb_build_object('topicId', $1::uuid))) AS used`, [topicId]);
  if (used) throw forbidden('topic', topicId, { reason: 'IN_USE' });
}

module.exports = {
  assertUuid,
  assertQuestionOwner, assertQuestionUnused, assertRoomOwner, assertAttemptOwner, assertCatalogUnused,
};

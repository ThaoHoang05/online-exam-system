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
 * Hai hàm dưới phải nhận tx của chính transaction sẽ xóa. FOR UPDATE chặn mọi INSERT có khóa ngoại trỏ
 * tới các dòng này cho tới khi transaction kết thúc, nên kết quả "chưa dùng" còn đúng tới lúc xóa xong.
 */

async function assertQuestionUnused(tx, questionId) {
  assertUuid(questionId);
  const { rowCount } = await tx.query('SELECT 1 FROM questions WHERE id = $1 FOR UPDATE', [questionId]);
  if (rowCount === 0) throw new RequestError('NOT_FOUND');
  // attempt_questions trỏ tới question_versions, nên phải khóa cả các version
  await tx.query('SELECT 1 FROM question_versions WHERE question_id = $1 FOR UPDATE', [questionId]);
  const { rows: [{ used }] } = await tx.query(
    `SELECT EXISTS (SELECT 1 FROM attempt_questions a JOIN question_versions v ON v.id = a.question_version_id
                    WHERE v.question_id = $1) AS used`, [questionId]);
  if (used) throw forbidden('question', questionId, { reason: 'IN_USE' });
}

/** Truyền đúng một trong hai: { topicId } hoặc { difficultyId } */
async function assertCatalogUnused(tx, { topicId, difficultyId }) {
  const isTopic = topicId !== undefined;
  const id = isTopic ? topicId : difficultyId;
  if (isTopic) assertUuid(id);
  else if (!Number.isInteger(id) || id < 1 || id > 32767) throw new RequestError('BAD_REQUEST');

  const [table, column] = isTopic ? ['topics', 'topic_id'] : ['difficulty_levels', 'difficulty_id'];
  const { rowCount } = await tx.query(`SELECT 1 FROM ${table} WHERE id = $1 FOR UPDATE`, [id]);
  if (rowCount === 0) throw new RequestError('NOT_FOUND');
  const { rows: [{ used }] } = await tx.query(
    `SELECT EXISTS (SELECT 1 FROM question_versions WHERE ${column} = $1)
         OR EXISTS (SELECT 1 FROM exam_blueprint_rules WHERE ${column} = $1)
         OR EXISTS (SELECT 1 FROM exam_room_rules WHERE ${column} = $1) AS used`, [id]);
  // audit_logs.entity_id là uuid nên không chứa được id của mức độ
  if (used) throw forbidden(isTopic ? 'topic' : 'difficulty', isTopic ? id : null, { reason: 'IN_USE' });
}

module.exports = {
  assertUuid,
  assertQuestionOwner, assertQuestionUnused, assertRoomOwner, assertAttemptOwner, assertCatalogUnused,
};

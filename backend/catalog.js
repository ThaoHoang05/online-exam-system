'use strict';
/*
 * Quản lý cây danh mục Môn -> Chương -> Chủ đề (FR-09) và thống kê ngân hàng câu hỏi.
 * Xem cây: ADMIN & TEACHER (question.viewWithAnswers).
 * Thêm / sửa / xóa danh mục: chỉ ADMIN (catalog.manage).
 */
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { audit } = require('./audit');
const { register } = require('./auth/registry');
const { assertUuid, assertCatalogUnused } = require('./auth/scope');

const BANKS = ['EXAM', 'PRACTICE'];
const KINDS = ['SUBJECT', 'CHAPTER', 'TOPIC'];
const VALID_Q_SQL = `question_type IN ('SINGLE_CHOICE', 'MULTIPLE_CHOICE') AND jsonb_array_length(options) BETWEEN 2 AND 6`;

const badRequest = (extra) => new RequestError('BAD_REQUEST', extra);

function cleanName(raw, field = 'name') {
  if (typeof raw !== 'string') throw badRequest({ errors: [{ field, code: 'REQUIRED' }] });
  const s = raw.trim();
  if (!s) throw badRequest({ errors: [{ field, code: 'REQUIRED' }] });
  if (/\p{Cc}/u.test(s) || [...s].length > 120) throw badRequest({ errors: [{ field, code: 'INVALID' }] });
  return s;
}

function emptyCounts() {
  return {
    visible: { EASY: 0, MEDIUM: 0, HARD: 0, total: 0 },
    hidden: { EASY: 0, MEDIUM: 0, HARD: 0, total: 0 },
  };
}

function mergeCounts(target, src) {
  for (const vis of ['visible', 'hidden']) {
    for (const lvl of ['EASY', 'MEDIUM', 'HARD', 'total']) {
      target[vis][lvl] += src[vis][lvl];
    }
  }
}

async function catalogList(ctx, body) {
  const bank = body?.bank ?? 'EXAM';
  if (!BANKS.includes(bank)) throw badRequest({ field: 'bank' });

  const [{ rows: topicRows }, { rows: countRows }, { rows: roomRows }, { rows: authorRows }] = await Promise.all([
    ctx.db.query(
      `SELECT id, kind, code, name, description, parent_id, sort_order, is_active, created_at, updated_at
       FROM topics
       ORDER BY sort_order ASC, name ASC, id ASC`,
    ),
    ctx.db.query(
      `SELECT topic_id, difficulty, visibility, count(*)::int AS cnt
       FROM questions
       WHERE bank = $1 AND ${VALID_Q_SQL}
       GROUP BY topic_id, difficulty, visibility`,
      [bank],
    ),
    ctx.db.query(
      `SELECT subject_id, count(*)::int AS cnt
       FROM exam_rooms
       WHERE subject_id IS NOT NULL
       GROUP BY subject_id`,
    ),
    ctx.db.query(
      `SELECT DISTINCT u.id, u.login_name, u.display_name
       FROM questions q
       JOIN users u ON u.id = q.author_id
       WHERE ${VALID_Q_SQL}
       ORDER BY u.display_name ASC`,
    ),
  ]);

  const countsByTopic = new Map();
  for (const r of countRows) {
    let c = countsByTopic.get(r.topic_id);
    if (!c) {
      c = emptyCounts();
      countsByTopic.set(r.topic_id, c);
    }
    const bucket = r.visibility === 'HIDDEN' ? c.hidden : c.visible;
    bucket[r.difficulty] += r.cnt;
    bucket.total += r.cnt;
  }

  const roomCountBySubject = new Map(roomRows.map((r) => [r.subject_id, r.cnt]));
  const subjects = [];
  const chaptersById = new Map();
  const subjectsById = new Map();

  for (const r of topicRows) {
    if (r.kind !== 'SUBJECT') continue;
    const node = {
      id: r.id,
      kind: r.kind,
      code: r.code,
      name: r.name,
      description: r.description,
      sortOrder: r.sort_order,
      isActive: r.is_active,
      updatedAt: r.updated_at,
      roomCount: roomCountBySubject.get(r.id) ?? 0,
      counts: emptyCounts(),
      chapters: [],
    };
    subjects.push(node);
    subjectsById.set(r.id, node);
  }

  for (const r of topicRows) {
    if (r.kind !== 'CHAPTER') continue;
    const subj = subjectsById.get(r.parent_id);
    if (!subj) continue;
    const ch = {
      id: r.id,
      kind: r.kind,
      code: r.code,
      name: r.name,
      description: r.description,
      parentId: r.parent_id,
      sortOrder: r.sort_order,
      isActive: r.is_active,
      counts: emptyCounts(),
      topics: [],
    };
    subj.chapters.push(ch);
    chaptersById.set(r.id, { ch, subj });
  }

  for (const r of topicRows) {
    if (r.kind !== 'TOPIC') continue;
    const parent = chaptersById.get(r.parent_id);
    if (!parent) continue;
    const counts = countsByTopic.get(r.id) ?? emptyCounts();
    const tp = {
      id: r.id,
      kind: r.kind,
      code: r.code,
      name: r.name,
      description: r.description,
      parentId: r.parent_id,
      sortOrder: r.sort_order,
      isActive: r.is_active,
      counts,
    };
    parent.ch.topics.push(tp);
    mergeCounts(parent.ch.counts, counts);
    mergeCounts(parent.subj.counts, counts);
  }

  return {
    bank,
    subjects,
    authors: authorRows.map((a) => ({ id: a.id, loginName: a.login_name, displayName: a.display_name })),
  };
}

async function createTopic(ctx, body) {
  const kind = body?.kind ?? 'TOPIC';
  if (!KINDS.includes(kind)) throw badRequest({ field: 'kind' });
  const name = cleanName(body?.name);
  const parentId = body?.parentId ?? null;
  const description = typeof body?.description === 'string' ? body.description.trim() || null : null;
  const code = typeof body?.code === 'string' && body.code.trim() ? body.code.trim() : null;
  const sortOrder = Number.isInteger(body?.sortOrder) ? body.sortOrder : 0;

  if (kind === 'SUBJECT') {
    if (parentId !== null) throw badRequest({ field: 'parentId' });
  } else {
    assertUuid(parentId);
    const expectedParentKind = kind === 'CHAPTER' ? 'SUBJECT' : 'CHAPTER';
    const { rows: [parent] } = await ctx.db.query('SELECT kind FROM topics WHERE id = $1', [parentId]);
    if (!parent) throw new RequestError('NOT_FOUND', { field: 'parentId' });
    if (parent.kind !== expectedParentKind) throw badRequest({ field: 'parentId' });
  }

  let topic;
  try {
    ({ rows: [topic] } = await ctx.db.query(
      `INSERT INTO topics (kind, code, name, description, parent_id, sort_order, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7)
       RETURNING id, kind, code, name, description, parent_id, sort_order, is_active, created_at, updated_at`,
      [kind, code, name, description, parentId, sortOrder, ctx.user.id],
    ));
  } catch (e) {
    if (e.code === '23505') {
      const field = e.constraint === 'topics_code_key' ? 'code' : 'name';
      throw new RequestError('DUPLICATE', { field });
    }
    throw e;
  }

  await audit(ctx, 'catalog.create', { entityType: 'topic', entityId: topic.id, details: { kind, name } });
  return {
    topic: {
      id: topic.id, kind: topic.kind, code: topic.code, name: topic.name,
      description: topic.description, parentId: topic.parent_id, sortOrder: topic.sort_order, isActive: topic.is_active,
    },
  };
}

async function updateTopic(ctx, body) {
  assertUuid(body?.topicId);
  const name = cleanName(body?.name);
  const description = typeof body?.description === 'string' ? body.description.trim() || null : undefined;
  const sortOrder = Number.isInteger(body?.sortOrder) ? body.sortOrder : undefined;

  let topic;
  try {
    ({ rows: [topic] } = await ctx.db.query(
      `UPDATE topics
       SET name = $2,
           description = COALESCE($3, description),
           sort_order = COALESCE($4, sort_order),
           updated_at = now()
       WHERE id = $1
       RETURNING id, kind, code, name, description, parent_id, sort_order, is_active, updated_at`,
      [body.topicId, name, description === undefined ? null : description, sortOrder === undefined ? null : sortOrder],
    ));
  } catch (e) {
    if (e.code === '23505') throw new RequestError('DUPLICATE', { field: 'name' });
    throw e;
  }
  if (!topic) throw new RequestError('NOT_FOUND');

  await audit(ctx, 'catalog.edit', { entityType: 'topic', entityId: topic.id, details: { name } });
  return {
    topic: {
      id: topic.id, kind: topic.kind, code: topic.code, name: topic.name,
      description: topic.description, parentId: topic.parent_id, sortOrder: topic.sort_order, isActive: topic.is_active,
    },
  };
}

async function deleteTopic(ctx, body) {
  assertUuid(body?.topicId);
  const topicId = body.topicId;

  await ctx.transaction(async (tx) => {
    try {
      await assertCatalogUnused(tx, { topicId });
    } catch (e) {
      if (e instanceof RequestError && e.code === 'FORBIDDEN' && e.extra?.reason === 'IN_USE') {
        const { rows: [counts] } = await tx.query(
          `SELECT
             (SELECT count(*)::int FROM topics WHERE parent_id = $1) AS child_count,
             (SELECT count(*)::int FROM questions WHERE topic_id = $1) AS question_count,
             (SELECT count(*)::int FROM exam_rooms WHERE subject_id = $1
                OR matrix_config @> jsonb_build_array(jsonb_build_object('topicId', $1::uuid))) AS room_count`,
          [topicId],
        );
        throw Object.assign(
          new RequestError('FORBIDDEN', {
            reason: 'IN_USE',
            childCount: counts.child_count,
            questionCount: counts.question_count,
            roomCount: counts.room_count,
          }),
          { entityType: 'topic', entityId: topicId },
        );
      }
      throw e;
    }
    await tx.query('DELETE FROM topics WHERE id = $1', [topicId]);
  });

  await audit(ctx, 'catalog.delete', { entityType: 'topic', entityId: topicId });
  return { deletedId: topicId };
}

async function catalogManage(ctx, body) {
  const op = body?.op;
  if (op === 'create') return createTopic(ctx, body);
  if (op === 'update') return updateTopic(ctx, body);
  if (op === 'delete') return deleteTopic(ctx, body);
  throw badRequest({ field: 'op' });
}

register(MSG.CATALOG_LIST, { action: 'question.viewWithAnswers', handler: catalogList });
register(MSG.CATALOG_MANAGE, { action: 'catalog.manage', handler: catalogManage });

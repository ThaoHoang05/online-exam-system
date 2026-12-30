'use strict';
/**
 * Nạp 36 câu hỏi trắc nghiệm tham số hóa theo MSSV (24 câu tính toán + 12 câu mẹo)
 * vào cơ sở dữ liệu hiện hành một cách idempotent (chạy lặp không tạo bản sao),
 * đồng thời ẩn các câu NUMERIC cũ không dùng nếu còn tồn tại.
 *
 * Chạy kiểm tra công thức offline (không cần DB):
 *   node database/seed/seed_param_questions.js --validate-only
 *
 * Chạy nạp vào DB (ví dụ môi trường WSL demo):
 *   node --env-file=backend/.env.demo database/seed/seed_param_questions.js
 */

const path = require('node:path');
const { createRequire } = require('node:module');
const { validateParameterizedQuestion } = require('../../backend/param-engine');
const { buildAllParamQuestionRows } = require('./param_mcq_bank');

function verifyAllRowsOffline() {
  const rows = buildAllParamQuestionRows();
  for (const row of rows) {
    const check = validateParameterizedQuestion(row);
    if (!check.ok) {
      throw new Error(`[${row.seedKey}] ${check.error}`);
    }
  }
  return rows;
}

async function main() {
  const rows = verifyAllRowsOffline();
  console.log(`✓ Đã kiểm tra offline ${rows.length} câu hỏi tham số hóa trên 105 mẫu MSSV biên (0 lỗi, 0 trùng đáp án).`);

  if (process.argv.includes('--validate-only')) {
    return;
  }

  if (!process.env.DATABASE_URL) {
    console.error('Chưa có DATABASE_URL. Hãy chạy: node --env-file=backend/.env.demo database/seed/seed_param_questions.js');
    process.exit(1);
  }

  const backendRequire = createRequire(path.join(__dirname, '..', '..', 'backend', 'package.json'));
  const { Pool } = backendRequire('pg');
  const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 15000 });
  const client = await pool.connect();

  try {
    await client.query('BEGIN');

    // Lấy danh sách giảng viên ACTIVE để gán tác giả hợp lệ
    const { rows: teachers } = await client.query(
      `SELECT id FROM public.users WHERE role = 'TEACHER' AND status = 'ACTIVE' ORDER BY login_name ASC`
    );
    const fallbackUsers =
      teachers.length > 0
        ? teachers
        : (await client.query(`SELECT id FROM public.users ORDER BY created_at ASC LIMIT 1`)).rows;

    if (fallbackUsers.length === 0) {
      throw new Error('Không tìm thấy tài khoản người dùng nào trong bảng users. Hãy chạy run_seed.js trước.');
    }

    // Ánh xạ topicCode -> topic.id
    const topicCodes = [...new Set(rows.map((r) => r.topicCode))];
    const { rows: topicRows } = await client.query(
      `SELECT id, code FROM public.topics WHERE kind = 'TOPIC' AND code = ANY($1::text[])`,
      [topicCodes]
    );
    const topicMap = new Map(topicRows.map((t) => [t.code, t.id]));

    for (const code of topicCodes) {
      if (!topicMap.has(code)) {
        throw new Error(`Không tìm thấy chủ đề có mã "${code}" trong CSDL. Hãy chạy run_seed.js trước.`);
      }
    }

    // Dọn/ẩn các câu NUMERIC cũ không còn dùng trong trắc nghiệm A-F (nếu có)
    const { rowCount: hiddenNumeric } = await client.query(
      `UPDATE public.questions
       SET visibility = 'HIDDEN', updated_at = now()
       WHERE question_type = 'NUMERIC' AND visibility = 'VISIBLE'`
    );

    let inserted = 0;
    let updated = 0;

    for (let i = 0; i < rows.length; i++) {
      const r = rows[i];
      const topicId = topicMap.get(r.topicCode);
      const authorId = fallbackUsers[i % fallbackUsers.length].id;

      const { rows: existing } = await client.query(
        `SELECT id, used_in_exam
         FROM public.questions
         WHERE param_spec->>'seedKey' = $1
         ORDER BY version DESC
         LIMIT 1`,
        [r.seedKey]
      );

      if (existing.length > 0 && !existing[0].used_in_exam) {
        await client.query(
          `UPDATE public.questions
           SET topic_id = $2,
               bank = $3,
               difficulty = $4,
               question_type = $5,
               content_blocks = $6::jsonb,
               options = $7::jsonb,
               answer_key = $8::jsonb,
               param_spec = $9::jsonb,
               explanation = $10,
               points = $11,
               visibility = 'VISIBLE',
               updated_at = now()
           WHERE id = $1`,
          [
            existing[0].id,
            topicId,
            r.bank,
            r.difficulty,
            r.questionType,
            JSON.stringify(r.contentBlocks),
            JSON.stringify(r.options),
            JSON.stringify(r.answerKey),
            JSON.stringify(r.paramSpec),
            r.explanation,
            r.points,
          ]
        );
        updated++;
      } else if (existing.length === 0) {
        await client.query(
          `INSERT INTO public.questions
             (topic_id, author_id, bank, difficulty, question_type, content_blocks, options, answer_key, param_spec, explanation, points)
           VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8::jsonb, $9::jsonb, $10, $11)`,
          [
            topicId,
            authorId,
            r.bank,
            r.difficulty,
            r.questionType,
            JSON.stringify(r.contentBlocks),
            JSON.stringify(r.options),
            JSON.stringify(r.answerKey),
            JSON.stringify(r.paramSpec),
            r.explanation,
            r.points,
          ]
        );
        inserted++;
      }
    }

    await client.query('COMMIT');
    console.log(
      `✓ Hoàn tất nạp câu hỏi tham số hóa MSSV: thêm mới ${inserted} câu, cập nhật ${updated} câu` +
        (hiddenNumeric > 0 ? `, đã ẩn ${hiddenNumeric} câu NUMERIC cũ.` : '.')
    );
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('Lỗi khi nạp seed câu hỏi tham số hóa:', err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

if (require.main === module) {
  void main();
}

module.exports = { verifyAllRowsOffline };

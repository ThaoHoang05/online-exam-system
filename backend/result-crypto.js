'use strict';
/*
 * Mã hóa kết quả bài thi trong CSDL bằng AES-256-GCM (cột result_enc, result_iv, result_tag của attempts).
 * Khóa nằm ở biến RESULT_KEY, không nằm trong CSDL: ai chỉ có bản sao CSDL thì không đọc được cột điểm.
 * Ai được xem do handler kiểm tra trước khi trả: thí sinh của bài, giảng viên chủ phòng, admin.
 */
const crypto = require('node:crypto');
const { RequestError } = require('./errors');

const KEY_VERSION = 1;
const PLAIN_SIZE = 96;   // đệm cho bằng nhau, nếu không độ dài bản mã làm lộ đạt hay không đạt
const GCM = { authTagLength: 16 };

function readKey() {
  const hex = process.env.RESULT_KEY ?? '';
  if (!/^[0-9a-f]{64}$/i.test(hex)) throw new Error('RESULT_KEY must be 64 hex characters');
  return Buffer.from(hex, 'hex');
}

/** Trả các giá trị theo thứ tự cột: result_enc, result_iv, result_tag, key_version */
function sealResult(attemptId, { correctCount, score, passed }) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', readKey(), iv, GCM);
  cipher.setAAD(Buffer.from(attemptId));   // gắn với bài này: chép bản mã sang bài khác thì không mở được
  const text = JSON.stringify({ correctCount, score, passed }).padEnd(PLAIN_SIZE);
  const enc = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [enc, iv, cipher.getAuthTag(), KEY_VERSION];
}

/** row: dòng attempts. Trả { correctCount, score, passed }, toàn null nếu chưa chấm. Sai khóa hoặc bị sửa: RESULT_UNREADABLE. */
function openResult(attemptId, row) {
  if (!row.result_enc) {   // chưa chấm, hoặc chấm trước khi có mã hóa: xem scripts/encrypt-results.js
    return { correctCount: row.correct_count, score: row.score == null ? null : Number(row.score), passed: row.passed };
  }
  const key = readKey();
  try {
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, row.result_iv, GCM);
    decipher.setAAD(Buffer.from(attemptId));
    decipher.setAuthTag(row.result_tag);
    return JSON.parse(Buffer.concat([decipher.update(row.result_enc), decipher.final()]).toString('utf8'));
  } catch {
    throw new RequestError('RESULT_UNREADABLE');
  }
}

/** Gọi lúc khởi động: thiếu khóa, hoặc khóa khác với khóa đã mã hóa dữ liệu, thì ném lỗi thay vì ghi lẫn hai khóa. */
async function checkResultKey(db) {
  readKey();
  const { rows } = await db.query(
    `SELECT id, result_enc, result_iv, result_tag FROM attempts WHERE result_enc IS NOT NULL ORDER BY submitted_at DESC NULLS LAST LIMIT 5`);
  const opens = (row) => { try { openResult(row.id, row); return true; } catch { return false; } };
  if (rows.length && !rows.some(opens)) throw new Error('RESULT_KEY is not the key that encrypted the results in this database');
}

module.exports = { sealResult, openResult, checkResultKey };

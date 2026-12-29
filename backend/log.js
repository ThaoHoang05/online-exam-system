'use strict';
/*
 * Mọi dòng log của backend đi qua đây để có cùng một dạng với gateway (gateway/src/log.c):
 *   22:57:49  ✓ CLIENT   #1 127.0.0.1 online (total 1)
 * Chỉ tô màu khi in ra terminal và không đặt NO_COLOR. Ghi ra file thì không màu và có thêm ngày.
 * Không đưa payload vào log: có thể chứa mật khẩu, token hoặc đáp án.
 */
const STYLE = {
  info: ['•', '\x1b[36m'],
  ok: ['✓', '\x1b[32m'],
  warn: ['!', '\x1b[33m'],
  error: ['✗', '\x1b[31m'],
};
const DIM = '\x1b[2m', BOLD = '\x1b[1m', RESET = '\x1b[0m';

const usesColor = (stream) => Boolean(stream.isTTY) && !process.env.NO_COLOR;

/** 'sv-SE' cho dạng YYYY-MM-DD HH:MM:SS theo giờ máy */
function formatLine(level, tag, message, { tty, color, now = new Date() }) {
  const [mark, code] = STYLE[level];
  const paint = (c) => (color ? c : '');
  const when = now.toLocaleString('sv-SE').slice(tty ? 11 : 0);
  // Thông báo lỗi có thể mang dữ liệu từ ngoài: bỏ ký tự điều khiển để không giả được dòng log hay đổi màu terminal
  const text = String(message).replace(/[\x00-\x1f\x7f-\x9f]+/g, ' ');
  const body = level === 'warn' || level === 'error' ? paint(code) : '';
  return `${paint(DIM)}${when}${paint(RESET)}  ${paint(code)}${mark} ${tag.padEnd(8)}${paint(RESET)} ${body}${text}${paint(RESET)}`;
}

const writer = (level, stream) => (tag, message) =>
  stream.write(`${formatLine(level, tag, message, { tty: stream.isTTY, color: usesColor(stream) })}\n`);

/** Khung thông tin lúc khởi động. rows: [[tên, giá trị], ...] */
function banner(title, rows) {
  const paint = (c) => (usesColor(process.stdout) ? c : '');
  process.stdout.write([
    '', `${paint(DIM)}╭─${paint(RESET)} ${paint(BOLD)}${title}${paint(RESET)}`,
    ...rows.map(([name, value]) => `${paint(DIM)}│  ${name.padEnd(10)}${paint(RESET)}${value}`),
    `${paint(DIM)}╰─${paint(RESET)}`, '', '',
  ].join('\n'));
}

module.exports = {
  formatLine, banner,
  info: writer('info', process.stdout), ok: writer('ok', process.stdout),
  warn: writer('warn', process.stdout), error: writer('error', process.stderr),
};

'use strict';
/*
 * Bộ đóng gói / cắt frame bằng JavaScript, cùng định dạng với frame.h:
 *   [length 4 byte BE][type 1 byte][corrId 4 byte BE][payload]
 *   length = 5 + độ dài payload
 * Dùng chung cho backend (Node.js) và sau này cho Electron main process.
 * Quy ước nhóm: sửa định dạng thì sửa cùng lúc frame.h, frame.c và file này.
 */

const HEADER_SIZE = 9;
const MIN_LENGTH = 5;
const CLIENT_MAX_PAYLOAD = 1024 * 1024;      // FRAME_MAX_PAYLOAD
const IPC_MAX_PAYLOAD = 16 * 1024 * 1024;    // IPC_MAX_PAYLOAD

const MSG = Object.freeze({
  HELLO: 0x01, HELLO_OK: 0x02,
  PING: 0x03, PONG: 0x04,
  ECHO: 0x05, ECHO_OK: 0x06,
  BYE: 0x07, BYE_OK: 0x08,
  NOTICE: 0x09,
  AUTH_LOGIN: 0x10, AUTH_LOGIN_OK: 0x11,
  AUTH_LOGOUT: 0x12, AUTH_LOGOUT_OK: 0x13,
  AUTH_CHANGE_PW: 0x14, AUTH_CHANGE_PW_OK: 0x15,
  AUTH_RESUME: 0x16, AUTH_RESUME_OK: 0x17,
  ACCOUNT_LIST: 0x20, ACCOUNT_LIST_OK: 0x21,
  ACCOUNT_CREATE_TEACHER: 0x22, ACCOUNT_CREATE_TEACHER_OK: 0x23,
  ACCOUNT_IMPORT_STUDENTS: 0x24, ACCOUNT_IMPORT_STUDENTS_OK: 0x25,   // gateway chờ lệnh này lâu hơn, xem frame.h
  ACCOUNT_UPDATE: 0x26, ACCOUNT_UPDATE_OK: 0x27,
  ACCOUNT_RESET_PW: 0x28, ACCOUNT_RESET_PW_OK: 0x29,
  LOG_QUERY: 0x2a, LOG_QUERY_OK: 0x2b,
  CONFIG_GET: 0x2c, CONFIG_GET_OK: 0x2d,
  CONFIG_SET: 0x2e, CONFIG_SET_OK: 0x2f,
  CATALOG_LIST: 0x30, CATALOG_LIST_OK: 0x31,
  CATALOG_MANAGE: 0x32, CATALOG_MANAGE_OK: 0x33,
  QUESTION_LIST: 0x34, QUESTION_LIST_OK: 0x35,
  QUESTION_CREATE: 0x36, QUESTION_CREATE_OK: 0x37,
  QUESTION_UPDATE: 0x38, QUESTION_UPDATE_OK: 0x39,
  QUESTION_VISIBILITY: 0x3a, QUESTION_VISIBILITY_OK: 0x3b,
  QUESTION_DELETE: 0x3c, QUESTION_DELETE_OK: 0x3d,

  MATRIX_CHECK: 0x3e, MATRIX_CHECK_OK: 0x3f,

  ROOM_LIST: 0x40, ROOM_LIST_OK: 0x41,
  ROOM_DETAIL: 0x42, ROOM_DETAIL_OK: 0x43,
  ROOM_CREATE: 0x44, ROOM_CREATE_OK: 0x45,
  ROOM_UPDATE: 0x46, ROOM_UPDATE_OK: 0x47,
  ROOM_DELETE: 0x48, ROOM_DELETE_OK: 0x49,
  ROOM_ROSTER_ADD: 0x4a, ROOM_ROSTER_ADD_OK: 0x4b,
  ROOM_ROSTER_REMOVE: 0x4c, ROOM_ROSTER_REMOVE_OK: 0x4d,
  ROOM_STATUS_CHANGE: 0x4e, ROOM_STATUS_CHANGE_OK: 0x4f,

  ATTEMPT_START: 0x60, ATTEMPT_START_OK: 0x61,
  ATTEMPT_STATE: 0x62, ATTEMPT_STATE_OK: 0x63,
  ATTEMPT_SAVE_ANSWER: 0x64, ATTEMPT_SAVE_ANSWER_OK: 0x65,
  ATTEMPT_SUBMIT: 0x66, ATTEMPT_SUBMIT_OK: 0x67,
  ATTEMPT_RESULT: 0x68, ATTEMPT_RESULT_OK: 0x69,

  ERROR: 0x7f,
  IPC_SEND: 0x50, IPC_CONN_OPEN: 0x51, IPC_CONN_CLOSE: 0x52,
});

// Dải mã loại thông điệp, khớp với frame.h (người phụ trách từng dải: backend/README.md)
const RANGE = Object.freeze({
  BIZ_FIRST: 0x10, BIZ_LAST: 0x4f,      // yêu cầu nghiệp vụ
  IPC_FIRST: 0x50, IPC_LAST: 0x5f,      // chỉ gateway <-> backend
  BIZ2_FIRST: 0x60, BIZ2_LAST: 0x7e,    // yêu cầu nghiệp vụ (tiếp)
});

/** Đóng gói một frame. payload: Buffer hoặc string (UTF-8). */
function encodeFrame(type, corrId, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? '', 'utf8');
  const out = Buffer.allocUnsafe(HEADER_SIZE + body.length);
  out.writeUInt32BE(MIN_LENGTH + body.length, 0);
  out.writeUInt8(type, 4);
  out.writeUInt32BE(corrId >>> 0, 5);
  body.copy(out, HEADER_SIZE);
  return out;
}

/**
 * Giữ byte dở giữa các lần nhận. push(chunk) trả về mảng frame hoàn chỉnh.
 * Ném lỗi khi độ dài sai: phía gọi phải đóng kết nối (không còn biết frame sau ở đâu).
 */
class FrameDecoder {
  constructor(maxPayload = IPC_MAX_PAYLOAD) {
    this.maxPayload = maxPayload;
    this.chunks = [];
    this.buffered = 0;
  }

  push(chunk) {
    this.chunks.push(chunk);
    this.buffered += chunk.length;
    const frames = [];
    let buf = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.buffered);
    let off = 0;

    while (buf.length - off >= 4) {
      const length = buf.readUInt32BE(off);
      // Kiểm tra NGAY khi có 4 byte, trước khi chờ thêm (giống frame.c)
      if (length < MIN_LENGTH || length - MIN_LENGTH > this.maxPayload) {
        throw new Error(`bad frame length ${length}`);
      }
      if (buf.length - off - 4 < length) break;            // thân chưa đủ
      frames.push({
        type: buf.readUInt8(off + 4),
        corrId: buf.readUInt32BE(off + 5),
        payload: buf.subarray(off + HEADER_SIZE, off + 4 + length),
      });
      off += 4 + length;
    }

    // Giữ lại phần dở; copy để không giữ cả bộ đệm lớn chỉ vì vài byte cuối
    const rest = buf.length - off;
    this.chunks = rest > 0 ? [Buffer.from(buf.subarray(off))] : [];
    this.buffered = rest;
    return frames;
  }
}

module.exports = { MSG, RANGE, HEADER_SIZE, CLIENT_MAX_PAYLOAD, IPC_MAX_PAYLOAD, encodeFrame, FrameDecoder };

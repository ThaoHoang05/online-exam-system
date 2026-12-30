'use strict';
// Phải đặt trước khi thread pool của libuv chạy (bcrypt băm trong pool này, mặc định chỉ 4 luồng)
process.env.UV_THREADPOOL_SIZE ??= String(require('node:os').availableParallelism());
/*
 * Backend nghiệp vụ. Nghe trên Unix domain socket,
 * chỉ gateway C kết nối vào. Sau này chạy trong Electron main (Server Console).
 *
 *   node --env-file=.env backend/backend.js [--socket /tmp/exam-backend.sock]
 *
 * Gateway -> backend:
 *   - yêu cầu của client: type = loại của client, corrId = ipcId do gateway cấp,
 *     payload = {"connId": N, "body": <payload gốc của client>}
 *   - IPC_CONN_OPEN / IPC_CONN_CLOSE (corrId 0): client vào / ra
 * Backend -> gateway:
 *   - trả lời: type = loại trả lời cho client, corrId = đúng ipcId, payload = body
 *   - IPC_SEND (corrId 0): đẩy một frame tới client connId bất kỳ lúc nào
 *
 * Kết nối chưa đăng nhập chỉ gửi được AUTH_LOGIN, AUTH_RESUME (HELLO, PING do gateway tự trả lời); xem auth/index.js.
 *
 * EXAM_TEST=1 (chỉ để kiểm thử): gửi ECHO không cần đăng nhập, không bắt buộc có DATABASE_URL, và bật
 * hai lệnh trong ECHO: body.delayMs (trả lời chậm), body.pushAll (đẩy NOTICE cho mọi client).
 */
const fs = require('node:fs');
const net = require('node:net');
const log = require('./log');
const { MSG, IPC_MAX_PAYLOAD, encodeFrame, FrameDecoder } = require('./frame');
const { createPool } = require('./db');
const { createAuth } = require('./auth');
const registry = require('./auth/registry');
const { getSettings, loadSettings } = require('./settings');
const { checkResultKey } = require('./result-crypto');
const { startRoomScheduler } = require('./room-scheduler');
// Nạp các file lệnh nghiệp vụ ở đây (mỗi file tự gọi register), ví dụ: require('./rooms');
require('./attempts');
require('./accounts');
require('./logs');
require('./catalog');
require('./questions');
require('./rooms');
require('./practice');
require('./stats');

const args = process.argv.slice(2);
const socketArg = args.indexOf('--socket');
const socketPath = socketArg >= 0 && args[socketArg + 1] ? args[socketArg + 1] : '/tmp/exam-backend.sock';
const TEST_MODE = process.env.EXAM_TEST === '1';

if (!process.env.DATABASE_URL && !TEST_MODE) {
  log.error('CONFIG', 'DATABASE_URL is not set. Run: node --env-file=.env backend/backend.js');
  process.exit(1);
}

if (!(getSettings().session_idle_minutes > 0)) {
  log.error('CONFIG', 'SESSION_IDLE_SECONDS must be a positive number');
  process.exit(1);
}

const clients = new Map();   // connId -> conn, xem auth/index.js
let gateway = null;          // socket tới gateway (chỉ một)
let stopRoomScheduler = null;

const pool = createPool();
pool.on('error', (e) => log.error('DB', `database connection lost: ${e.message}`));   // không bắt thì cả backend sập
const auth = createAuth({ pool, push: pushTo, log: (...a) => log.error('AUTH', a.join(' ')), getSettings });
setInterval(auth.sweep, 60 * 1000);

function send(type, corrId, obj) {
  if (!gateway) return;
  gateway.write(encodeFrame(type, corrId, typeof obj === 'string' ? obj : JSON.stringify(obj)));
}

/** Đẩy một frame tới client connId qua gateway: IPC_SEND = connId(8) + type(1) + body */
function pushTo(connId, type, obj) {
  const body = Buffer.from(JSON.stringify(obj), 'utf8');
  const payload = Buffer.allocUnsafe(9 + body.length);
  payload.writeBigUInt64BE(BigInt(connId), 0);
  payload.writeUInt8(type, 8);
  body.copy(payload, 9);
  if (gateway) gateway.write(encodeFrame(MSG.IPC_SEND, 0, payload));
}

/** Gửi NOTICE tới mọi client đang kết nối. */
function broadcastNotice(body) {
  for (const connId of clients.keys()) {
    pushTo(connId, MSG.NOTICE, body);
  }
}

function handleRequest(f) {
  // Gateway ghép payload thô của client vào giữa {"connId":N,"body": và }. Phải parse riêng phần body:
  // parse cả gói thì client gửi  1,"connId":5  sẽ mạo danh được kết nối số 5.
  const text = f.payload.toString('utf8');
  const head = /^\{"connId":(\d+),"body":/.exec(text);
  let body;
  try {
    body = JSON.parse(text.slice(head[0].length, -1));
  } catch {
    return send(MSG.ERROR, f.corrId, { code: 'BAD_REQUEST', detail: 'payload is not JSON' });
  }
  const connId = Number(head[1]);
  const conn = clients.get(connId);
  if (!conn) return;   // kết nối đã đóng

  // Gateway nối lại trong lúc đang xử lý thì ipcId cũ không còn nghĩa: bỏ trả lời, tránh đưa token nhầm người
  const from = gateway;
  const reply = (type, obj) => { if (gateway === from) send(type, f.corrId, obj); };
  // Mỗi kết nối xử lý lần lượt: lệnh gửi liền sau đăng nhập phải thấy kết quả đăng nhập
  conn.queue = conn.queue.then(() => dispatch(conn, f.type, body, reply)).catch((e) => {
    log.error('REQUEST', `#${connId} 0x${f.type.toString(16)} failed: ${e.message}`);
    reply(MSG.ERROR, { code: 'SERVICE_UNAVAILABLE' });
  });
}

async function dispatch(conn, type, body, reply) {
  if (conn.closed) return;
  if (type !== MSG.ECHO) return registry.dispatch({ auth, pool, broadcastNotice }, conn, type, body, reply);

  const denied = await auth.check(conn, type);
  if (denied && !TEST_MODE) return reply(MSG.ERROR, { code: denied });
  if (TEST_MODE && body && typeof body.pushAll === 'string') {
    for (const id of clients.keys()) pushTo(id, MSG.NOTICE, { text: body.pushAll, from: conn.connId });
  }
  const echo = () => reply(MSG.ECHO_OK, body);
  if (TEST_MODE && body && Number.isInteger(body.delayMs)) setTimeout(echo, body.delayMs);
  else echo();
}

function handleFrame(f) {
  switch (f.type) {
    case MSG.IPC_CONN_OPEN: {
      const { connId, ip } = JSON.parse(f.payload.toString('utf8'));
      clients.set(connId, auth.open(connId, ip));
      log.ok('CLIENT', `#${connId} ${ip} online (total ${clients.size})`);
      return;
    }
    case MSG.IPC_CONN_CLOSE: {
      const { connId, reason } = JSON.parse(f.payload.toString('utf8'));
      const conn = clients.get(connId);
      if (conn) auth.close(conn);
      clients.delete(connId);
      log.info('CLIENT', `#${connId} offline: ${reason} (total ${clients.size})`);
      return;
    }
    default:
      return handleRequest(f);
  }
}

const server = net.createServer((sock) => {
  if (gateway) {
    log.warn('GATEWAY', 'second gateway connection refused');
    sock.destroy();
    return;
  }
  gateway = sock;   // clients đang rỗng; gateway sẽ gửi lại IPC_CONN_OPEN cho mọi client đang mở
  log.ok('GATEWAY', 'gateway connected');
  const decoder = new FrameDecoder(IPC_MAX_PAYLOAD);

  sock.on('data', (chunk) => {
    let frames;
    try {
      frames = decoder.push(chunk);
    } catch (e) {
      log.error('GATEWAY', `bad frame from gateway: ${e.message}`);
      sock.destroy();
      return;
    }
    for (const f of frames) handleFrame(f);
  });
  sock.on('close', () => {
    log.warn('GATEWAY', 'gateway disconnected');
    if (gateway === sock) gateway = null;
    // connId bắt đầu lại từ 1 nếu gateway khởi động lại: phiên không được trỏ tới connId cũ
    for (const conn of clients.values()) auth.close(conn);
    clients.clear();
  });
  sock.on('error', (e) => log.error('GATEWAY', `gateway socket error: ${e.message}`));
});

/** CSDL hỏng thì thoát ngay, thay vì chạy rồi để từng người đăng nhập nhận lỗi */
async function loadFromDatabase() {
  try {
    await loadSettings(pool);
  } catch (e) {
    log.error('DB', `cannot use the database in DATABASE_URL: ${e.message || e.code}`);
    if (e.code === '42P01') log.error('DB', 'Tables are missing. Run: node --env-file=.env backend/scripts/migrate.js');
    process.exit(1);
  }
  try {
    await checkResultKey(pool);
  } catch (e) {
    log.error('CONFIG', `${e.message}. See RESULT_KEY in backend/.env.example`);
    process.exit(1);
  }
}

async function start() {
  if (process.env.DATABASE_URL) await loadFromDatabase();

  if (!TEST_MODE && process.env.DATABASE_URL) {
    stopRoomScheduler = startRoomScheduler({
      pool,
      broadcastNotice,
      notifyUser: auth.notify,
      log: (m) => log[/failed/.test(m) ? 'error' : 'info']('ROOM', m),
    });
  }

  // Xóa file socket cũ còn sót lại từ lần chạy trước, nếu không listen sẽ báo EADDRINUSE
  try { fs.unlinkSync(socketPath); } catch {}
  server.listen(socketPath, onListening);
}

function onListening() {
  // Chỉ tiến trình cùng người dùng mới kết nối được (gateway kiểm tra ngược lại bằng SO_PEERCRED)
  fs.chmodSync(socketPath, 0o600);
  log.banner('EXAM BACKEND', [
    ['socket', socketPath],
    ['pid', process.pid],
    ...(TEST_MODE ? [['mode', 'TEST MODE']] : []),
  ]);
}

start();

function shutdown(sig) {
  log.info('SYSTEM', `received ${sig}, shutting down`);
  stopRoomScheduler?.();
  server.close();
  if (gateway) gateway.destroy();
  try { fs.unlinkSync(socketPath); } catch {}
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

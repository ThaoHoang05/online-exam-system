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
 * Kết nối chưa đăng nhập chỉ gửi được AUTH_LOGIN (HELLO, PING do gateway tự trả lời); xem auth.js.
 *
 * EXAM_TEST=1 (chỉ để kiểm thử): gửi ECHO không cần đăng nhập, không bắt buộc có DATABASE_URL, và bật
 * hai lệnh trong ECHO: body.delayMs (trả lời chậm), body.pushAll (đẩy NOTICE cho mọi client).
 */
const fs = require('node:fs');
const net = require('node:net');
const { Pool } = require('pg');
const { MSG, IPC_MAX_PAYLOAD, encodeFrame, FrameDecoder } = require('./frame');
const { createAuth, gateError } = require('./auth');

const args = process.argv.slice(2);
const socketArg = args.indexOf('--socket');
const socketPath = socketArg >= 0 && args[socketArg + 1] ? args[socketArg + 1] : '/tmp/exam-backend.sock';
const TEST_MODE = process.env.EXAM_TEST === '1';

if (!process.env.DATABASE_URL && !TEST_MODE) {
  console.error('DATABASE_URL is not set. Run: node --env-file=.env backend/backend.js');
  process.exit(1);
}

const clients = new Map();   // connId -> { connId, ip, auth, queue }, xem auth.js
let gateway = null;          // socket tới gateway (chỉ một)

function log(...a) {
  console.log(new Date().toISOString(), ...a);
}

const pool = new Pool({ connectionString: process.env.DATABASE_URL, connectionTimeoutMillis: 5000 });
pool.on('error', (e) => log('database connection lost:', e.message));   // không bắt thì cả backend sập
const auth = createAuth({ pool, clients, log });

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

  if (auth.handles(f.type)) {
    // Gateway nối lại trong lúc đang xử lý thì ipcId cũ không còn nghĩa: bỏ trả lời, tránh đưa token nhầm người
    const from = gateway;
    auth.handle(conn, f.type, body, (type, obj) => { if (gateway === from) send(type, f.corrId, obj); });
    return;
  }
  const denied = gateError(conn.auth, f.type);
  if (denied && !(TEST_MODE && f.type === MSG.ECHO)) return send(MSG.ERROR, f.corrId, { code: denied });

  switch (f.type) {
    case MSG.ECHO: {
      if (TEST_MODE && body && typeof body.pushAll === 'string') {
        for (const id of clients.keys()) pushTo(id, MSG.NOTICE, { text: body.pushAll, from: connId });
      }
      const reply = () => send(MSG.ECHO_OK, f.corrId, body === undefined ? null : body);
      if (TEST_MODE && body && Number.isInteger(body.delayMs)) setTimeout(reply, body.delayMs);
      else reply();
      return;
    }
    default:
      return send(MSG.ERROR, f.corrId, { code: 'UNKNOWN_TYPE' });
  }
}

function handleFrame(f) {
  switch (f.type) {
    case MSG.IPC_CONN_OPEN: {
      const { connId, ip } = JSON.parse(f.payload.toString('utf8'));
      clients.set(connId, { connId, ip, auth: null, queue: Promise.resolve() });
      log(`client #${connId} ${ip} online (total ${clients.size})`);
      return;
    }
    case MSG.IPC_CONN_CLOSE: {
      const { connId, reason } = JSON.parse(f.payload.toString('utf8'));
      clients.delete(connId);
      log(`client #${connId} offline: ${reason} (total ${clients.size})`);
      return;
    }
    default:
      return handleRequest(f);
  }
}

// Xóa file socket cũ còn sót lại từ lần chạy trước, nếu không listen sẽ báo EADDRINUSE
try { fs.unlinkSync(socketPath); } catch {}

const server = net.createServer((sock) => {
  if (gateway) {
    log('second gateway connection refused');
    sock.destroy();
    return;
  }
  gateway = sock;
  clients.clear();   // gateway sẽ gửi lại IPC_CONN_OPEN cho mọi client đang mở
  log('gateway connected');
  const decoder = new FrameDecoder(IPC_MAX_PAYLOAD);

  sock.on('data', (chunk) => {
    let frames;
    try {
      frames = decoder.push(chunk);
    } catch (e) {
      log('bad frame from gateway:', e.message);
      sock.destroy();
      return;
    }
    for (const f of frames) handleFrame(f);
  });
  sock.on('close', () => {
    log('gateway disconnected');
    if (gateway === sock) gateway = null;
    clients.clear();
  });
  sock.on('error', (e) => log('gateway socket error:', e.message));
});

server.listen(socketPath, () => {
  // Chỉ tiến trình cùng người dùng mới kết nối được (gateway kiểm tra ngược lại bằng SO_PEERCRED)
  fs.chmodSync(socketPath, 0o600);
  log(`backend listening on ${socketPath} (pid ${process.pid}${TEST_MODE ? ', TEST MODE' : ''})`);
});

function shutdown(sig) {
  log(`received ${sig}, shutting down`);
  server.close();
  if (gateway) gateway.destroy();
  try { fs.unlinkSync(socketPath); } catch {}
  process.exit(0);
}
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

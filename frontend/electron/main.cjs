
"use strict";

const { app, BrowserWindow, ipcMain } = require("electron");
const net = require("node:net");
const path = require("node:path");

const { GatewayClient } = require("./gatewayClient.cjs");
const { MSG } = require(path.join(__dirname, "../../backend/frame.js"));

const WEB_URL = process.env.EXAM_WEB_URL || "http://localhost:3000";
const GATEWAY_HOST = process.env.EXAM_GATEWAY_HOST || "127.0.0.1";
const GATEWAY_PORT = Number(process.env.EXAM_GATEWAY_PORT || "5500");

const HEADER_SIZE = 9;
const MIN_LENGTH = 5;
const CLIENT_MAX_PAYLOAD = 1024 * 1024;
const MSG_HELLO = 0x01;
const MSG_PING = 0x03;
const MSG_PONG = 0x04;
const MSG_NOTICE = 0x09;
const MSG_ERROR = 0x7f;

let mainWindow = null;
let sock = null;
let nextCorrId = 1;
let reconnectTimer = null;
let pingTimer = null;
const pending = new Map();

function encodeFrame(type, corrId, payload) {
  const body = Buffer.isBuffer(payload) ? payload : Buffer.from(payload ?? "", "utf8");
  const out = Buffer.allocUnsafe(HEADER_SIZE + body.length);
  out.writeUInt32BE(MIN_LENGTH + body.length, 0);
  out.writeUInt8(type, 4);
  out.writeUInt32BE(corrId >>> 0, 5);
  body.copy(out, HEADER_SIZE);
  return out;
}

class FrameDecoder {
  constructor() {
    this.chunks = [];
    this.buffered = 0;
  }
  push(chunk) {
    this.chunks.push(chunk);
    this.buffered += chunk.length;
    const frames = [];
    const buf = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks, this.buffered);
    let off = 0;
    while (buf.length - off >= 4) {
      const length = buf.readUInt32BE(off);
      if (length < MIN_LENGTH || length - MIN_LENGTH > CLIENT_MAX_PAYLOAD) {
        throw new Error(`bad frame length ${length}`);
      }
      if (buf.length - off - 4 < length) break;
      frames.push({
        type: buf.readUInt8(off + 4),
        corrId: buf.readUInt32BE(off + 5),
        payload: buf.subarray(off + HEADER_SIZE, off + 4 + length),
      });
      off += 4 + length;
    }
    const rest = buf.length - off;
    this.chunks = rest > 0 ? [Buffer.from(buf.subarray(off))] : [];
    this.buffered = rest;
    return frames;
  }
}

function rejectAllPending(errMsg) {
  for (const [, entry] of pending) {
    clearTimeout(entry.timer);
    entry.resolve({ ok: false, error: errMsg });
  }
  pending.clear();
}

function sendRaw(type, payload, timeoutMs = 15000) {
  return new Promise((resolve) => {
    if (!sock || sock.destroyed) {
      resolve({ ok: false, error: "GATEWAY_NOT_CONNECTED" });
      return;
    }
    const corrId = nextCorrId++;
    if (nextCorrId > 0x7fffffff) nextCorrId = 1;
    const timer = setTimeout(() => {
      pending.delete(corrId);
      resolve({ ok: false, error: "REQUEST_TIMEOUT" });
    }, timeoutMs);
    pending.set(corrId, { resolve, timer });
    sock.write(encodeFrame(type, corrId, JSON.stringify(payload ?? {})));
  });
}

function connectGateway() {
  if (sock && !sock.destroyed) return;
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }

  const decoder = new FrameDecoder();
  const s = net.connect(GATEWAY_PORT, GATEWAY_HOST);
  sock = s;

  s.on("connect", () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("exam:push", { type: 0, payload: { kind: "CONNECTION_UP" } });
    }
    void sendRaw(MSG_HELLO, { protocol: 1 });
    if (pingTimer) clearInterval(pingTimer);
    pingTimer = setInterval(() => {
      if (sock && !sock.destroyed) {
        sock.write(encodeFrame(MSG_PING, 0, "{}"));
      }
    }, 10000);
  });

  s.on("data", (chunk) => {
    let frames;
    try {
      frames = decoder.push(chunk);
    } catch {
      s.destroy();
      return;
    }
    for (const f of frames) {
      if (f.type === MSG_PONG) continue;
      let parsed = {};
      try {
        parsed = f.payload.length ? JSON.parse(f.payload.toString("utf8")) : {};
      } catch {
        parsed = {};
      }
      if (f.corrId === 0 || f.type === MSG_NOTICE) {
        if (mainWindow && !mainWindow.isDestroyed()) {
          mainWindow.webContents.send("exam:push", { type: f.type, payload: parsed });
        }
        continue;
      }
      const entry = pending.get(f.corrId);
      if (!entry) continue;
      clearTimeout(entry.timer);
      pending.delete(f.corrId);
      if (f.type === MSG_ERROR) {
        entry.resolve({ ok: false, error: parsed.code || "ERROR", data: parsed });
      } else {
        entry.resolve({ ok: true, data: parsed });
      }
    }
  });

  const onClose = () => {
    if (pingTimer) {
      clearInterval(pingTimer);
      pingTimer = null;
    }
    if (sock === s) sock = null;
    rejectAllPending("GATEWAY_DISCONNECTED");
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send("exam:push", { type: 0, payload: { kind: "CONNECTION_DOWN" } });
    }
    if (!reconnectTimer) {
      reconnectTimer = setTimeout(connectGateway, 2000);
    }
  };

  s.on("close", onClose);
  s.on("error", () => {
    // 'close' fires right after 'error'
  });
}

const gatewayClient = new GatewayClient({
  host: GATEWAY_HOST,
  port: GATEWAY_PORT,
});

function sendToRenderer(channel, data) {
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed() && !window.webContents.isDestroyed()) {
      window.webContents.send(channel, data);
    }
  }
}

gatewayClient.on("state", (status) => {
  sendToRenderer("exam:connectionState", status);
});

gatewayClient.on("push", (message) => {
  sendToRenderer("exam:push", message);
});

gatewayClient.on("authenticated", (authInfo) => {
  sendToRenderer("exam:authenticated", authInfo);
});

gatewayClient.on("authExpired", (event) => {
  sendToRenderer("exam:authExpired", event);
});

gatewayClient.on("connectionError", (error) => {
  console.error("[Gateway] Connection error:", error.message);
});

gatewayClient.on("protocolError", (error) => {
  console.error("[Gateway] Protocol error:", error);
});

gatewayClient.on("pingError", (error) => {
  console.error("[Gateway] Ping error:", error.code);
});

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 1024,
    minHeight: 680,
    title: "ChiiExam",
    backgroundColor: "#fffaf3",
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  mainWindow.loadURL(WEB_URL);

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

function isAllowedRequestType(type) {
  if (!Number.isInteger(type) || type % 2 !== 0) {
    return false;
  }

  return (
    (type >= 0x10 && type <= 0x4e) ||
    (type >= 0x60 && type <= 0x7e)
  );
}

ipcMain.handle("exam:getGatewayConfig", () => ({
  host: GATEWAY_HOST,
  port: GATEWAY_PORT,
}));

ipcMain.handle("exam:getConnectionState", () => {
  return gatewayClient.getStatus();
});

ipcMain.handle("exam:getServerTime", () => {
  return gatewayClient.getServerNow();
});

ipcMain.handle("exam:connect", () => {
  gatewayClient.start();
  return gatewayClient.getStatus();
});

ipcMain.handle("exam:sendRequest", async (_event, message) => {
  if (
    !message ||
    !isAllowedRequestType(message.type) ||
    typeof message.payload !== "object" ||
    message.payload === null ||
    Array.isArray(message.payload)
  ) {
    return {
      ok: false,
      error: "INVALID_REQUEST",
    };
  }

  try {
    const data = await gatewayClient.sendRequest(
      message.type,
      message.payload
    );

    return {
      ok: true,
      data,
    };
  } catch (error) {
    return {
      ok: false,
      error: error.code || "GATEWAY_ERROR",
      message: error.message,
      details: error.extra || {},
    };
  }
  const { type, payload } = message ?? {};
  if (!sock || sock.destroyed) {
    connectGateway();
    return { ok: false, error: "GATEWAY_NOT_CONNECTED" };
  }
  return sendRaw(type, payload);
});

app.whenReady().then(() => {
  connectGateway();
  createWindow();

  // Tự động kết nối Gateway khi Electron khởi động.
  gatewayClient.start();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("before-quit", () => {
  gatewayClient.stop();
});

app.on("window-all-closed", () => {
  if (reconnectTimer) clearTimeout(reconnectTimer);
  if (pingTimer) clearInterval(pingTimer);
  if (sock && !sock.destroyed) sock.destroy();
  if (process.platform !== "darwin") {
    app.quit();
  }
});

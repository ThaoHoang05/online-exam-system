
"use strict";

const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");

const { GatewayClient } = require("./gatewayClient.cjs");

const WEB_URL = process.env.EXAM_WEB_URL || "http://localhost:3000";
const GATEWAY_HOST = process.env.EXAM_GATEWAY_HOST || "127.0.0.1";
const GATEWAY_PORT = Number(process.env.EXAM_GATEWAY_PORT || "5500");

let mainWindow = null;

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

  // Giao diện nghe trạng thái mạng qua kênh push. "reconnecting" lặp lại ở mỗi lần thử, nên trang vừa tải lại cũng biết đang mất mạng
  const kind = { connected: "CONNECTION_UP", reconnecting: "CONNECTION_DOWN" }[status.state];
  if (kind) sendToRenderer("exam:push", { type: 0, payload: { kind } });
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

    // Không bao giờ trả token đăng nhập ra renderer (H5 / N14); token chỉ nằm trong Main Process.
    const safeData =
      data && typeof data === "object" && !Array.isArray(data) && "token" in data
        ? (({ token: _hidden, ...rest }) => rest)(data)
        : data;

    return {
      ok: true,
      data: safeData,
    };
  } catch (error) {
    return {
      ok: false,
      error: error.code || "GATEWAY_ERROR",
      message: error.message,
      details: error.extra || {},
    };
  }
});

// Ô chọn ngày giờ hiện theo ngôn ngữ của app: tiếng Việt là 24 giờ, ngày/tháng/năm. Phải đặt trước whenReady.
app.commandLine.appendSwitch("lang", "vi");

app.whenReady().then(() => {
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
  if (process.platform !== "darwin") {
    app.quit();
  }
});

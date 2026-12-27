const { app, BrowserWindow, ipcMain } = require("electron");
const path = require("node:path");

const WEB_URL = process.env.EXAM_WEB_URL || "http://localhost:3000";
const GATEWAY_HOST = process.env.EXAM_GATEWAY_HOST || "127.0.0.1";
const GATEWAY_PORT = Number(process.env.EXAM_GATEWAY_PORT || "5500");

let mainWindow = null;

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

// IPC bridge ready for C Gateway TCP socket ([4B length][1B type][4B corrId][JSON])
ipcMain.handle("exam:getGatewayConfig", () => ({
  host: GATEWAY_HOST,
  port: GATEWAY_PORT,
}));

ipcMain.handle("exam:sendRequest", async (_event, message) => {
  // Replace this stub with real net.Socket framing when connecting to gateway/server.c
  return {
    ok: false,
    error: "GATEWAY_NOT_CONNECTED",
    echo: message,
  };
});

app.whenReady().then(() => {
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
    }
  });
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});

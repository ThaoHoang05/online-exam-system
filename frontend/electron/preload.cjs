const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("examAPI", {
  runtime: "electron",
  getGatewayConfig: () => ipcRenderer.invoke("exam:getGatewayConfig"),
  sendRequest: (type, payload) => ipcRenderer.invoke("exam:sendRequest", { type, payload }),
  onPush: (callback) => {
    const listener = (_event, message) => callback(message);
    ipcRenderer.on("exam:push", listener);
    return () => ipcRenderer.removeListener("exam:push", listener);
  },
});

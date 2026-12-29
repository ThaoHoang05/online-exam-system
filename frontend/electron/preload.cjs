
"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("examAPI", {
  runtime: "electron",

  getGatewayConfig: () =>
    ipcRenderer.invoke("exam:getGatewayConfig"),

  getConnectionState: () =>
    ipcRenderer.invoke("exam:getConnectionState"),

  getServerTime: () =>
    ipcRenderer.invoke("exam:getServerTime"),

  connect: () =>
    ipcRenderer.invoke("exam:connect"),

  sendRequest: (type, payload) =>
    ipcRenderer.invoke("exam:sendRequest", {
      type,
      payload,
    }),

  onConnectionState: (callback) => {
    const listener = (_event, status) => callback(status);

    ipcRenderer.on("exam:connectionState", listener);

    return () => {
      ipcRenderer.removeListener("exam:connectionState", listener);
    };
  },

  onPush: (callback) => {
    const listener = (_event, message) => callback(message);

    ipcRenderer.on("exam:push", listener);

    return () => {
      ipcRenderer.removeListener("exam:push", listener);
    };
  },

  onAuthenticated: (callback) => {
    const listener = (_event, authInfo) => callback(authInfo);

    ipcRenderer.on("exam:authenticated", listener);

    return () => {
      ipcRenderer.removeListener("exam:authenticated", listener);
    };
  },

  onAuthExpired: (callback) => {
    const listener = (_event, event) => callback(event);

    ipcRenderer.on("exam:authExpired", listener);

    return () => {
      ipcRenderer.removeListener("exam:authExpired", listener);
    };
  },
});

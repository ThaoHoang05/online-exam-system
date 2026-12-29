
"use strict";

const net = require("node:net");
const path = require("node:path");
const { EventEmitter } = require("node:events");

const {
  MSG,
  CLIENT_MAX_PAYLOAD,
  encodeFrame,
  FrameDecoder,
} = require(path.join(__dirname, "../../backend/frame.js"));

const DEFAULT_TIMEOUT = 6000;
const IMPORT_TIMEOUT = 60000;
const PING_INTERVAL = 10000;
const RECONNECT_INITIAL = 500;
const RECONNECT_MAX = 5000;

class GatewayError extends Error {
  constructor(code, extra = {}) {
    super(code);
    this.name = "GatewayError";
    this.code = code;
    this.extra = extra;
  }
}

class GatewayClient extends EventEmitter {
  constructor({ host = "127.0.0.1", port = 5500 } = {}) {
    super();

    this.host = host;
    this.port = port;

    this.socket = null;
    this.decoder = null;
    this.connected = false;
    this.desired = false;

    this.nextCorrId = 1;
    this.pending = new Map();

    // Session chỉ được lưu trong Electron Main Process.
    this.token = null;
    this.authInfo = null;

    this.resumePromise = null;
    this.resumeRetryTimer = null;
    this.resumeRetryDelay = RECONNECT_INITIAL;

    this.pingTimer = null;
    this.pingInFlight = false;

    this.bestClockSample = null;
    this.serverOffset = null;

    this.closedPromise = null;
    this.resolveClosed = null;
    this.loopPromise = null;

    this.reconnectTimer = null;
    this.resolveReconnectWait = null;

    this.state = "disconnected";
  }

  setState(state, details = {}) {
    this.state = state;

    this.emit("state", {
      state,
      connected: this.connected,
      authenticated: Boolean(this.authInfo),
      ...details,
    });
  }

  getStatus() {
    return {
      state: this.state,
      connected: this.connected,
      authenticated: Boolean(this.authInfo),
      authInfo: this.authInfo,
      serverOffset: this.serverOffset,
    };
  }

  start() {
    if (this.loopPromise) return;

    this.desired = true;

    this.loopPromise = this.runConnectionLoop().finally(() => {
      this.loopPromise = null;

      // Nếu có yêu cầu start mới trong lúc vòng lặp cũ kết thúc.
      if (this.desired && !this.loopPromise) {
        this.start();
      }
    });
  }

  async runConnectionLoop() {
    let delay = RECONNECT_INITIAL;

    while (this.desired) {
      try {
        await this.connectOnce();

        delay = RECONNECT_INITIAL;

        if (this.closedPromise) {
          await this.closedPromise;
        }
      } catch (error) {
        this.emit("connectionError", {
          message: error.message,
        });
      }

      if (!this.desired) break;

      this.setState("reconnecting", { retryIn: delay });

      await new Promise((resolve) => {
        this.resolveReconnectWait = resolve;

        this.reconnectTimer = setTimeout(() => {
          this.reconnectTimer = null;
          this.resolveReconnectWait = null;
          resolve();
        }, delay);
      });

      delay = Math.min(delay * 2, RECONNECT_MAX);
    }
  }

  async connectOnce() {
    this.setState("connecting");

    const socket = net.createConnection({
      host: this.host,
      port: this.port,
    });

    this.socket = socket;
    this.decoder = new FrameDecoder(CLIENT_MAX_PAYLOAD);

    this.closedPromise = new Promise((resolve) => {
      this.resolveClosed = resolve;
    });

    socket.on("data", (chunk) => {
      try {
        const frames = this.decoder.push(chunk);

        for (const frame of frames) {
          this.handleFrame(frame);
        }
      } catch (error) {
        this.emit("protocolError", error.message);
        socket.destroy();
      }
    });

    socket.on("error", (error) => {
      this.emit("connectionError", {
        message: error.message,
      });
    });

    socket.on("close", () => {
      if (this.socket === socket) {
        this.connected = false;
        this.stopPing();
      }

      for (const [corrId, item] of this.pending) {
        clearTimeout(item.timer);
        item.reject(new GatewayError("CONNECTION_CLOSED"));
        this.pending.delete(corrId);
      }

      if (this.resolveClosed) {
        this.resolveClosed();
        this.resolveClosed = null;
      }

      if (this.desired && this.socket === socket) {
        this.setState("disconnected");
      }
    });

    try {
      await new Promise((resolve, reject) => {
        const onConnect = () => {
          socket.removeListener("error", onError);
          resolve();
        };

        const onError = (error) => {
          socket.removeListener("connect", onConnect);
          reject(error);
        };

        socket.once("connect", onConnect);
        socket.once("error", onError);
      });

      if (!this.desired) {
        socket.destroy();
        return;
      }

      // Bắt tay với Gateway trước khi gửi request khác.
      const hello = await this.requestRaw(
        MSG.HELLO,
        { version: 1 },
        MSG.HELLO_OK,
        DEFAULT_TIMEOUT
      );

      if (!this.desired || socket.destroyed) {
        socket.destroy();
        return;
      }

      this.updateClockFromHandshake(hello);

      this.connected = true;
      this.setState("connected", { hello });

      this.startPing();

      // Nếu đã có token, khôi phục session sau HELLO.
      if (this.token) {
        try {
          await this.resumeSession();
        } catch (error) {
          if (this.isTemporaryError(error)) {
            this.scheduleResumeRetry();
          }
        }
      }
    } catch (error) {
      if (!socket.destroyed) {
        socket.destroy();
      }

      // Chờ socket cũ đóng hẳn trước khi reconnect.
      if (this.closedPromise) {
        await this.closedPromise;
      }

      throw error;
    }
  }

  handleFrame(frame) {
    let payload = {};

    if (frame.payload.length > 0) {
      try {
        payload = JSON.parse(frame.payload.toString("utf8"));
      } catch {
        this.socket?.destroy();
        return;
      }
    }

    // NOTICE không cần chờ correlation ID.
    if (frame.type === MSG.NOTICE) {
      if (payload.kind === "SESSION_REVOKED") {
        this.clearAuthentication(payload.reason || "SESSION_REVOKED");
      }

      this.emit("push", {
        type: frame.type,
        payload,
      });

      return;
    }

    const item = this.pending.get(frame.corrId);

    if (!item) return;

    if (frame.type === MSG.ERROR) {
      this.finishPending(
        frame.corrId,
        new GatewayError(payload.code || "UNKNOWN_ERROR", payload)
      );
      return;
    }

    if (frame.type !== item.expectedType) {
      this.finishPending(
        frame.corrId,
        new GatewayError("UNEXPECTED_RESPONSE_TYPE", {
          expected: item.expectedType,
          received: frame.type,
        })
      );
      return;
    }

    this.finishPending(frame.corrId, null, payload);
  }

  finishPending(corrId, error, payload) {
    const item = this.pending.get(corrId);

    if (!item) return;

    clearTimeout(item.timer);
    this.pending.delete(corrId);

    if (error) {
      item.reject(error);
    } else {
      item.resolve(payload);
    }
  }

  allocateCorrId() {
    for (let i = 0; i < 0xffffffff; i++) {
      const id = this.nextCorrId >>> 0;

      this.nextCorrId = (id + 1) >>> 0;

      if (this.nextCorrId === 0) {
        this.nextCorrId = 1;
      }

      if (id !== 0 && !this.pending.has(id)) {
        return id;
      }
    }

    throw new GatewayError("CORRID_LIMIT_REACHED");
  }

  requestRaw(type, payload, expectedType, timeout = DEFAULT_TIMEOUT) {
    if (!this.socket || this.socket.destroyed || !this.socket.writable) {
      return Promise.reject(new GatewayError("NOT_CONNECTED"));
    }

    const corrId = this.allocateCorrId();

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.finishPending(
          corrId,
          new GatewayError("CLIENT_TIMEOUT")
        );
      }, timeout);

      this.pending.set(corrId, {
        resolve,
        reject,
        expectedType,
        timer,
      });

      try {
        const frame = encodeFrame(
          type,
          corrId,
          JSON.stringify(payload ?? {})
        );

        this.socket.write(frame, (error) => {
          if (error) {
            this.finishPending(corrId, error);
          }
        });
      } catch (error) {
        this.finishPending(corrId, error);
      }
    });
  }

  async waitUntilConnected(timeout = 15000) {
    if (this.connected) return;

    this.start();

    if (this.connected) return;

    await new Promise((resolve, reject) => {
      let settled = false;

      const cleanup = () => {
        clearTimeout(timer);
        this.removeListener("state", onState);
      };

      const finish = (error = null) => {
        if (settled) return;

        settled = true;
        cleanup();

        if (error) {
          reject(error);
        } else {
          resolve();
        }
      };

      const onState = ({ state }) => {
        if (state === "connected") {
          finish();
        }
      };

      const timer = setTimeout(() => {
        finish(new GatewayError("CONNECT_TIMEOUT"));
      }, timeout);

      this.on("state", onState);

      // Kiểm tra lại để tránh bỏ lỡ sự kiện connected.
      if (this.connected) {
        finish();
      }
    });
  }

  async sendRequest(type, payload = {}) {
    await this.waitUntilConnected();

    const timeout =
      type === MSG.ACCOUNT_IMPORT_STUDENTS
        ? IMPORT_TIMEOUT
        : DEFAULT_TIMEOUT;

    try {
      const result = await this.requestRaw(
        type,
        payload,
        type + 1,
        timeout
      );

      this.handleSuccessfulRequest(type, result);

      return result;
    } catch (error) {
      if (
        error.code === "SESSION_EXPIRED" ||
        error.code === "SESSION_REVOKED"
      ) {
        this.clearAuthentication(error.code);
        throw error;
      }

      if (
        error.code === "UNAUTHENTICATED" &&
        this.token &&
        type !== MSG.AUTH_RESUME &&
        type !== MSG.AUTH_LOGIN
      ) {
        try {
          // Backend có thể đã restart và mất trạng thái xác thực.
          await this.resumeSession();

          // Gửi lại request ban đầu sau khi resume thành công.
          const result = await this.requestRaw(
            type,
            payload,
            type + 1,
            timeout
          );

          this.handleSuccessfulRequest(type, result);

          return result;
        } catch (retryError) {
          if (
            retryError.code === "SESSION_EXPIRED" ||
            retryError.code === "SESSION_REVOKED"
          ) {
            this.clearAuthentication(retryError.code);
          } else if (this.isTemporaryError(retryError)) {
            this.scheduleResumeRetry();
          }

          throw retryError;
        }
      }

      throw error;
    }
  }

  handleSuccessfulRequest(type, result) {
    if (type === MSG.AUTH_LOGIN) {
      if (typeof result.token !== "string") {
        throw new GatewayError("INVALID_LOGIN_RESPONSE");
      }

      // Token chỉ được giữ trong Main Process.
      this.token = result.token;

      this.authInfo = {
        user: result.user,
        mustChangePassword: result.mustChangePassword,
        expiresAt: result.expiresAt,
      };

      this.resumeRetryDelay = RECONNECT_INITIAL;

      this.emit("authenticated", this.authInfo);
    }

    if (
      type === MSG.AUTH_LOGOUT ||
      type === MSG.AUTH_CHANGE_PW
    ) {
      this.clearAuthentication("LOCAL_LOGOUT");
    }
  }

  resumeSession() {
    if (!this.token) {
      return Promise.reject(new GatewayError("NO_SESSION_TOKEN"));
    }

    if (this.resumePromise) {
      return this.resumePromise;
    }

    this.resumePromise = this.requestRaw(
      MSG.AUTH_RESUME,
      { token: this.token },
      MSG.AUTH_RESUME_OK,
      DEFAULT_TIMEOUT
    )
      .then((result) => {
        this.authInfo = {
          user: result.user,
          mustChangePassword: result.mustChangePassword,
          expiresAt: result.expiresAt,
        };

        this.resumeRetryDelay = RECONNECT_INITIAL;

        this.emit("authenticated", this.authInfo);

        return result;
      })
      .catch((error) => {
        if (
          error.code === "SESSION_EXPIRED" ||
          error.code === "SESSION_REVOKED"
        ) {
          this.clearAuthentication(error.code);
        }

        throw error;
      })
      .finally(() => {
        this.resumePromise = null;
      });

    return this.resumePromise;
  }

  isTemporaryError(error) {
    return (
      error.code === "SERVICE_UNAVAILABLE" ||
      error.code === "CLIENT_TIMEOUT" ||
      error.code === "CONNECTION_CLOSED" ||
      error.code === "NOT_CONNECTED"
    );
  }

  scheduleResumeRetry() {
    if (!this.token || this.resumeRetryTimer) return;
    if (!this.connected) return;

    const delay = this.resumeRetryDelay;

    this.resumeRetryDelay = Math.min(
      delay * 2,
      RECONNECT_MAX
    );

    this.resumeRetryTimer = setTimeout(async () => {
      this.resumeRetryTimer = null;

      if (!this.connected || !this.token) return;

      try {
        await this.resumeSession();
      } catch (error) {
        if (this.isTemporaryError(error)) {
          this.scheduleResumeRetry();
        }
      }
    }, delay);
  }

  clearAuthentication(reason) {
    const hadSession = Boolean(this.token || this.authInfo);

    this.token = null;
    this.authInfo = null;

    this.resumeRetryDelay = RECONNECT_INITIAL;

    if (this.resumeRetryTimer) {
      clearTimeout(this.resumeRetryTimer);
      this.resumeRetryTimer = null;
    }

    if (hadSession) {
      this.emit("authExpired", { reason });
    }
  }

  updateClockFromHandshake(payload) {
    if (Number.isFinite(payload.serverNow)) {
      this.serverOffset = payload.serverNow - Date.now();
    }
  }

  updateClockFromPing(serverNow, sentAt, receivedAt) {
    if (!Number.isFinite(serverNow)) return;

    const rtt = receivedAt - sentAt;
    const midpoint = (sentAt + receivedAt) / 2;

    const sample = {
      offset: serverNow - midpoint,
      rtt,
    };

    if (
      !this.bestClockSample ||
      sample.rtt < this.bestClockSample.rtt
    ) {
      this.bestClockSample = sample;
      this.serverOffset = sample.offset;

      this.emit("clockSync", {
        serverOffset: this.serverOffset,
        rtt: sample.rtt,
      });
    }
  }

  getServerNow() {
    return Date.now() + (this.serverOffset || 0);
  }

  startPing() {
    this.stopPing();

    this.pingTimer = setInterval(() => {
      this.sendPing().catch((error) => {
        this.emit("pingError", {
          code: error.code || "PING_FAILED",
        });
      });
    }, PING_INTERVAL);
  }

  stopPing() {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  async sendPing() {
    if (!this.connected || this.pingInFlight) return;

    this.pingInFlight = true;

    try {
      const sentAt = Date.now();

      const result = await this.requestRaw(
        MSG.PING,
        {},
        MSG.PONG,
        DEFAULT_TIMEOUT
      );

      const receivedAt = Date.now();

      this.updateClockFromPing(
        result.serverNow,
        sentAt,
        receivedAt
      );
    } finally {
      this.pingInFlight = false;
    }
  }

  stop() {
    this.desired = false;

    this.stopPing();

    if (this.resumeRetryTimer) {
      clearTimeout(this.resumeRetryTimer);
      this.resumeRetryTimer = null;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.resolveReconnectWait) {
      const resolve = this.resolveReconnectWait;

      this.resolveReconnectWait = null;
      resolve();
    }

    if (this.socket && !this.socket.destroyed) {
      this.socket.destroy();
    }

    this.connected = false;
    this.setState("disconnected");
  }
}

module.exports = {
  GatewayClient,
  GatewayError,
};

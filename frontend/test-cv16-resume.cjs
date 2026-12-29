"use strict";

const { GatewayClient } = require("./electron/gatewayClient.cjs");
const { MSG } = require("../backend/frame.js");

const login = process.env.TEST_LOGIN;
const password = process.env.TEST_PASSWORD;

if (!login || !password) {
  console.error("Thiếu TEST_LOGIN hoặc TEST_PASSWORD.");
  process.exit(1);
}

const client = new GatewayClient();

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  try {
    console.log("1. Kết nối Gateway...");
    await client.waitUntilConnected();
    console.log("   CONNECTED");

    console.log("2. Đăng nhập...");
    await client.sendRequest(MSG.AUTH_LOGIN, { login, password });

    if (!client.token) {
      throw new Error("Token không được lưu trong Main");
    }

    console.log("   LOGIN SUCCESS");
    console.log("   Token stored:", Boolean(client.token));

    console.log("3. Ngắt kết nối TCP...");
    const oldToken = client.token;

    // Ngắt socket nhưng giữ nguyên GatewayClient và token trong bộ nhớ.
    client.socket?.destroy();

    await sleep(500);

    console.log("4. Chờ kết nối lại...");
    await client.waitUntilConnected();

    console.log("   RECONNECTED");

    console.log("5. Kiểm tra AUTH_RESUME...");
    await client.resumeSession();

    console.log("   RESUME COMPLETED");
    console.log("   Token preserved:", client.token === oldToken);
    console.log("   Authenticated:", Boolean(client.authInfo));
    console.log("   Auth info:", client.authInfo);

    if (!client.authInfo || client.token !== oldToken) {
      throw new Error("AUTH_RESUME không khôi phục đúng phiên");
    }

    console.log("6. TEST PASSED");
  } catch (error) {
    console.error("TEST FAILED:", {
      code: error.code,
      message: error.message,
      details: error.extra,
    });
    process.exitCode = 1;
  } finally {
    client.stop();
  }
}

main();

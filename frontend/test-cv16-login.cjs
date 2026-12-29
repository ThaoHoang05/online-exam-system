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

client.on("connectionError", (error) => {
  console.error("[CONNECTION ERROR]", error.message);
});

client.on("authExpired", (event) => {
  console.log("[AUTH EXPIRED]", event);
});

async function main() {
  try {
    console.log("1. Đang kết nối Gateway...");
    await client.waitUntilConnected();
    console.log("   CONNECTED");

    console.log("2. Đang đăng nhập...");
    const result = await client.sendRequest(MSG.AUTH_LOGIN, {
      login,
      password,
    });

    console.log("   LOGIN SUCCESS");
    console.log("   Token stored in Main:", Boolean(client.token));
    console.log("   Auth info:", client.authInfo);

    console.log("3. Kiểm tra ECHO sau đăng nhập...");
    const echo = await client.sendRequest(MSG.ECHO, {
      message: "CV16_TRANSPORT_TEST",
    });

    console.log("   ECHO RESULT:", echo);
    console.log("4. TEST PASSED");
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

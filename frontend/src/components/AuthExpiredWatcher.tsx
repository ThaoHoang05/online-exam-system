"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { clearAuthSession } from "@/lib/examClient";

/** Phiên có thể bị thu hồi lúc mất mạng, khi đó server không đẩy được NOTICE; Electron chỉ biết khi nối lại. */
export function AuthExpiredWatcher() {
  const router = useRouter();
  useEffect(
    () =>
      window.examAPI?.onAuthExpired(({ reason }) => {
        if (reason === "LOCAL_LOGOUT") return;   // tự đăng xuất hoặc đổi mật khẩu: màn hình đó tự chuyển trang
        clearAuthSession();
        router.replace(`/login?reason=${reason === "SESSION_EXPIRED" ? "expired" : "revoked"}`);
      }),
    [router]
  );
  return null;
}

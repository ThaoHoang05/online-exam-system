"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/ChiikawaMascots";
import {
  formatExamError,
  MSG,
  ROLE_HOME,
  sendExamRequest,
  setAuthSession,
  type AuthUser,
} from "@/lib/examClient";
import styles from "./profile.module.css";

type LoginResponse = {
  token: string;
  mustChangePassword: boolean;
  user: AuthUser;
};

export function ChiiAuth({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const reason = searchParams.get("reason");
    if (reason === "revoked") {
      setNotice("Phiên đăng nhập đã bị thu hồi (có thể do đăng nhập ở máy khác hoặc quản trị viên thao tác).");
    } else if (reason === "pw_changed") {
      setNotice("Đã đổi mật khẩu thành công. Vui lòng đăng nhập lại.");
    } else if (reason === "expired") {
      setNotice("Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.");
    }
  }, [searchParams]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    if (mode === "register") {
      setError("Chức năng tự đăng ký thí sinh chưa được mở trên máy chủ. Vui lòng sử dụng tài khoản được cấp từ seed hoặc Quản trị viên.");
      return;
    }

    if (!username.trim() || !password) {
      setError("Vui lòng nhập tên đăng nhập (hoặc email) và mật khẩu.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendExamRequest<LoginResponse>(MSG.AUTH_LOGIN, {
        login: username.trim(),
        password,
      });

      if (!res.ok || !res.data) {
        const extra = res.data as Record<string, unknown> | undefined;
        if (res.error === "TEMP_LOCKED" && typeof extra?.lockedUntil === "string") {
          const mins = Math.max(1, Math.ceil((Date.parse(extra.lockedUntil) - Date.now()) / 60000));
          setError(`Nhập sai mật khẩu quá số lần cho phép. Vui lòng thử lại sau khoảng ${mins} phút.`);
        } else {
          setError(formatExamError(res.error, extra));
        }
        return;
      }

      setAuthSession({
        token: res.data.token,
        mustChangePassword: res.data.mustChangePassword,
        user: res.data.user,
      });

      if (res.data.mustChangePassword) {
        router.push("/profile/security?force=1");
      } else {
        router.push(ROLE_HOME[res.data.user.role]);
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={styles.authPage}>
      <div className={`${styles.authCard} animate-pop`}>
        <div className={styles.authBrand}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <SparkleIcon size={16} color="#FFD966" />
            <ChiiBear size={58} mood={mode === "login" ? "happy" : "cheer"} />
            <SparkleIcon size={16} color="#79C7E6" />
          </div>
          <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 900, lineHeight: 1.15 }}>
            Chii<span style={{ color: "var(--pink-dark)" }}>Exam</span>
          </h1>
          <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 700, color: "var(--ink-muted)" }}>
            {mode === "login" ? "Đăng nhập để vào hệ thống thi" : "Đăng ký tài khoản thí sinh"}
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
          {mode === "register" ? (
            <div className={styles.error}>
              Chức năng tự đăng ký hiện chưa được bật trên backend. Vui lòng đăng nhập bằng tài khoản từ seed (`sv01`–`sv05`, `gv01`..., `admin`) hoặc liên hệ Quản trị viên.
            </div>
          ) : (
            <>
              <label className={styles.field}>
                <span className={styles.label}>Tên đăng nhập hoặc Email</span>
                <input
                  className={styles.input}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên đăng nhập hoặc email..."
                  autoComplete="username"
                  disabled={submitting}
                />
              </label>

              <label className={styles.field}>
                <span className={styles.label}>Mật khẩu</span>
                <input
                  className={styles.input}
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  autoComplete="current-password"
                  disabled={submitting}
                />
              </label>

              {notice && <div className={styles.notice}>{notice}</div>}
              {error && <div className={styles.error}>{error}</div>}

              <button
                type="submit"
                className="cute-btn cute-btn-primary"
                style={{ width: "100%", marginTop: 4 }}
                disabled={submitting}
              >
                {submitting ? "Đang đăng nhập..." : "Đăng nhập →"}
              </button>
            </>
          )}
        </form>

        <p style={{ margin: 0, textAlign: "center", fontSize: "0.92rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <Link href="/register" style={{ color: "var(--pink-dark)", fontWeight: 800 }}>
                Thông tin đăng ký
              </Link>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <Link href="/login" style={{ color: "var(--pink-dark)", fontWeight: 800 }}>
                Quay lại đăng nhập
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import {
  clearAuthSession,
  formatExamError,
  getAuthSession,
  MSG,
  sendExamRequest,
  type AuthUser,
} from "@/lib/examClient";
import styles from "./profile.module.css";

const ROLE_LABELS = {
  ADMIN: "Quản trị viên",
  TEACHER: "Giảng viên",
  STUDENT: "Thí sinh",
} as const;

export function ChiiProfile({ security = false }: { security?: boolean }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const forced = searchParams.get("force") === "1";

  const [user, setUser] = useState<AuthUser | null>(null);
  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [pwError, setPwError] = useState<string | null>(null);

  useEffect(() => {
    const ses = getAuthSession();
    if (!ses) {
      router.replace("/login");
      return;
    }
    setUser(ses.user);
  }, [router]);

  const role = user?.role ?? "STUDENT";
  const isTeacher = role === "TEACHER";
  const isAdmin = role === "ADMIN";
  const hideMssv = isTeacher || isAdmin;

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwError(null);

    if (!oldPassword || !newPassword) {
      setPwError("Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.");
      return;
    }
    if (newPassword.length < 8 || !/\p{L}/u.test(newPassword) || !/\d/.test(newPassword)) {
      setPwError("Mật khẩu mới cần có ít nhất 8 ký tự, gồm cả chữ và số (FR-02/FR-07).");
      return;
    }
    if (newPassword === oldPassword) {
      setPwError("Mật khẩu mới phải khác mật khẩu hiện tại.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setSubmitting(true);
    try {
      const res = await sendExamRequest(MSG.AUTH_CHANGE_PW, {
        currentPassword: oldPassword,
        newPassword,
      });
      if (!res.ok) {
        setPwError(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      clearAuthSession();
      router.replace("/login?reason=pw_changed");
    } finally {
      setSubmitting(false);
    }
  }

  const roleSubtitle = user
    ? hideMssv
      ? `${ROLE_LABELS[user.role]} · ${user.loginName}`
      : `${ROLE_LABELS[user.role]} · MSSV: ${user.studentNo ?? user.loginName}`
    : "Đang tải...";

  return (
    <div className={styles.wrap}>
      <div className={styles.subTabs}>
        <Link href="/profile" className={`${styles.subTab} ${!security ? styles.subTabActive : ""}`}>
          Hồ sơ
        </Link>
        <Link href="/profile/security" className={`${styles.subTab} ${security ? styles.subTabActive : ""}`}>
          Đổi mật khẩu
        </Link>
      </div>

      <section className={`${styles.card} animate-pop`}>
        <div className={styles.header}>
          <div
            className={styles.avatarBig}
            style={
              isAdmin
                ? { background: "var(--yellow-soft)", borderColor: "#f3d473" }
                : isTeacher
                  ? { background: "var(--blue-soft)", borderColor: "#9fd4e8" }
                  : undefined
            }
          >
            {isAdmin ? (
              <UsaBunny size={62} />
            ) : isTeacher ? (
              <HachiCat size={62} />
            ) : (
              <ChiiBear size={62} mood={security ? "study" : "cheer"} />
            )}
          </div>
          <div>
            <h1 style={{ margin: 0, fontSize: "1.45rem", fontWeight: 900 }}>
              {security ? "Đổi mật khẩu" : user?.displayName ?? "Hồ sơ cá nhân"}
            </h1>
            <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.95rem" }}>
              {roleSubtitle}
            </p>
          </div>
        </div>

        {!security ? (
          <div className={styles.formGrid}>
            <label className={styles.field}>
              <span className={styles.label}>Họ và tên</span>
              <input className={styles.input} value={user?.displayName ?? ""} readOnly />
            </label>

            {!hideMssv ? (
              <label className={styles.field}>
                <span className={styles.label}>Mã số sinh viên</span>
                <input className={styles.input} value={user?.studentNo ?? ""} readOnly />
              </label>
            ) : (
              <label className={styles.field}>
                <span className={styles.label}>Tên đăng nhập</span>
                <input className={styles.input} value={user?.loginName ?? ""} readOnly />
              </label>
            )}

            <label className={styles.field} style={hideMssv ? { gridColumn: "1 / -1" } : undefined}>
              <span className={styles.label}>Email</span>
              <input className={styles.input} value={user?.email ?? "—"} readOnly />
            </label>

            {!hideMssv && (
              <label className={styles.field}>
                <span className={styles.label}>Tên đăng nhập</span>
                <input className={styles.input} value={user?.loginName ?? ""} readOnly />
              </label>
            )}
          </div>
        ) : (
          <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {forced && (
              <div className={styles.notice}>
                Đây là lần đăng nhập đầu tiên với mật khẩu tạm. Bạn cần đổi mật khẩu mới để tiếp tục sử dụng hệ thống.
              </div>
            )}
            <div className={styles.formGrid}>
              <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
                <span className={styles.label}>Mật khẩu hiện tại</span>
                <input
                  className={styles.input}
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Nhập mật khẩu hiện tại..."
                  disabled={submitting}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Mật khẩu mới</span>
                <input
                  className={styles.input}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Ít nhất 8 ký tự, có chữ và số..."
                  disabled={submitting}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Xác nhận mật khẩu mới</span>
                <input
                  className={styles.input}
                  type="password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Nhập lại mật khẩu mới..."
                  disabled={submitting}
                />
              </label>
            </div>

            {pwError && <div className={styles.error}>{pwError}</div>}

            <div>
              <button type="submit" className="cute-btn cute-btn-primary" disabled={submitting}>
                {submitting ? "Đang cập nhật..." : "Đổi mật khẩu"}
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

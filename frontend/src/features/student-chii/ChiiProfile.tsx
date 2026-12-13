"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { CURRENT_ADMIN } from "@/features/admin-chii/adminData";
import { CURRENT_TEACHER } from "@/features/teacher-chii/teacherData";
import { type UserRole } from "@/lib/examClient";
import { CURRENT_STUDENT } from "./data";
import styles from "./chii-profile.module.css";

export function ChiiProfile({ security = false }: { security?: boolean }) {
  const [role, setRole] = useState<UserRole>("STUDENT");
  const [fullName, setFullName] = useState(CURRENT_STUDENT.fullName);
  const [email, setEmail] = useState(CURRENT_STUDENT.email);
  const [savedMsg, setSavedMsg] = useState<string | null>(null);

  const [oldPassword, setOldPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [pwError, setPwError] = useState<string | null>(null);
  const [pwSuccess, setPwSuccess] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = sessionStorage.getItem("chii-demo-role");
      if (saved === "ADMIN") {
        setRole("ADMIN");
        setFullName(CURRENT_ADMIN.fullName);
        setEmail(CURRENT_ADMIN.email);
      } else if (saved === "TEACHER") {
        setRole("TEACHER");
        setFullName(CURRENT_TEACHER.fullName);
        setEmail(CURRENT_TEACHER.email);
      }
    } catch {
      // ignore
    }
  }, []);

  const isTeacher = role === "TEACHER";
  const isAdmin = role === "ADMIN";
  const hideMssv = isTeacher || isAdmin;

  function handleSaveProfile(e: FormEvent) {
    e.preventDefault();
    setSavedMsg("Đã cập nhật hồ sơ thành công!");
    window.setTimeout(() => setSavedMsg(null), 3000);
  }

  function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setPwError(null);
    setPwSuccess(null);

    if (!oldPassword || !newPassword) {
      setPwError("Vui lòng nhập đầy đủ mật khẩu hiện tại và mật khẩu mới.");
      return;
    }
    if (newPassword.length < 6) {
      setPwError("Mật khẩu mới nên có ít nhất 6 ký tự.");
      return;
    }
    if (newPassword !== confirmPassword) {
      setPwError("Mật khẩu xác nhận không khớp.");
      return;
    }

    setOldPassword("");
    setNewPassword("");
    setConfirmPassword("");
    setPwSuccess("Đã đổi mật khẩu! Khi nối backend thật, các phiên đăng nhập khác sẽ tự động bị thu hồi.");
  }

  const username = isAdmin
    ? CURRENT_ADMIN.username
    : isTeacher
      ? CURRENT_TEACHER.username
      : CURRENT_STUDENT.username;

  const roleSubtitle = isAdmin
    ? `${CURRENT_ADMIN.role} · ${CURRENT_ADMIN.username}`
    : isTeacher
      ? `${CURRENT_TEACHER.role} · ${CURRENT_TEACHER.username}`
      : `${CURRENT_STUDENT.role} · MSSV: ${CURRENT_STUDENT.studentCode}`;

  return (
    <div className={styles.wrap}>
      <div className={styles.subTabs}>
        <Link href="/profile" className={`${styles.subTab} ${!security ? styles.subTabActive : ""}`}>
          Hồ sơ
        </Link>
        <Link href="/profile/security" className={`${styles.subTab} ${security ? styles.subTabActive : ""}`}>
          Tài khoản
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
              {security ? "Bảo mật & Tài khoản" : fullName}
            </h1>
            <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.95rem" }}>
              {roleSubtitle}
            </p>
          </div>
        </div>

        {!security ? (
          <form onSubmit={handleSaveProfile} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Họ và tên</span>
                <input className={styles.input} value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </label>

              {!hideMssv ? (
                <label className={styles.field}>
                  <span className={styles.label}>Mã số sinh viên</span>
                  <input className={styles.input} value={CURRENT_STUDENT.studentCode} readOnly />
                </label>
              ) : (
                <label className={styles.field}>
                  <span className={styles.label}>Tên đăng nhập</span>
                  <input className={styles.input} value={username} readOnly />
                </label>
              )}

              <label className={styles.field} style={hideMssv ? { gridColumn: "1 / -1" } : undefined}>
                <span className={styles.label}>Email</span>
                <input className={styles.input} type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </label>

              {!hideMssv && (
                <label className={styles.field}>
                  <span className={styles.label}>Tên đăng nhập</span>
                  <input className={styles.input} value={username} readOnly />
                </label>
              )}
            </div>

            {savedMsg && <div className={styles.notice}>{savedMsg}</div>}

            <div>
              <button type="submit" className="cute-btn cute-btn-primary">
                Lưu thông tin
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleChangePassword} style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div className={styles.formGrid}>
              <label className={styles.field} style={{ gridColumn: "1 / -1" }}>
                <span className={styles.label}>Mật khẩu hiện tại</span>
                <input
                  className={styles.input}
                  type="password"
                  value={oldPassword}
                  onChange={(e) => setOldPassword(e.target.value)}
                  placeholder="Nhập mật khẩu hiện tại..."
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Mật khẩu mới</span>
                <input
                  className={styles.input}
                  type="password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  placeholder="Ít nhất 6 ký tự..."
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
                />
              </label>
            </div>

            {pwError && <div className={styles.error}>{pwError}</div>}
            {pwSuccess && <div className={styles.notice}>{pwSuccess}</div>}

            <div>
              <button type="submit" className="cute-btn cute-btn-primary">
                Đổi mật khẩu
              </button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}

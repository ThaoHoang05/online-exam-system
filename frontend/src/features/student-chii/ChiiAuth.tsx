"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/ChiikawaMascots";
import { ROLE_HOME, type UserRole } from "@/lib/examClient";
import styles from "./chii-profile.module.css";

const DEMO_ROLES: { role: UserRole; label: string; username: string; styleKey: "roleBtnStudent" | "roleBtnTeacher" | "roleBtnAdmin" }[] = [
  { role: "STUDENT", label: "Sinh viên", username: "minhanh2023", styleKey: "roleBtnStudent" },
  { role: "TEACHER", label: "Giảng viên", username: "gv_minhtuan", styleKey: "roleBtnTeacher" },
  { role: "ADMIN", label: "Admin", username: "admin", styleKey: "roleBtnAdmin" },
];

export function ChiiAuth({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [registerRole, setRegisterRole] = useState<"STUDENT" | "TEACHER">("STUDENT");
  const [fullName, setFullName] = useState("");
  const [studentCode, setStudentCode] = useState("");
  const [email, setEmail] = useState("");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function saveDemoRole(role: UserRole) {
    try {
      sessionStorage.setItem("chii-demo-role", role);
    } catch {
      // ignore storage errors
    }
  }

  function handleQuickRole(role: UserRole) {
    saveDemoRole(role);
    router.push(ROLE_HOME[role]);
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (mode === "register") {
      const missingMssv = registerRole === "STUDENT" && !studentCode.trim();
      if (!fullName.trim() || missingMssv || !email.trim() || !username.trim() || !password.trim()) {
        setError("Vui lòng điền đầy đủ thông tin cá nhân và tài khoản đăng nhập!");
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
        setError("Email chưa đúng định dạng.");
        return;
      }
      if (password.trim().length < 6) {
        setError("Mật khẩu cần có ít nhất 6 ký tự.");
        return;
      }
      saveDemoRole(registerRole);
      router.push(ROLE_HOME[registerRole]);
      return;
    }

    if (!username.trim() || !password.trim()) {
      setError("Vui lòng nhập tên đăng nhập và mật khẩu!");
      return;
    }
    saveDemoRole("STUDENT");
    router.push(ROLE_HOME.STUDENT);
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
          {mode === "login" ? (
            <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Đăng nhập để vào hệ thống thi
            </p>
          ) : (
            <div className={styles.registerRoleToggle} role="tablist" aria-label="Chọn vai trò đăng ký">
              <button
                type="button"
                role="tab"
                aria-selected={registerRole === "STUDENT"}
                onClick={() => {
                  setRegisterRole("STUDENT");
                  setError(null);
                }}
                className={`${styles.registerRoleTab} ${registerRole === "STUDENT" ? styles.registerRoleActiveStudent : ""}`}
              >
                Sinh viên
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={registerRole === "TEACHER"}
                onClick={() => {
                  setRegisterRole("TEACHER");
                  setError(null);
                }}
                className={`${styles.registerRoleTab} ${registerRole === "TEACHER" ? styles.registerRoleActiveTeacher : ""}`}
              >
                Giảng viên
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 11 }}>
          {mode === "register" && (
            <>
              <div className={styles.sectionDivider}>Thông tin cá nhân</div>

              <label className={styles.field}>
                <span className={styles.label}>Họ và tên</span>
                <input
                  className={styles.input}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Nguyễn Minh Anh"
                />
              </label>

              {registerRole === "STUDENT" ? (
                <div className={styles.formGrid}>
                  <label className={styles.field}>
                    <span className={styles.label}>MSSV</span>
                    <input
                      className={styles.input}
                      value={studentCode}
                      onChange={(e) => setStudentCode(e.target.value)}
                      placeholder="20235101"
                    />
                  </label>

                  <label className={styles.field}>
                    <span className={styles.label}>Email</span>
                    <input
                      className={styles.input}
                      type="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ten@sis.hust.edu.vn"
                    />
                  </label>
                </div>
              ) : (
                <label className={styles.field}>
                  <span className={styles.label}>Email</span>
                  <input
                    className={styles.input}
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="giangvien@hust.edu.vn"
                  />
                </label>
              )}

              <div className={styles.sectionDivider}>Tài khoản đăng nhập</div>
            </>
          )}

          {mode === "register" ? (
            <div className={styles.formGrid}>
              <label className={styles.field}>
                <span className={styles.label}>Tên đăng nhập</span>
                <input
                  className={styles.input}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="minhanh2023"
                  autoComplete="username"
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
                  autoComplete="new-password"
                />
              </label>
            </div>
          ) : (
            <>
              <label className={styles.field}>
                <span className={styles.label}>Tên đăng nhập</span>
                <input
                  className={styles.input}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Nhập tên đăng nhập..."
                  autoComplete="username"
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
                />
              </label>
            </>
          )}

          {error && <div className={styles.error}>{error}</div>}

          <button type="submit" className="cute-btn cute-btn-primary" style={{ width: "100%", marginTop: 4 }}>
            {mode === "login" ? "Đăng nhập →" : "Đăng ký →"}
          </button>
        </form>

        {mode === "login" && (
          <div className={styles.roleSwitchBox}>
            <p className={styles.roleSwitchTitle}>Đổi role nhanh (chế độ thử nghiệm)</p>
            <div className={styles.roleSwitchGrid}>
              {DEMO_ROLES.map((item) => (
                <button
                  key={item.role}
                  type="button"
                  onClick={() => handleQuickRole(item.role)}
                  className={`${styles.roleBtn} ${styles[item.styleKey]}`}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        )}

        <p style={{ margin: 0, textAlign: "center", fontSize: "0.92rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <Link href="/register" style={{ color: "var(--pink-dark)", fontWeight: 800 }}>
                Đăng ký
              </Link>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <Link href="/login" style={{ color: "var(--pink-dark)", fontWeight: 800 }}>
                Đăng nhập
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

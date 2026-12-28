"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/ChiikawaMascots";
import styles from "./chii-profile.module.css";

export function ChiiAuth({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [username, setUsername] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!username.trim() || !password.trim() || (mode === "register" && !fullName.trim())) {
      setError("Vui lòng điền đầy đủ thông tin nhé!");
      return;
    }
    router.push("/student/rooms");
  }

  return (
    <div className={styles.authPage}>
      <div className={`${styles.authCard} animate-pop`}>
        <div className={styles.authBrand}>
          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
            <SparkleIcon size={18} color="#FFD966" />
            <ChiiBear size={78} mood={mode === "login" ? "happy" : "cheer"} />
            <SparkleIcon size={18} color="#79C7E6" />
          </div>
          <h1 style={{ margin: 0, fontSize: "1.6rem", fontWeight: 900 }}>
            Chii<span style={{ color: "var(--pink-dark)" }}>Exam</span>
          </h1>
          <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
            {mode === "login" ? "Đăng nhập để vào phòng thi & luyện tập" : "Tạo tài khoản sinh viên mới"}
          </p>
        </div>

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {mode === "register" && (
            <label className={styles.field}>
              <span className={styles.label}>Họ và tên</span>
              <input
                className={styles.input}
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Nguyễn Văn A"
              />
            </label>
          )}

          <label className={styles.field}>
            <span className={styles.label}>Tên đăng nhập / MSSV</span>
            <input
              className={styles.input}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="hanhnhi2023"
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
            />
          </label>

          {error && <div className={styles.error}>{error}</div>}

          <button type="submit" className="cute-btn cute-btn-primary" style={{ width: "100%", marginTop: 4 }}>
            {mode === "login" ? "Đăng nhập →" : "Đăng ký →"}
          </button>
        </form>

        <p style={{ margin: 0, textAlign: "center", fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          {mode === "login" ? (
            <>
              Chưa có tài khoản?{" "}
              <Link href="/register" style={{ color: "var(--pink-dark)", fontWeight: 900 }}>
                Đăng ký
              </Link>
            </>
          ) : (
            <>
              Đã có tài khoản?{" "}
              <Link href="/login" style={{ color: "var(--pink-dark)", fontWeight: 900 }}>
                Đăng nhập
              </Link>
            </>
          )}
        </p>
      </div>
    </div>
  );
}

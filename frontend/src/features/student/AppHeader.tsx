"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/Mascots";
import {
  clearAuthSession,
  getAuthSession,
  MSG,
  ROLE_HOME,
  sendExamRequest,
  type AuthUser,
  type UserRole,
} from "@/lib/examClient";
import styles from "./header.module.css";

export function AppHeader({ role }: { role?: UserRole }) {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState<AuthUser | null>(null);
  const [disconnected, setDisconnected] = useState(false);
  const [shortRoom, setShortRoom] = useState<{ roomId: string; title: string } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const ses = getAuthSession();
    if (!ses) {
      router.replace("/login");
      return;
    }
    setUser(ses.user);

    if (ses.mustChangePassword && !pathname.startsWith("/profile/security")) {
      router.replace("/profile/security?force=1");
      return;
    }

    if (role && ses.user.role !== role) {
      router.replace(ROLE_HOME[ses.user.role]);
    }
  }, [pathname, role, router]);

  useEffect(() => {
    if (typeof window === "undefined" || !window.examAPI) return;
    const unsubscribe = window.examAPI.onPush(({ payload }) => {
      const p = (payload ?? {}) as { kind?: string; roomId?: string; title?: string };
      if (p.kind === "CONNECTION_DOWN") {
        setDisconnected(true);
      } else if (p.kind === "CONNECTION_UP") {
        // Electron Main Process (gatewayClient.cjs) tự động resume phiên bằng token lưu nội bộ.
        setDisconnected(false);
      } else if (p.kind === "ROOM_PREPARE_FAILED" && p.roomId) {
        setShortRoom({ roomId: p.roomId, title: p.title ?? "" });
      }
    });
    return unsubscribe;
  }, []);

  const effectiveRole: UserRole =
    user?.role ??
    role ??
    (pathname.startsWith("/admin")
      ? "ADMIN"
      : pathname.startsWith("/teacher")
        ? "TEACHER"
        : "STUDENT");

  const isTeacher = effectiveRole === "TEACHER";
  const isAdmin = effectiveRole === "ADMIN";
  const homeHref = ROLE_HOME[effectiveRole];

  const avatarName = user?.displayName ?? "Tài khoản";
  const menuTitle = user?.displayName ?? "Đang tải...";
  const menuMeta = isAdmin
    ? `Quản trị viên · ${user?.loginName ?? ""}`
    : isTeacher
      ? `Giảng viên · ${user?.loginName ?? ""}`
      : `MSSV: ${user?.studentNo ?? user?.loginName ?? ""}`;

  useEffect(() => {
    function handleOutside(event: MouseEvent) {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    }
    function handleEsc(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", handleOutside);
    document.addEventListener("keydown", handleEsc);
    return () => {
      document.removeEventListener("mousedown", handleOutside);
      document.removeEventListener("keydown", handleEsc);
    };
  }, []);

  async function handleLogout() {
    if (pathname.startsWith("/student/exams/") && !pathname.endsWith("/result")) {
      const ok = window.confirm(
        "Bạn đang trong ca thi. Đăng xuất lúc này sẽ không tự nộp bài, nhưng các lựa chọn chưa bấm 'Lưu đáp án' sẽ mất. Bạn chắc chắn muốn đăng xuất?"
      );
      if (!ok) return;
    }
    setOpen(false);
    try {
      await sendExamRequest(MSG.AUTH_LOGOUT, {});
    } finally {
      clearAuthSession();
      router.push("/login");
    }
  }

  return (
    <header className={styles.wrapper}>
      {disconnected && (
        <div
          role="alert"
          style={{
            background: "#b93b4b",
            color: "#fff",
            textAlign: "center",
            padding: "6px 12px",
            fontSize: "0.86rem",
            fontWeight: 800,
          }}
        >
          Mất kết nối tới Gateway — đang tự động thử nối lại...
        </div>
      )}
      {shortRoom && (
        <div role="alert" className={styles.roomAlert}>
          <span>Phòng &quot;{shortRoom.title}&quot; chưa sinh được đề vì thiếu câu hỏi.</span>
          <Link href={`${isAdmin ? "/admin" : "/teacher"}/rooms/${shortRoom.roomId}`} onClick={() => setShortRoom(null)}>
            Xem phòng
          </Link>
          <button type="button" aria-label="Đóng thông báo" onClick={() => setShortRoom(null)}>
            ✕
          </button>
        </div>
      )}
      <div className={styles.bar}>
        <Link href={homeHref} className={styles.brand} aria-label="ChiiExam Trang chủ">
          <span
            className={styles.brandBadge}
            style={
              isAdmin
                ? { background: "var(--yellow-soft)", borderColor: "#f3d473" }
                : isTeacher
                  ? { background: "var(--blue-soft)", borderColor: "#b7e1f2" }
                  : undefined
            }
          >
            {isAdmin ? (
              <UsaBunny size={32} />
            ) : isTeacher ? (
              <HachiCat size={32} />
            ) : (
              <ChiiBear size={32} mood="happy" />
            )}
          </span>
          <span className={styles.brandText}>
            Chii
            <span className={styles.brandSub}>
              {isAdmin ? "Admin" : isTeacher ? "Teacher" : "Exam"}
            </span>
          </span>
        </Link>

        {isAdmin ? (
          <nav className={styles.nav} aria-label="Điều hướng quản trị">
            <Link
              href="/admin/dashboard"
              className={`${styles.tab} ${pathname.startsWith("/admin/dashboard") ? styles.tabActive : ""}`}
            >
              Hệ thống &amp; Mạng
            </Link>
            <Link
              href="/admin/users"
              className={`${styles.tab} ${pathname.startsWith("/admin/users") ? styles.tabActiveBlue : ""}`}
            >
              Người dùng
            </Link>
            <Link
              href="/admin/catalog"
              className={`${styles.tab} ${pathname.startsWith("/admin/catalog") ? styles.tabActiveBlue : ""}`}
            >
              Ngân hàng đề
            </Link>
            <Link
              href="/admin/logs"
              className={`${styles.tab} ${pathname.startsWith("/admin/logs") ? styles.tabActive : ""}`}
            >
              Log &amp; Bảo mật
            </Link>
          </nav>
        ) : isTeacher ? (
          <nav className={styles.nav} aria-label="Điều hướng giảng viên">
            <Link
              href="/teacher/rooms"
              className={`${styles.tab} ${pathname.startsWith("/teacher/rooms") ? styles.tabActive : ""}`}
            >
              Phòng thi
            </Link>
            <Link
              href="/teacher/subjects"
              className={`${styles.tab} ${pathname.startsWith("/teacher/subjects") ? styles.tabActiveBlue : ""}`}
            >
              Ngân hàng đề
            </Link>
          </nav>
        ) : (
          <nav className={styles.nav} aria-label="Điều hướng sinh viên">
            <Link
              href="/student/rooms"
              className={`${styles.tab} ${pathname.startsWith("/student/rooms") || pathname.startsWith("/student/exams") ? styles.tabActive : ""}`}
            >
              Phòng thi
            </Link>
            <Link
              href="/student/practice"
              className={`${styles.tab} ${pathname.startsWith("/student/practice") ? styles.tabActiveBlue : ""}`}
            >
              Luyện tập
            </Link>
            <Link
              href="/student/dashboard"
              className={`${styles.tab} ${pathname.startsWith("/student/dashboard") ? styles.tabActive : ""}`}
            >
              Thống kê
            </Link>
          </nav>
        )}

        <div className={styles.avatarWrap} ref={menuRef}>
          <button
            type="button"
            className={styles.avatarBtn}
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Mở menu tài khoản"
          >
            <span
              className={styles.avatarCircle}
              style={
                isAdmin
                  ? { background: "var(--yellow-soft)", borderColor: "#f3d473" }
                  : isTeacher
                    ? { background: "var(--blue-soft)", borderColor: "#9fd4e8" }
                    : undefined
              }
            >
              {isAdmin ? (
                <UsaBunny size={30} />
              ) : isTeacher ? (
                <HachiCat size={30} />
              ) : (
                <ChiiBear size={30} mood="cheer" />
              )}
            </span>
            <span className={styles.avatarName}>{avatarName}</span>
            <span className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}>▼</span>
          </button>

          {open && (
            <div className={`${styles.menu} animate-pop`} role="menu">
              <div className={styles.menuHeader}>
                <p className={styles.menuName}>{menuTitle}</p>
                <p className={styles.menuMeta}>{menuMeta}</p>
              </div>

              <Link href="/profile" className={styles.menuItem} role="menuitem" onClick={() => setOpen(false)}>
                <span className={styles.menuIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                </span>
                <span>Hồ sơ</span>
              </Link>

              <Link href="/profile/security" className={styles.menuItem} role="menuitem" onClick={() => setOpen(false)}>
                <span className={styles.menuIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="4" y="11" width="16" height="10" rx="3" />
                    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
                  </svg>
                </span>
                <span>Tài khoản</span>
              </Link>

              <button
                type="button"
                className={`${styles.menuItem} ${styles.menuItemDanger}`}
                role="menuitem"
                onClick={() => void handleLogout()}
              >
                <span className={`${styles.menuIcon} ${styles.menuIconDanger}`} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
                    <polyline points="16 17 21 12 16 7" />
                    <line x1="21" y1="12" x2="9" y2="12" />
                  </svg>
                </span>
                <span>Đăng xuất</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

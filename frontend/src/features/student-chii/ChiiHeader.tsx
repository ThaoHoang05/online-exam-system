"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ChiiBear } from "@/components/mascot/ChiikawaMascots";
import { CURRENT_STUDENT } from "./data";
import styles from "./chii-header.module.css";

export function ChiiHeader() {
  const pathname = usePathname();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  const isRooms = pathname.startsWith("/student/rooms") || pathname.startsWith("/student/exams");
  const isPractice = pathname.startsWith("/student/practice");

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

  function handleLogout() {
    setOpen(false);
    router.push("/login");
  }

  return (
    <header className={styles.wrapper}>
      <div className={styles.bar}>
        <Link href="/student/rooms" className={styles.brand} aria-label="ChiiExam Trang chủ">
          <span className={styles.brandBadge}>
            <ChiiBear size={32} mood="happy" />
          </span>
          <span className={styles.brandText}>
            Chii<span className={styles.brandSub}>Exam</span>
          </span>
        </Link>

        <nav className={styles.nav} aria-label="Điều hướng sinh viên">
          <Link
            href="/student/rooms"
            className={`${styles.tab} ${isRooms ? styles.tabActive : ""}`}
            aria-current={isRooms ? "page" : undefined}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M13 4h3a2 2 0 0 1 2 2v14" />
              <path d="M2 20h20" />
              <path d="M6 20V6a2 2 0 0 1 2-2h5v16" />
              <circle cx="10.5" cy="12" r="0.8" fill="currentColor" />
            </svg>
            <span>Phòng thi</span>
          </Link>

          <Link
            href="/student/practice"
            className={`${styles.tab} ${isPractice ? styles.tabActiveBlue : ""}`}
            aria-current={isPractice ? "page" : undefined}
          >
            <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
            <span>Luyện tập</span>
          </Link>
        </nav>

        <div className={styles.avatarWrap} ref={menuRef}>
          <button
            type="button"
            className={styles.avatarBtn}
            onClick={() => setOpen((v) => !v)}
            aria-haspopup="menu"
            aria-expanded={open}
            aria-label="Mở menu tài khoản"
          >
            <span className={styles.avatarCircle}>
              <ChiiBear size={30} mood="cheer" />
            </span>
            <span className={styles.avatarName}>{CURRENT_STUDENT.shortName}</span>
            <span className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}>▼</span>
          </button>

          {open && (
            <div className={`${styles.menu} animate-pop`} role="menu">
              <div className={styles.menuHeader}>
                <p className={styles.menuName}>{CURRENT_STUDENT.fullName}</p>
                <p className={styles.menuMeta}>MSSV: {CURRENT_STUDENT.studentCode}</p>
              </div>

              <Link
                href="/profile"
                className={styles.menuItem}
                role="menuitem"
                onClick={() => setOpen(false)}
              >
                <span className={styles.menuIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.3" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="8" r="4" />
                    <path d="M5 20a7 7 0 0 1 14 0" />
                  </svg>
                </span>
                <span>Hồ sơ</span>
              </Link>

              <Link
                href="/profile/security"
                className={styles.menuItem}
                role="menuitem"
                onClick={() => setOpen(false)}
              >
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
                onClick={handleLogout}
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

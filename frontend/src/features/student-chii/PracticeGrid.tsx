"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, PRACTICE_SUBJECTS, type PracticeSubject } from "./data";
import styles from "./chii-cards.module.css";

function SubjectMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={66} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="happy" />;
}

function getPracticeStats(subject: PracticeSubject) {
  if (subject.recentAttempts.length === 0) {
    return {
      avgScore: "--",
      lastPracticed: "--",
    };
  }
  const sum = subject.recentAttempts.reduce((acc, a) => acc + a.score, 0);
  const avg = sum / subject.recentAttempts.length;
  const latest = [...subject.recentAttempts].sort((a, b) => b.createdAtTs - a.createdAtTs)[0];
  const lastDate = latest.createdAt.split("·")[0]?.trim() || latest.createdAt;
  return {
    avgScore: `${avg.toFixed(1)} / 10`,
    lastPracticed: lastDate,
  };
}

export function PracticeGrid() {
  const [query, setQuery] = useState("");

  const visibleSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRACTICE_SUBJECTS;
    return PRACTICE_SUBJECTS.filter((s) => s.name.toLowerCase().includes(q));
  }, [query]);

  return (
    <div className={styles.page}>
      <div className={styles.pageTitleRow}>
        <h1 className={styles.pageTitle}>Luyện tập</h1>
      </div>

      <div className={styles.contentLayout}>
        <div>
          {visibleSubjects.length === 0 ? (
            <div className={styles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy môn học nào.</p>
            </div>
          ) : (
            <div className={styles.list}>
              {visibleSubjects.map((subject) => {
                const accent = ACCENT_STYLES[subject.accent];
                const stats = getPracticeStats(subject);

                return (
                  <Link
                    key={subject.id}
                    href={`/student/practice/subject/${subject.id}`}
                    className={`${styles.rowCard} animate-pop`}
                  >
                    <div className={styles.rowThumb} style={{ background: accent.bg }}>
                      <SubjectMascot accent={subject.accent} />
                    </div>

                    <div className={styles.rowBody}>
                      <div className={styles.rowTitleLine}>
                        <h2 className={styles.rowTitle}>{subject.name}</h2>
                      </div>

                      <p className={styles.rowSubjectLine} style={{ color: accent.text }}>
                        {subject.totalQuestions} câu
                      </p>

                      <p className={styles.rowInfoLine}>
                        Điểm trung bình: {stats.avgScore}
                      </p>

                      <p className={styles.rowInfoLine}>
                        Lần cuối ôn luyện: {stats.lastPracticed}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <aside className={styles.filterSidebar} aria-label="Tìm kiếm môn học">
          <h2 className={styles.sidebarHeading}>Bộ lọc</h2>
          <div className={styles.sidebarField}>
            <label htmlFor="practice-search" className={styles.sidebarLabel}>
              Tìm kiếm
            </label>
            <div className={styles.searchWrap}>
              <span className={styles.searchIcon} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="practice-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm môn học..."
                className={styles.searchInput}
              />
              {query && (
                <button
                  type="button"
                  className={styles.searchClear}
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                >
                  ✕
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

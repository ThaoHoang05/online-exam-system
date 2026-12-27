"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import {
  ACCENT_STYLES,
  LEVEL_LABELS,
  PRACTICE_SUBJECTS,
  type DifficultyLevel,
  type PracticeSubject,
} from "./data";
import styles from "./chii-cards.module.css";

const COUNT_OPTIONS = [5, 10, 15, 20];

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
  const lastRaw = subject.recentAttempts[0].createdAt;
  const lastDate = lastRaw.split("·")[0]?.trim() || lastRaw;
  return {
    avgScore: `${avg.toFixed(1)} / 10`,
    lastPracticed: lastDate,
  };
}

export function PracticeGrid() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<PracticeSubject | null>(null);
  const [level, setLevel] = useState<DifficultyLevel | "ALL">("ALL");
  const [count, setCount] = useState<number>(5);

  const visibleSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return PRACTICE_SUBJECTS;
    return PRACTICE_SUBJECTS.filter((s) => s.name.toLowerCase().includes(q));
  }, [query]);

  function startPractice() {
    if (!selected) return;
    const params = new URLSearchParams({
      subject: selected.id,
      level,
      count: String(count),
    });
    router.push(`/student/practice/new?${params.toString()}`);
  }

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
                  <button
                    key={subject.id}
                    type="button"
                    onClick={() => {
                      setSelected(subject);
                      setLevel("ALL");
                      setCount(5);
                    }}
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
                  </button>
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

      {selected && (
        <div
          className={styles.backdrop}
          role="dialog"
          aria-modal="true"
          aria-labelledby="practice-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSelected(null);
          }}
        >
          <div className={`${styles.modal} animate-pop`}>
            <div className={styles.modalHead}>
              <div>
                <span
                  className="cute-badge"
                  style={{
                    background: ACCENT_STYLES[selected.accent].bg,
                    color: ACCENT_STYLES[selected.accent].text,
                    borderColor: ACCENT_STYLES[selected.accent].border,
                    marginBottom: 8,
                  }}
                >
                  Ngân hàng: {selected.totalQuestions} câu
                </span>
                <h2 id="practice-modal-title" style={{ margin: 0, fontSize: "1.45rem", fontWeight: 900 }}>
                  {selected.name}
                </h2>
                <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 600, fontSize: "0.92rem" }}>
                  {selected.shortDesc}
                </p>
              </div>
              <button type="button" className={styles.closeBtn} onClick={() => setSelected(null)} aria-label="Đóng">
                ✕
              </button>
            </div>

            <div className={styles.sectionBox}>
              <p className={styles.sectionLabel}>1. Chọn mức độ &amp; số câu</p>
              <div className={styles.optionRow}>
                {(["ALL", "EASY", "MEDIUM", "HARD"] as const).map((lv) => (
                  <button
                    key={lv}
                    type="button"
                    onClick={() => setLevel(lv)}
                    className={`${styles.filterPill} ${level === lv ? styles.filterPillActive : ""}`}
                  >
                    {LEVEL_LABELS[lv]}
                  </button>
                ))}
              </div>
              <div className={styles.optionRow}>
                {COUNT_OPTIONS.map((num) => (
                  <button
                    key={num}
                    type="button"
                    onClick={() => setCount(num)}
                    className={`${styles.filterPill} ${count === num ? styles.filterPillActive : ""}`}
                  >
                    {num} câu
                  </button>
                ))}
              </div>
              <button type="button" className="cute-btn cute-btn-blue" onClick={startPractice} style={{ alignSelf: "flex-start", marginTop: 4 }}>
                Bắt đầu luyện tập →
              </button>
            </div>

            <div className={styles.sectionBox}>
              <p className={styles.sectionLabel}>2. Thống kê theo chủ đề</p>
              {selected.topics.map((topic) => (
                <div key={topic.name} className={styles.topicBar}>
                  <div className={styles.topicBarHead}>
                    <span>{topic.name}</span>
                    <span style={{ color: ACCENT_STYLES[selected.accent].text }}>{topic.mastery}%</span>
                  </div>
                  <div className={styles.progressTrack}>
                    <div
                      className={styles.progressFill}
                      style={{
                        width: `${topic.mastery}%`,
                        background: ACCENT_STYLES[selected.accent].pill,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>

            <div className={styles.sectionBox}>
              <p className={styles.sectionLabel}>3. Lịch sử luyện tập gần đây</p>
              {selected.recentAttempts.length === 0 ? (
                <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-muted)", fontWeight: 700 }}>
                  Chưa có lượt luyện tập nào. Bấm bắt đầu ở trên nhé!
                </p>
              ) : (
                <div className={styles.historyList}>
                  {selected.recentAttempts.map((item) => (
                    <div key={item.id} className={styles.historyItem}>
                      <div>
                        <div style={{ fontWeight: 800 }}>
                          {LEVEL_LABELS[item.level]} · {item.correctCount}/{item.totalQuestions} câu đúng
                        </div>
                        <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>{item.createdAt}</div>
                      </div>
                      <span
                        className="cute-badge"
                        style={{
                          background: item.score >= 8 ? "var(--mint-soft)" : "var(--yellow-soft)",
                          color: item.score >= 8 ? "var(--mint-dark)" : "var(--yellow-dark)",
                          borderColor: item.score >= 8 ? "#a2e3c5" : "#f4d77e",
                        }}
                      >
                        {item.score.toFixed(1)} điểm
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

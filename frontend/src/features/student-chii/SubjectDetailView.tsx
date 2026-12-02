"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, PRACTICE_SUBJECTS, type PracticeSubject } from "./data";
import styles from "./chii-cards.module.css";

type SubjectTab = "content" | "history";

function SubjectMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={72} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={72} />;
  return <ChiiBear size={72} mood="study" />;
}

function getPracticeStats(subject: PracticeSubject) {
  if (subject.recentAttempts.length === 0) {
    return { avgScore: "--", lastPracticed: "--" };
  }
  const avg = subject.recentAttempts.reduce((acc, a) => acc + a.score, 0) / subject.recentAttempts.length;
  const latest = [...subject.recentAttempts].sort((a, b) => b.createdAtTs - a.createdAtTs)[0];
  return {
    avgScore: `${avg.toFixed(1)} / 10`,
    lastPracticed: latest.createdAt.split("·")[0]?.trim() || latest.createdAt,
  };
}

export function SubjectDetailView({ subjectId }: { subjectId: string }) {
  const searchParams = useSearchParams();
  const subject = PRACTICE_SUBJECTS.find((s) => s.id === subjectId);
  const [activeTab, setActiveTab] = useState<SubjectTab>(
    searchParams.get("tab") === "history" ? "history" : "content"
  );
  const [openChapterId, setOpenChapterId] = useState<string | null>(subject?.chapters[0]?.id ?? null);

  useEffect(() => {
    if (searchParams.get("tab") === "history") {
      setActiveTab("history");
    }
  }, [searchParams]);

  const sortedHistory = useMemo(() => {
    if (!subject) return [];
    return [...subject.recentAttempts].sort((a, b) => b.createdAtTs - a.createdAtTs);
  }, [subject]);

  if (!subject) {
    return (
      <div className={styles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Không tìm thấy môn học này</h2>
        <Link href="/student/practice" className="cute-btn cute-btn-blue">
          ← Quay lại Luyện tập
        </Link>
      </div>
    );
  }

  const accent = ACCENT_STYLES[subject.accent];
  const stats = getPracticeStats(subject);

  return (
    <div className={styles.detailWrap}>
      {/* Consistent underline tabs matching Phòng thi detail */}
      <div className={styles.detailTabs} role="tablist" aria-label="Chi tiết môn học">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "content"}
          onClick={() => setActiveTab("content")}
          className={`${styles.detailTab} ${styles.detailTabBlue} ${activeTab === "content" ? styles.detailTabActiveBlue : ""}`}
        >
          Nội dung môn học
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "history"}
          onClick={() => setActiveTab("history")}
          className={`${styles.detailTab} ${styles.detailTabBlue} ${activeTab === "history" ? styles.detailTabActiveBlue : ""}`}
        >
          Lịch sử luyện tập
        </button>
      </div>

      <article className={`${styles.detailCard} animate-pop`}>
        <div className={styles.detailHeader}>
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 2.8vw, 2.1rem)", fontWeight: 900, lineHeight: 1.25 }}>
              {subject.name}
            </h1>
            <p style={{ margin: "14px 0 0", color: "var(--ink)", fontWeight: 700, fontSize: "1.04rem", lineHeight: 1.5 }}>
              <strong style={{ color: accent.text }}>{subject.totalQuestions} câu</strong> · Điểm TB: {stats.avgScore} · Lần cuối: {stats.lastPracticed}
            </p>
          </div>
          <SubjectMascot accent={subject.accent} />
        </div>

        {activeTab === "content" && (
          <div className={styles.accordion}>
            {subject.chapters.map((chapter) => {
              const isOpen = openChapterId === chapter.id;
              return (
                <div key={chapter.id} className={styles.chapterItem}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenChapterId(isOpen ? null : chapter.id)}
                    className={`${styles.chapterBtn} ${isOpen ? styles.chapterBtnOpen : ""}`}
                  >
                    <span>{chapter.title}</span>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`${styles.chapterChevron} ${isOpen ? styles.chapterChevronOpen : ""}`}
                      aria-hidden="true"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  {isOpen && (
                    <div className={styles.topicList}>
                      {chapter.topics.map((topic) => {
                        const params = new URLSearchParams({
                          subject: subject.id,
                          topic: topic.id,
                          title: topic.title,
                        });
                        return (
                          <Link
                            key={topic.id}
                            href={`/student/practice/${topic.id}?${params.toString()}`}
                            className={styles.topicLink}
                          >
                            <span>{topic.title}</span>
                            <span className={styles.topicCount}>{topic.questionCount} câu →</span>
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "history" && (
          <div>
            {sortedHistory.length === 0 ? (
              <div className={styles.emptyState}>
                <ChiiBear size={68} mood="sleepy" />
                <p style={{ margin: 0 }}>Bạn chưa có lượt luyện tập nào cho môn này.</p>
              </div>
            ) : (
              <div className={styles.historyList}>
                {sortedHistory.map((item) => (
                  <Link
                    key={item.id}
                    href={`/student/practice/${item.id}/result?subject=${subject.id}`}
                    className={styles.historyRowLink}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: "1.06rem", color: "var(--ink)" }}>
                        {item.topicTitle}
                      </div>
                      <div style={{ marginTop: 4, fontSize: "0.94rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                        {item.createdAt} · Đúng {item.correctCount}/{item.totalQuestions} câu
                      </div>
                    </div>

                    <span
                      className="cute-badge"
                      style={{
                        background: item.score >= 8 ? "var(--mint-soft)" : "var(--yellow-soft)",
                        color: item.score >= 8 ? "var(--mint-dark)" : "#7c5905",
                        borderColor: item.score >= 8 ? "#9ee2c2" : "#f0be38",
                        fontSize: "0.92rem",
                        padding: "6px 14px",
                      }}
                    >
                      {item.score.toFixed(1)} / 10
                    </span>
                  </Link>
                ))}
              </div>
            )}
          </div>
        )}
      </article>
    </div>
  );
}

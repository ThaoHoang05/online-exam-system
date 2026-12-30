"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import {
  countAvailable,
  formatStamp,
  practiceStats,
  startPractice,
  usePracticeOverview,
  type PracticeOverview,
  type PracticeSubject,
} from "@/lib/practiceApi";
import { ACCENT_STYLES, LEVEL_LABELS, type DifficultyLevel } from "./data";
import { Dropdown } from "./Dropdown";
import styles from "./cards.module.css";

type SubjectTab = "content" | "history";

const MIN_QUESTIONS = 5;
const MAX_QUESTIONS = 50;

export function SubjectDetailView({ subjectId }: { subjectId: string }) {
  const { data, error } = usePracticeOverview();
  const subject = data?.subjects.find((s) => s.id === subjectId);

  if (!data && !error) return <PageLoading />;
  if (!data || !subject) {
    return (
      <div className={styles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>{error ?? "Không tìm thấy môn học này"}</h2>
        <Link href="/student/practice" className="cute-btn cute-btn-blue">
          ← Quay lại Luyện tập
        </Link>
      </div>
    );
  }

  return <SubjectDetail data={data} subject={subject} />;
}

function SubjectDetail({ data, subject }: { data: PracticeOverview; subject: PracticeSubject }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<SubjectTab>(searchParams.get("tab") === "history" ? "history" : "content");
  const [openChapterId, setOpenChapterId] = useState<string | null>(subject.chapters[0]?.id ?? null);
  const [topicIds, setTopicIds] = useState<string[]>([]);
  const [level, setLevel] = useState<DifficultyLevel | "ALL">("ALL");
  const [count, setCount] = useState(10);
  const [starting, setStarting] = useState(false);
  const [startError, setStartError] = useState<string | null>(null);

  const topics = subject.chapters.flatMap((c) => c.topics);
  const difficulty = level === "ALL" ? null : level;
  const available = countAvailable(topics.filter((t) => topicIds.includes(t.id)), difficulty);
  const canStart = data.enabled && Number.isInteger(count) && count >= MIN_QUESTIONS && count <= Math.min(MAX_QUESTIONS, available);
  const history = data.history.filter((h) => h.subjectId === subject.id);
  const stats = practiceStats(data.history, subject.id);
  const accent = ACCENT_STYLES.blue;

  const toggleTopic = (id: string) =>
    setTopicIds((old) => (old.includes(id) ? old.filter((x) => x !== id) : [...old, id]));

  async function handleStart() {
    setStarting(true);
    setStartError(null);
    try {
      const attempt = await startPractice({ topicIds, difficulty, count });
      router.push(`/student/practice/${attempt.attemptId}`);
    } catch (e) {
      setStartError((e as Error).message);
      setStarting(false);
    }
  }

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
              <strong style={{ color: accent.text }}>{countAvailable(topics)} câu</strong> · Điểm TB: {stats.avgScore} · Lần cuối: {stats.lastPracticed}
            </p>
          </div>
          <HachiCat size={72} />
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
                    <span>{chapter.name}</span>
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
                      {chapter.topics.map((topic) => (
                        <label key={topic.id} className={styles.topicLink} style={{ cursor: "pointer" }}>
                          <span>
                            <input
                              type="checkbox"
                              checked={topicIds.includes(topic.id)}
                              onChange={() => toggleTopic(topic.id)}
                              style={{ marginRight: 12 }}
                            />
                            {topic.name}
                          </span>
                          <span className={styles.topicCount}>{countAvailable([topic], difficulty)} câu</span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {activeTab === "content" && data.current && (
          <div className={styles.sectionBox}>
            <p style={{ margin: 0, fontWeight: 700 }}>Bạn còn lượt đang dở: {data.current.title}. Hãy làm tiếp hoặc nộp trước khi tạo lượt mới.</p>
            <Link href={`/student/practice/${data.current.attemptId}`} className="cute-btn cute-btn-primary">
              Làm tiếp
            </Link>
          </div>
        )}

        {activeTab === "content" && !data.current && (
          <div className={styles.sectionBox}>
            <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-end" }}>
              <div style={{ minWidth: 180 }}>
                <span className={styles.sectionLabel}>Mức độ</span>
                <Dropdown
                  value={level}
                  onChange={setLevel}
                  ariaLabel="Mức độ"
                  options={[
                    { value: "ALL", label: "Trộn mọi mức" },
                    { value: "EASY", label: LEVEL_LABELS.EASY },
                    { value: "MEDIUM", label: LEVEL_LABELS.MEDIUM },
                    { value: "HARD", label: LEVEL_LABELS.HARD },
                  ]}
                />
              </div>
              <label>
                <span className={styles.sectionLabel} style={{ display: "block" }}>
                  Số câu ({MIN_QUESTIONS}–{MAX_QUESTIONS})
                </span>
                <input
                  type="number"
                  min={MIN_QUESTIONS}
                  max={MAX_QUESTIONS}
                  value={Number.isNaN(count) ? "" : count}
                  onChange={(e) => setCount(e.target.valueAsNumber)}
                  className={styles.searchInput}
                  style={{ paddingLeft: 14, width: 120 }}
                />
              </label>
              <button type="button" className="cute-btn cute-btn-primary" disabled={!canStart || starting} onClick={handleStart}>
                {starting ? "Đang tạo..." : "Bắt đầu luyện tập"}
              </button>
            </div>
            <p style={{ margin: 0, fontWeight: 600, color: "var(--ink-muted)" }}>
              {!data.enabled
                ? "Chế độ luyện tập đang tạm tắt."
                : topicIds.length === 0
                  ? "Chọn ít nhất một chủ đề ở trên để bắt đầu."
                  : `Đã chọn ${topicIds.length} chủ đề, có ${available} câu phù hợp.`}
            </p>
            {startError && (
              <p role="alert" style={{ margin: 0, fontWeight: 700, color: "#b93b4b" }}>
                {startError}
              </p>
            )}
          </div>
        )}

        {activeTab === "history" && (
          <div>
            {history.length === 0 ? (
              <div className={styles.emptyState}>
                <ChiiBear size={68} mood="sleepy" />
                <p style={{ margin: 0 }}>Bạn chưa có lượt luyện tập nào cho môn này.</p>
              </div>
            ) : (
              <div className={styles.historyList}>
                {history.map((item) => (
                  <Link
                    key={item.attemptId}
                    href={`/student/practice/${item.attemptId}/result`}
                    className={styles.historyRowLink}
                  >
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 800, fontSize: "1.06rem", color: "var(--ink)" }}>
                        {item.title}
                      </div>
                      <div style={{ marginTop: 4, fontSize: "0.94rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                        {formatStamp(item.submittedAt ?? item.startedAt)} · Đúng {item.correctCount}/{item.totalCount} câu
                      </div>
                    </div>

                    <span
                      className="cute-badge"
                      style={{
                        background: (item.score ?? 0) >= 8 ? "var(--mint-soft)" : "var(--yellow-soft)",
                        color: (item.score ?? 0) >= 8 ? "var(--mint-dark)" : "#7c5905",
                        borderColor: (item.score ?? 0) >= 8 ? "#9ee2c2" : "#f0be38",
                        fontSize: "0.92rem",
                        padding: "6px 14px",
                      }}
                    >
                      {item.score?.toFixed(1)} / 10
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

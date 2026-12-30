"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { ChiiBear } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import { formatStamp, usePracticeAttempt } from "@/lib/practiceApi";
import { OptionText, QuestionBlocks } from "./QuestionBlocks";
import cardStyles from "./cards.module.css";
import styles from "./exam.module.css";

const GOOD = { background: "var(--mint-soft)", color: "var(--mint-dark)", borderColor: "#9ee2c2" };
const BAD = { background: "var(--danger-soft)", color: "#b93b4b", borderColor: "#f4b6be" };

export function PracticeResultView({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const { data: attempt, error } = usePracticeAttempt(attemptId);
  const unfinished = attempt?.status === "IN_PROGRESS";

  useEffect(() => {
    if (unfinished) router.replace(`/student/practice/${attemptId}`);
  }, [unfinished, router, attemptId]);

  if (error) {
    return (
      <div className={cardStyles.emptyState} role="alert">
        <ChiiBear size={76} mood="worried" />
        <p style={{ margin: 0 }}>{error}</p>
        <Link href="/student/practice" className="cute-btn cute-btn-blue">
          ← Quay lại Luyện tập
        </Link>
      </div>
    );
  }
  if (!attempt?.answerKeys) return <PageLoading />;

  const keys = attempt.answerKeys;
  const chosen = new Map(attempt.savedAnswers.map((s) => [s.questionId, s.answerValue.optionIds]));
  const review = attempt.paperQuestions.map((q) => {
    const picked = chosen.get(q.id) ?? [];
    const correct = keys[q.id].optionIds;
    return { q, picked, correct, isCorrect: picked.length === correct.length && correct.every((id) => picked.includes(id)) };
  });

  return (
    <div className={styles.resultPage}>
      <aside className={styles.resultLeftRail}>
        <Link href={`/student/practice/subject/${attempt.subjectId}?tab=history`} className="cute-btn cute-btn-soft" style={{ width: "100%" }}>
          ← Quay lại
        </Link>
        <div className={`${styles.scoreCard} animate-pop`}>
          <ChiiBear size={68} mood={(attempt.score ?? 0) >= 5 ? "cheer" : "worried"} />
          <div className={styles.scoreBig}>
            <span>{attempt.score?.toFixed(2)}</span>
            <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)", fontWeight: 700 }}>/ 10</span>
          </div>
          <h1 className={styles.scoreMetaTitle}>Luyện tập: {attempt.title}</h1>
          <p className={styles.scoreMetaSub}>
            Đúng{" "}
            <strong>
              {attempt.correctCount}/{attempt.totalCount}
            </strong>{" "}
            câu
            {attempt.submittedAt && (
              <>
                <br />
                Nộp lúc {formatStamp(attempt.submittedAt)}
              </>
            )}
          </p>
        </div>
      </aside>

      <div className={styles.resultCenter}>
        {review.map(({ q, picked, correct, isCorrect }, i) => (
          <article key={q.id} id={`review-q-${i + 1}`} className={styles.reviewCard}>
            <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
              <span className="cute-badge">Câu {i + 1}</span>
              <span className="cute-badge" style={isCorrect ? GOOD : BAD}>
                {isCorrect ? "✓ Chính xác" : picked.length === 0 ? "✕ Chưa trả lời" : "✕ Chưa đúng"}
              </span>
            </div>
            <QuestionBlocks blocks={q.contentBlocks} />
            <ul style={{ margin: 0, padding: 0, listStyle: "none", display: "flex", flexDirection: "column", gap: 6 }}>
              {q.options.map((o) => {
                const isKey = correct.includes(o.id);
                const isPicked = picked.includes(o.id);
                return (
                  <li
                    key={o.id}
                    style={{
                      padding: "8px 12px",
                      border: "2px solid var(--border)",
                      borderRadius: 12,
                      fontWeight: 600,
                      ...(isKey ? GOOD : isPicked ? BAD : {}),
                    }}
                  >
                    {o.label}. <OptionText blocks={o.content} />
                    {isKey && " — đáp án đúng"}
                    {isPicked && " (bạn chọn)"}
                  </li>
                );
              })}
            </ul>
            {keys[q.id].explanation && <div className={styles.explainBox}>💡 Giải thích: {keys[q.id].explanation}</div>}
          </article>
        ))}
      </div>

      <aside className={styles.resultRightRail} aria-label="Danh sách câu hỏi">
        <div className={styles.sidebar} style={{ position: "static" }}>
          <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>Danh sách câu</h2>
          <div className={styles.paletteGrid}>
            {review.map(({ q, isCorrect }, i) => (
              <a
                key={q.id}
                href={`#review-q-${i + 1}`}
                className={`${styles.paletteBtn} ${isCorrect ? styles.resultPaletteCorrect : styles.resultPaletteWrong}`}
                aria-label={`Tới câu ${i + 1} (${isCorrect ? "đúng" : "sai"})`}
              >
                {i + 1}
              </a>
            ))}
          </div>
        </div>
      </aside>
    </div>
  );
}

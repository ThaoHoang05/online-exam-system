"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/ChiikawaMascots";
import { PRACTICE_SUBJECTS, SAMPLE_EXAM_QUESTIONS } from "./data";
import styles from "./chii-exam.module.css";

type StoredResult = {
  mode: "exam" | "practice";
  title: string;
  submittedAt: string;
  answers: Record<string, string>;
  questionIds: string[];
};

export function ChiiResultView({
  mode,
  targetId,
}: {
  mode: "exam" | "practice";
  targetId: string;
}) {
  const searchParams = useSearchParams();
  const [stored, setStored] = useState<StoredResult | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`chii-result-${targetId}`);
      if (raw) setStored(JSON.parse(raw) as StoredResult);
    } catch {
      // ignore
    }
  }, [targetId]);

  // Determine exact back URL so Practice returns straight to that subject's History tab
  const practiceSubjectId =
    searchParams.get("subject") ??
    PRACTICE_SUBJECTS.find((s) => s.recentAttempts.some((a) => a.id === targetId))?.id;

  const backHref =
    mode === "practice"
      ? practiceSubjectId
        ? `/student/practice/subject/${practiceSubjectId}?tab=history`
        : "/student/practice"
      : `/student/rooms/${targetId}?tab=result`;

  const questions = stored
    ? SAMPLE_EXAM_QUESTIONS.filter((q) => stored.questionIds.includes(q.id))
    : SAMPLE_EXAM_QUESTIONS;

  const userAnswers: Record<string, string> = stored?.answers ?? {
    "q-1": "o1a",
    "q-2": "o2b",
    "q-3": "62",
    "q-4": "o4b",
    "q-5": "o5a",
    "q-6": "o6c",
  };

  const results = questions.map((q) => {
    const val = (userAnswers[q.id] ?? "").trim();
    const isCorrect =
      q.kind === "choice"
        ? val !== "" && val === q.correctOptionId
        : val !== "" && Number(val) === q.correctNumber;
    return { q, val, isCorrect };
  });

  const correctCount = results.filter((r) => r.isCorrect).length;
  const wrongCount = results.length - correctCount;
  const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 1000) / 100 : 0;
  const passed = score >= 5.0;

  function scrollToQuestion(num: number) {
    const el = document.getElementById(`review-q-${num}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }

  return (
    <div className={styles.resultPage}>
      {/* Left rail: Back button + Score card */}
      <aside className={styles.resultLeftRail}>
        <Link
          href={backHref}
          className="cute-btn cute-btn-soft"
          style={{ width: "100%" }}
        >
          ← Quay lại
        </Link>

        <div className={`${styles.scoreCard} animate-pop`}>
          <ChiiBear size={68} mood={passed ? "cheer" : "worried"} />

          <div className={styles.scoreBig}>
            <span>{score.toFixed(1)}</span>
            <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)", fontWeight: 700 }}>/ 10</span>
          </div>

          <span
            className="cute-badge"
            style={{
              fontSize: "0.9rem",
              padding: "5px 14px",
              background: passed ? "var(--mint-soft)" : "var(--danger-soft)",
              color: passed ? "var(--mint-dark)" : "#b93b4b",
              borderColor: passed ? "#9ee2c2" : "#f4b6be",
            }}
          >
            <SparkleIcon size={13} color={passed ? "#359d70" : "#b93b4b"} />
            {passed ? "Đạt yêu cầu" : "Chưa đạt"}
          </span>

          <h1 className={styles.scoreMetaTitle}>
            {stored?.title ?? (mode === "exam" ? "Chi tiết bài làm" : "Kết quả luyện tập")}
          </h1>

          <p className={styles.scoreMetaSub}>
            Đúng <strong>{correctCount}/{questions.length}</strong> câu
            {stored?.submittedAt ? (
              <>
                <br />
                Nộp lúc {stored.submittedAt}
              </>
            ) : null}
          </p>
        </div>
      </aside>

      {/* Center: Question review cards */}
      <div className={styles.resultCenter}>
        {results.map(({ q, val, isCorrect }, idx) => {
          const chosenOpt = q.options?.find((o) => o.id === val);
          const correctOpt = q.options?.find((o) => o.id === q.correctOptionId);

          return (
            <article key={q.id} id={`review-q-${idx + 1}`} className={styles.reviewCard}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="cute-badge" style={{ background: "var(--bg-cream)", color: "var(--ink)", borderColor: "var(--border-strong)", fontSize: "0.88rem" }}>
                  Câu {idx + 1}
                </span>
                <span
                  className="cute-badge"
                  style={{
                    fontSize: "0.88rem",
                    background: isCorrect ? "var(--mint-soft)" : "var(--danger-soft)",
                    color: isCorrect ? "var(--mint-dark)" : "#b93b4b",
                    borderColor: isCorrect ? "#9ee2c2" : "#f4b6be",
                  }}
                >
                  {isCorrect ? "✓ Chính xác" : "✕ Chưa đúng"}
                </span>
              </div>

              {q.content.map((b, bi) =>
                b.type === "code" ? (
                  <pre key={bi} className={styles.codeBlock}>
                    <code>{b.value}</code>
                  </pre>
                ) : b.type === "image" ? (
                  <img
                    key={bi}
                    src={b.url}
                    alt={b.alt}
                    width={b.width}
                    height={b.height}
                    style={{ maxWidth: "100%", height: "auto", borderRadius: 14, border: "2px solid var(--border)" }}
                  />
                ) : (
                  <p key={bi} style={{ margin: 0, fontWeight: 700, fontSize: "1.06rem", lineHeight: 1.5 }}>
                    {b.value}
                  </p>
                )
              )}

              <div style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--ink)", display: "flex", flexDirection: "column", gap: 4 }}>
                <div>
                  Bạn chọn:{" "}
                  <strong style={{ color: isCorrect ? "var(--mint-dark)" : "#b93b4b" }}>
                    {q.kind === "choice"
                      ? chosenOpt
                        ? `${chosenOpt.label}. ${chosenOpt.content.map((c) => (c.type === "image" ? c.alt : c.value)).join("")}`
                        : "Chưa trả lời"
                      : val !== ""
                        ? `${val} ${q.unit ?? ""}`
                        : "Chưa trả lời"}
                  </strong>
                </div>
                {!isCorrect && (
                  <div>
                    Đáp án đúng:{" "}
                    <strong style={{ color: "var(--mint-dark)" }}>
                      {q.kind === "choice"
                        ? correctOpt
                          ? `${correctOpt.label}. ${correctOpt.content.map((c) => (c.type === "image" ? c.alt : c.value)).join("")}`
                          : "—"
                        : `${q.correctNumber} ${q.unit ?? ""}`}
                    </strong>
                  </div>
                )}
              </div>

              {q.explanation && <div className={styles.explainBox}>💡 Giải thích: {q.explanation}</div>}
            </article>
          );
        })}
      </div>

      {/* Right rail: Sticky Question Palette (Green = Correct, Red = Wrong) */}
      <aside className={styles.resultRightRail} aria-label="Danh sách câu hỏi">
        <div className={styles.sidebar} style={{ position: "static" }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>Danh sách câu</h2>
            <p style={{ margin: "2px 0 0", fontSize: "0.9rem", fontWeight: 600, color: "var(--ink-muted)" }}>
              Nhấn để cuộn nhanh
            </p>
          </div>

          <div className={styles.paletteGrid}>
            {results.map(({ q, isCorrect }, idx) => (
              <button
                key={q.id}
                type="button"
                onClick={() => scrollToQuestion(idx + 1)}
                className={`${styles.paletteBtn} ${isCorrect ? styles.resultPaletteCorrect : styles.resultPaletteWrong}`}
                aria-label={`Cuộn tới câu ${idx + 1} (${isCorrect ? "đúng" : "sai"})`}
              >
                {idx + 1}
              </button>
            ))}
          </div>

          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "#2f9e71", borderColor: "#217a56" }} /> Đúng ({correctCount})
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "#e05666", borderColor: "#b93b4b" }} /> Sai ({wrongCount})
            </span>
          </div>
        </div>
      </aside>
    </div>
  );
}

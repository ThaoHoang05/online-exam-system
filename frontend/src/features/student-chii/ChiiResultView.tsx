"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/ChiikawaMascots";
import { SAMPLE_EXAM_QUESTIONS } from "./data";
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
  const [stored, setStored] = useState<StoredResult | null>(null);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`chii-result-${targetId}`);
      if (raw) setStored(JSON.parse(raw) as StoredResult);
    } catch {
      // ignore
    }
  }, [targetId]);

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

  let correctCount = 0;
  for (const q of questions) {
    const val = (userAnswers[q.id] ?? "").trim();
    if (q.kind === "choice" && val && val === q.correctOptionId) correctCount++;
    if (q.kind === "number" && val !== "" && Number(val) === q.correctNumber) correctCount++;
  }

  const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 1000) / 100 : 0;
  const passed = score >= 5.0;

  return (
    <div className={styles.resultWrap}>
      <Link href={mode === "exam" ? "/student/rooms" : "/student/practice"} className="cute-btn cute-btn-soft" style={{ alignSelf: "flex-start" }}>
        ← Quay lại {mode === "exam" ? "Phòng thi" : "Luyện tập"}
      </Link>

      <section className={`${styles.resultHero} animate-pop`}>
        <div style={{ display: "flex", alignItems: "center", gap: 20, flexWrap: "wrap" }}>
          <div className={styles.scoreBig}>
            <span>{score.toFixed(1)}</span>
            <span style={{ fontSize: "0.7rem", color: "var(--ink-muted)" }}>/ 10</span>
          </div>
          <div>
            <span
              className="cute-badge"
              style={{
                background: passed ? "var(--mint-soft)" : "var(--danger-soft)",
                color: passed ? "var(--mint-dark)" : "#c64756",
                borderColor: passed ? "#9ee2c2" : "#f4b6be",
                marginBottom: 8,
              }}
            >
              <SparkleIcon size={12} color={passed ? "#359d70" : "#c64756"} />
              {passed ? "Đạt yêu cầu" : "Chưa đạt"}
            </span>
            <h1 style={{ margin: 0, fontSize: "1.55rem", fontWeight: 900 }}>
              {stored?.title ?? (mode === "exam" ? "Kết quả bài thi" : "Kết quả luyện tập")}
            </h1>
            <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.92rem" }}>
              Đúng {correctCount}/{questions.length} câu
              {stored?.submittedAt ? ` · Nộp lúc ${stored.submittedAt}` : ""}
            </p>
          </div>
        </div>
        <ChiiBear size={84} mood={passed ? "cheer" : "worried"} />
      </section>

      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {questions.map((q, idx) => {
          const val = (userAnswers[q.id] ?? "").trim();
          const isCorrect =
            q.kind === "choice"
              ? val !== "" && val === q.correctOptionId
              : val !== "" && Number(val) === q.correctNumber;
          const chosenOpt = q.options?.find((o) => o.id === val);
          const correctOpt = q.options?.find((o) => o.id === q.correctOptionId);

          return (
            <article key={q.id} className={styles.reviewCard}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                <span className="cute-badge" style={{ background: "var(--bg-cream)", color: "var(--ink-muted)", borderColor: "var(--border)" }}>
                  Câu {idx + 1} · {q.topic}
                </span>
                <span
                  className="cute-badge"
                  style={{
                    background: isCorrect ? "var(--mint-soft)" : "var(--danger-soft)",
                    color: isCorrect ? "var(--mint-dark)" : "#c64756",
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
                  <p key={bi} style={{ margin: 0, fontWeight: 800, fontSize: "1rem" }}>
                    {b.value}
                  </p>
                )
              )}

              <div style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                <div>
                  Bạn chọn:{" "}
                  <strong style={{ color: isCorrect ? "var(--mint-dark)" : "#c64756" }}>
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
    </div>
  );
}

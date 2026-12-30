"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChiiBear, SparkleIcon } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import {
  formatViDateTime,
  getAttemptResult,
  getRoomDetail,
  type AttemptResultPayload,
} from "@/lib/roomApi";
import type { QuestionBlock } from "./data";
import { OptionText, QuestionBlocks } from "./QuestionBlocks";
import cardStyles from "./cards.module.css";
import styles from "./exam.module.css";

export function ResultView({
  targetId,
}: {
  mode: "exam" | "practice";
  targetId: string;
}) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AttemptResultPayload | null>(null);
  const [roomId, setRoomId] = useState<string>(targetId);

  useEffect(() => {
    let alive = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        // targetId có thể là roomId (từ RoomDetailView) hoặc attemptId trực tiếp
        let attemptId = targetId;
        try {
          const detail = await getRoomDetail(targetId);
          setRoomId(detail.id);
          const subAttemptId = detail.participants[0]?.submission?.attemptId;
          if (subAttemptId) attemptId = subAttemptId;
        } catch {
          // targetId không phải roomId thì thử gọi thẳng getAttemptResult
        }
        const data = await getAttemptResult(attemptId);
        if (!alive) return;
        setRoomId(data.roomId || targetId);
        setResult(data);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "Không thể tải kết quả bài làm.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void load();
    return () => {
      alive = false;
    };
  }, [targetId]);

  if (loading) return <PageLoading />;

  if (error || !result) {
    return (
      <div className={cardStyles.emptyState} role="alert">
        <ChiiBear size={76} mood="worried" />
        <p style={{ margin: 0, fontWeight: 700 }}>{error || "Không tìm thấy kết quả bài làm."}</p>
        <Link href={`/student/rooms/${roomId}?tab=result`} className="cute-btn cute-btn-blue">
          ← Quay lại phòng thi
        </Link>
      </div>
    );
  }

  const questions = Array.isArray(result.paperQuestions) ? result.paperQuestions : [];
  const answerMap = new Map(
    (result.savedAnswers ?? []).map((a) => [a.questionId, a.answerValue?.optionIds ?? []])
  );
  const score = result.score ?? 0;

  return (
    <div className={styles.page} style={{ padding: 24 }}>
      <div className={styles.reviewLayout}>
        <aside className={styles.reviewLeft}>
          <Link href={`/student/rooms/${roomId}?tab=result`} className="cute-btn cute-btn-soft" style={{ width: "100%" }}>
            ← Quay lại phòng thi
          </Link>

          <div className={styles.scoreCard}>
            <div style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }}>
              <SparkleIcon size={16} color="#FFD966" />
              <ChiiBear size={64} mood={result.passed ? "cheer" : "study"} />
              <SparkleIcon size={16} color="#79C7E6" />
            </div>
            <div style={{ fontSize: "2.1rem", fontWeight: 900, color: result.passed ? "#1d7a52" : "#b93b4b" }}>
              {score.toFixed(2)} / 10
            </div>
            <div style={{ fontWeight: 800, fontSize: "0.96rem" }}>
              Đúng {result.correctCount} / {result.totalCount} câu
            </div>
            <div style={{ fontSize: "0.86rem", color: "var(--ink-muted)", fontWeight: 700 }}>
              Đã trả lời: {result.answeredCount} / {result.totalCount}
            </div>
            <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)", fontWeight: 600 }}>
              Nộp lúc: {result.submittedAt ? formatViDateTime(new Date(result.submittedAt).toISOString()) : "—"}
            </div>
          </div>
        </aside>

        <main style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {questions.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0, fontWeight: 700 }}>
                Giảng viên chưa mở xem chi tiết câu hỏi cho phòng thi này.
              </p>
            </div>
          ) : (
            questions.map((q, qi) => {
              const picked = answerMap.get(q.id) ?? [];
              const key = result.answerKeys?.[q.id];
              const correctIds = key?.optionIds ?? [];

              return (
                <article key={q.id} id={`review-q-${qi + 1}`} className={styles.questionCard}>
                  <div className={styles.qHeader}>
                    <strong>
                      Câu {qi + 1} / {questions.length}
                    </strong>
                  </div>
                  <div className={styles.qBody}>
                    <QuestionBlocks blocks={q.contentBlocks as QuestionBlock[]} />
                  </div>
                  <div className={styles.optionsList}>
                    {q.options.map((opt) => {
                      const isPicked = picked.includes(opt.id);
                      const isRight = correctIds.includes(opt.id);
                      const bg = isRight ? "#e9faf2" : isPicked && !isRight ? "#fdebed" : undefined;
                      const border = isRight ? "#6fd3a6" : isPicked && !isRight ? "#e78995" : undefined;
                      return (
                        <div
                          key={opt.id}
                          className={styles.optionBtn}
                          style={{ cursor: "default", background: bg, borderColor: border }}
                        >
                          <span className={styles.optLabel}>{opt.label}</span>
                          <span className={styles.optContent}>
                            <OptionText blocks={opt.content as QuestionBlock[]} />
                          </span>
                        </div>
                      );
                    })}
                  </div>
                  {key?.explanation && (
                    <div style={{ marginTop: 10, padding: "10px 12px", borderRadius: 12, background: "var(--bg-cream)", fontSize: "0.9rem", fontWeight: 600 }}>
                      <strong>Giải thích:</strong> {key.explanation}
                    </div>
                  )}
                </article>
              );
            })
          )}
        </main>
      </div>
    </div>
  );
}

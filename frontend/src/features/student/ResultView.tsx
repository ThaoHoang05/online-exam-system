"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ChiiBear } from "@/components/mascot/Mascots";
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
    <div className={styles.resultPage}>
      <aside className={styles.resultLeftRail}>
        <Link href={`/student/rooms/${roomId}?tab=result`} className="cute-btn cute-btn-soft" style={{ width: "100%" }}>
          ← Quay lại phòng thi
        </Link>
        <div className={styles.scoreCard}>
          <ChiiBear size={68} mood={result.passed ? "cheer" : "study"} />
          <div className={styles.scoreBig}>
            <span>{score.toFixed(2)}</span>
            <span style={{ fontSize: "0.78rem", color: "var(--ink-muted)", fontWeight: 700 }}>/ 10</span>
          </div>
          <p className={styles.scoreMetaTitle}>
            Đúng {result.correctCount} / {result.totalCount} câu
          </p>
          <p className={styles.scoreMetaSub}>
            Đã trả lời: {result.answeredCount} / {result.totalCount}
            <br />
            Nộp lúc: {result.submittedAt ? formatViDateTime(new Date(result.submittedAt).toISOString()) : "—"}
          </p>
        </div>
      </aside>

      <div className={styles.resultCenter}>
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
              <article key={q.id} id={`review-q-${qi + 1}`} className={styles.reviewCard}>
                <span className="cute-badge" style={{ alignSelf: "flex-start" }}>
                  Câu {qi + 1} / {questions.length}
                </span>
                <QuestionBlocks blocks={q.contentBlocks as QuestionBlock[]} />
                <div className={styles.options}>
                  {q.options.map((opt) => {
                    const isPicked = picked.includes(opt.id);
                    const isRight = correctIds.includes(opt.id);
                    const wrongPick = isPicked && correctIds.length > 0 && !isRight;
                    const background = isRight ? "#e9faf2" : wrongPick ? "#fdebed" : "#fff";
                    const borderColor = isRight ? "#6fd3a6" : wrongPick ? "#e78995" : "var(--border)";
                    return (
                      <div key={opt.id} className={styles.option} style={{ background, borderColor }}>
                        <span className={styles.optionKey}>{opt.label}</span>
                        <span>
                          <OptionText blocks={opt.content as QuestionBlock[]} />
                          {isRight && " — đáp án đúng"}
                          {isPicked && " (bạn chọn)"}
                        </span>
                      </div>
                    );
                  })}
                </div>
                {key?.explanation && <div className={styles.explainBox}>💡 Giải thích: {key.explanation}</div>}
              </article>
            );
          })
        )}
      </div>

      {questions.length > 0 && (
        <aside className={styles.resultRightRail} aria-label="Danh sách câu hỏi">
          <div className={styles.sidebar} style={{ position: "static" }}>
            <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 800 }}>Danh sách câu</h2>
            <div className={styles.paletteGrid}>
              {questions.map((q, qi) => (
                <a
                  key={q.id}
                  href={`#review-q-${qi + 1}`}
                  className={styles.paletteBtn}
                  style={{ display: "grid", placeItems: "center" }}
                  aria-label={`Tới câu ${qi + 1}`}
                >
                  {qi + 1}
                </a>
              ))}
            </div>
          </div>
        </aside>
      )}
    </div>
  );
}

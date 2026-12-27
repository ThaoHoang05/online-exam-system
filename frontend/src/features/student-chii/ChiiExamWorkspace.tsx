"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/ChiikawaMascots";
import {
  LEVEL_LABELS,
  PRACTICE_SUBJECTS,
  SAMPLE_EXAM_QUESTIONS,
  STUDENT_ROOMS,
  type DifficultyLevel,
} from "./data";
import styles from "./chii-exam.module.css";

type SaveState = "idle" | "saving" | "saved" | "queued";

type AnswerRecord = {
  value: string;
  flagged: boolean;
  seq: number;
  saveState: SaveState;
};

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function ChiiExamWorkspace({
  mode,
  targetId,
}: {
  mode: "exam" | "practice";
  targetId: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const room = mode === "exam" ? STUDENT_ROOMS.find((r) => r.id === targetId) : undefined;
  const subjectId = searchParams.get("subject") ?? "subj-lpm";
  const levelParam = (searchParams.get("level") ?? "ALL") as DifficultyLevel | "ALL";
  const countParam = Number(searchParams.get("count") ?? "5");
  const practiceSubject = PRACTICE_SUBJECTS.find((s) => s.id === subjectId) ?? PRACTICE_SUBJECTS[0];

  const questions = useMemo(() => {
    if (mode === "exam") return SAMPLE_EXAM_QUESTIONS;
    return SAMPLE_EXAM_QUESTIONS.slice(0, Math.min(Math.max(countParam, 3), SAMPLE_EXAM_QUESTIONS.length));
  }, [mode, countParam]);

  const title = mode === "exam" ? (room?.name ?? "Phòng thi trực tuyến") : `Luyện tập: ${practiceSubject.name}`;
  const subtitle =
    mode === "exam"
      ? `${room?.code ?? "EXAM"} · ${room?.subject ?? "Lập trình mạng"}`
      : `Mức độ: ${LEVEL_LABELS[levelParam]} · ${questions.length} câu`;

  // Monotonic countdown clock inspired by FR-10/FR-12 (performance.now())
  const durationSec = mode === "exam" ? (room?.durationMin ?? 30) * 60 : 15 * 60;
  const startMonoRef = useRef<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(durationSec);

  const [index, setIndex] = useState(0);
  const [online, setOnline] = useState(true);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    startMonoRef.current = performance.now();
    const id = window.setInterval(() => {
      if (startMonoRef.current === null) return;
      const elapsed = (performance.now() - startMonoRef.current) / 1000;
      const left = Math.max(0, durationSec - elapsed);
      setRemainingSec(left);
    }, 250);
    return () => window.clearInterval(id);
  }, [durationSec]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const current = questions[index];
  const currentAns = answers[current.id] ?? { value: "", flagged: false, seq: 0, saveState: "idle" as SaveState };

  const answeredCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id]?.value.trim())).length,
    [questions, answers]
  );
  const unansweredCount = questions.length - answeredCount;
  const queuedCount = useMemo(
    () => Object.values(answers).filter((a) => a.saveState === "queued").length,
    [answers]
  );

  function persistAnswer(qid: string, nextValue: string, nextFlagged: boolean) {
    setAnswers((prev) => {
      const old = prev[qid] ?? { value: "", flagged: false, seq: 0, saveState: "idle" as SaveState };
      const nextSeq = old.seq + 1;
      const state: SaveState = online ? "saving" : "queued";
      return {
        ...prev,
        [qid]: { value: nextValue, flagged: nextFlagged, seq: nextSeq, saveState: state },
      };
    });

    if (timersRef.current[qid]) {
      window.clearTimeout(timersRef.current[qid]);
    }

    if (online) {
      // Simulate fast server ACK (< 200 ms)
      timersRef.current[qid] = window.setTimeout(() => {
        setAnswers((prev) => {
          const rec = prev[qid];
          if (!rec) return prev;
          return { ...prev, [qid]: { ...rec, saveState: "saved" } };
        });
      }, 180);
    }
  }

  function toggleConnection() {
    const nextOnline = !online;
    setOnline(nextOnline);
    if (nextOnline) {
      // Simulate outbox flush once back online
      window.setTimeout(() => {
        setAnswers((prev) => {
          const next = { ...prev };
          for (const key of Object.keys(next)) {
            if (next[key].saveState === "queued") {
              next[key] = { ...next[key], saveState: "saved" };
            }
          }
          return next;
        });
      }, 300);
    }
  }

  function handleSubmit() {
    const payload = {
      mode,
      title,
      submittedAt: new Date().toLocaleString("vi-VN"),
      answers: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v.value])),
      questionIds: questions.map((q) => q.id),
    };
    try {
      sessionStorage.setItem(`chii-result-${targetId}`, JSON.stringify(payload));
    } catch {
      // ignore storage errors
    }
    if (mode === "exam") {
      router.push(`/student/exams/${targetId}/result`);
    } else {
      router.push(`/student/practice/${targetId}/result`);
    }
  }

  const saveLabel =
    currentAns.saveState === "saving"
      ? "Đang lưu..."
      : currentAns.saveState === "saved"
        ? `Đã lưu · seq #${currentAns.seq}`
        : currentAns.saveState === "queued"
          ? "Lưu tạm trên máy"
          : "Chưa có thay đổi";

  const saveClass =
    currentAns.saveState === "saving"
      ? styles.saveSaving
      : currentAns.saveState === "saved"
        ? styles.saveSaved
        : currentAns.saveState === "queued"
          ? styles.saveQueued
          : styles.saveIdle;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <div className={styles.titleGroup}>
            <button
              type="button"
              className="cute-btn cute-btn-soft"
              style={{ padding: "6px 12px", fontSize: "0.84rem" }}
              onClick={() => router.push(mode === "exam" ? "/student/rooms" : "/student/practice")}
            >
              ← Thoát
            </button>
            <div style={{ minWidth: 0 }}>
              <h1 className={styles.examTitle}>{title}</h1>
              <p className={styles.examSub}>{subtitle}</p>
            </div>
          </div>

          <div className={styles.statusGroup}>
            <button
              type="button"
              onClick={toggleConnection}
              className={`${styles.connPill} ${online ? "" : styles.connOffline}`}
              title="Nhấn để thử mô phỏng mất mạng / có mạng lại"
            >
              <span className={styles.connDot} />
              {online ? "Đã kết nối" : "Mất kết nối"}
            </button>

            <div className={`${styles.timerPill} ${remainingSec < 300 ? styles.timerUrgent : ""}`} aria-live="polite">
              <span>⏱</span>
              <span>{formatClock(remainingSec)}</span>
            </div>

            <button type="button" className="cute-btn cute-btn-primary" onClick={() => setConfirmOpen(true)}>
              Nộp bài
            </button>
          </div>
        </div>
      </header>

      {!online && (
        <div className={styles.offlineBanner} role="alert">
          <span>
            Mất kết nối mạng — bài thi <strong>không bị nộp sớm</strong>. Mọi thay đổi ({queuedCount} câu) đang lưu tạm trên máy và sẽ gửi lại khi có mạng.
          </span>
          <button type="button" className="cute-btn cute-btn-soft" style={{ padding: "6px 12px", fontSize: "0.8rem" }} onClick={toggleConnection}>
            Mô phỏng có mạng lại
          </button>
        </div>
      )}

      <div className={styles.layout}>
        <section className={`${styles.questionCard} animate-pop`} key={current.id}>
          <div className={styles.qHeader}>
            <div className={styles.qMeta}>
              <span className="cute-badge" style={{ background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5" }}>
                Câu {index + 1} / {questions.length}
              </span>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "var(--blue-dark)", borderColor: "#bfe4f4" }}>
                {current.topic}
              </span>
              <span className="cute-badge" style={{ background: "var(--bg-cream)", color: "var(--ink-muted)", borderColor: "var(--border)" }}>
                {LEVEL_LABELS[current.level]}
              </span>
            </div>

            <span className={`${styles.saveState} ${saveClass}`}>{saveLabel}</span>
          </div>

          <div className={styles.qBody}>
            {current.content.map((block, i) => {
              if (block.type === "code") {
                return (
                  <pre key={i} className={styles.codeBlock}>
                    <code>{block.value}</code>
                  </pre>
                );
              }
              if (block.type === "image") {
                return (
                  <img
                    key={i}
                    src={block.url}
                    alt={block.alt}
                    width={block.width}
                    height={block.height}
                    style={{ maxWidth: "100%", height: "auto", borderRadius: 16, border: "2px solid var(--border)" }}
                  />
                );
              }
              return (
                <p key={i} className={styles.qText}>
                  {block.value}
                </p>
              );
            })}
          </div>

          {current.kind === "choice" && current.options ? (
            <div className={styles.options} role="radiogroup" aria-label={`Phương án câu ${index + 1}`}>
              {current.options.map((opt) => {
                const selected = currentAns.value === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => persistAnswer(current.id, opt.id, currentAns.flagged)}
                    className={`${styles.option} ${selected ? styles.optionSelected : ""}`}
                  >
                    <span className={styles.optionKey}>{opt.label}</span>
                    <span>
                      {opt.content.map((b, bi) =>
                        b.type === "image" ? (
                          <img key={bi} src={b.url} alt={b.alt} style={{ maxWidth: "100%", height: "auto", borderRadius: 10 }} />
                        ) : (
                          <span key={bi}>{b.value}</span>
                        )
                      )}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className={styles.numberBox}>
              <input
                type="number"
                inputMode="decimal"
                value={currentAns.value}
                onChange={(e) => persistAnswer(current.id, e.target.value, currentAns.flagged)}
                placeholder="Nhập đáp án số..."
                className={styles.numberInput}
              />
              {current.unit && (
                <span style={{ fontWeight: 800, color: "var(--ink-muted)" }}>{current.unit}</span>
              )}
            </div>
          )}

          <div className={styles.qFooter}>
            <button
              type="button"
              onClick={() => persistAnswer(current.id, currentAns.value, !currentAns.flagged)}
              className={`${styles.flagBtn} ${currentAns.flagged ? styles.flagBtnActive : ""}`}
            >
              {currentAns.flagged ? "★ Đã đánh dấu" : "☆ Đánh dấu xem lại"}
            </button>

            <div style={{ display: "flex", gap: 10 }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={index === 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                ← Câu trước
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-blue"
                disabled={index === questions.length - 1}
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Câu sau →
              </button>
            </div>
          </div>
        </section>

        <aside className={styles.sidebar} aria-label="Lưới câu hỏi">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1rem", fontWeight: 900 }}>Danh sách câu</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.8rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                Đã làm {answeredCount}/{questions.length} câu
              </p>
            </div>
            {mode === "exam" ? <ChiiBear size={44} mood="study" /> : <HachiCat size={44} />}
          </div>

          <div className={styles.paletteGrid}>
            {questions.map((q, qi) => {
              const rec = answers[q.id];
              const isAnswered = Boolean(rec?.value.trim());
              const isQueued = rec?.saveState === "queued";
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIndex(qi)}
                  className={[
                    styles.paletteBtn,
                    qi === index ? styles.paletteActive : "",
                    isQueued ? styles.paletteQueued : isAnswered ? styles.paletteSaved : "",
                  ].join(" ")}
                  aria-label={`Đi tới câu ${qi + 1}`}
                >
                  {qi + 1}
                  {rec?.flagged && <span className={styles.paletteFlagDot} />}
                </button>
              );
            })}
          </div>

          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} /> Chưa làm
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "var(--mint-soft)", borderColor: "#7bd6ad" }} /> Đã lưu
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "var(--yellow-soft)", borderColor: "#f3c84c" }} /> Lưu tạm
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "var(--pink)", borderColor: "var(--pink-dark)", borderRadius: "50%" }} /> Đánh dấu
            </span>
          </div>

          <p style={{ margin: 0, fontSize: "0.78rem", color: "var(--ink-muted)", fontWeight: 700, lineHeight: 1.45 }}>
            Đáp án được tự động lưu ngay khi bạn chọn. Đồng hồ đếm ngược đồng bộ theo server bằng <code>performance.now()</code>.
          </p>
        </aside>
      </div>

      {confirmOpen && (
        <div
          className={styles.backdrop}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setConfirmOpen(false);
          }}
        >
          <div className={`${styles.modal} animate-pop`}>
            <ChiiBear size={76} mood={unansweredCount > 0 ? "worried" : "cheer"} />
            <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 900 }}>Xác nhận nộp bài?</h2>
            <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.94rem" }}>
              {unansweredCount > 0
                ? `Bạn còn ${unansweredCount} câu chưa trả lời. Sau khi nộp sẽ không thể sửa lại bài làm.`
                : `Tuyệt vời! Bạn đã trả lời đủ ${questions.length}/${questions.length} câu.`}
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 8, width: "100%", justifyContent: "center" }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setConfirmOpen(false)}>
                Làm tiếp
              </button>
              <button type="button" className="cute-btn cute-btn-primary" onClick={handleSubmit}>
                Nộp bài ngay
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

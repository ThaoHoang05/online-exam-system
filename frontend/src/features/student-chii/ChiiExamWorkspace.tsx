"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/ChiikawaMascots";
import { LEVEL_LABELS, PRACTICE_SUBJECTS, SAMPLE_EXAM_QUESTIONS, STUDENT_ROOMS } from "./data";
import styles from "./chii-exam.module.css";

type SaveState = "idle" | "saving" | "saved";

type AnswerRecord = {
  /** Committed value sent/saved when clicking "Lưu đáp án" */
  savedValue: string;
  /** Current selection in UI before pressing Save */
  draftValue: string;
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
  const topicTitle = searchParams.get("title");
  const countParam = Number(searchParams.get("count") ?? "6");
  const practiceSubject = PRACTICE_SUBJECTS.find((s) => s.id === subjectId) ?? PRACTICE_SUBJECTS[0];

  const questions = useMemo(() => {
    if (mode === "exam") return SAMPLE_EXAM_QUESTIONS;
    return SAMPLE_EXAM_QUESTIONS.slice(0, Math.min(Math.max(countParam, 3), SAMPLE_EXAM_QUESTIONS.length));
  }, [mode, countParam]);

  const title =
    mode === "exam"
      ? (room?.name ?? "Phòng thi trực tuyến")
      : (topicTitle ?? `Luyện tập: ${practiceSubject.name}`);

  // Track real wall-clock start time for submitted result summary
  const durationSec = mode === "exam" ? (room?.durationMin ?? 30) * 60 : 15 * 60;
  const startMonoRef = useRef<number | null>(null);
  const startWallRef = useRef<number>(0);
  const [remainingSec, setRemainingSec] = useState(durationSec);

  const [index, setIndex] = useState(0);
  const [online, setOnline] = useState(true);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [confirmOpen, setConfirmOpen] = useState(false);
  const timersRef = useRef<Record<string, number>>({});

  useEffect(() => {
    const syncOnline = () => setOnline(navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  useEffect(() => {
    startMonoRef.current = performance.now();
    startWallRef.current = Date.now();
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
  const currentAns: AnswerRecord = answers[current.id] ?? {
    savedValue: "",
    draftValue: "",
    flagged: false,
    seq: 0,
    saveState: "idle",
  };

  const hasUnsavedChange = currentAns.draftValue !== currentAns.savedValue;

  const savedCount = useMemo(
    () => questions.filter((q) => Boolean(answers[q.id]?.savedValue.trim())).length,
    [questions, answers]
  );
  const unansweredCount = questions.length - savedCount;

  function setDraft(qid: string, nextDraft: string) {
    setAnswers((prev) => {
      const old = prev[qid] ?? { savedValue: "", draftValue: "", flagged: false, seq: 0, saveState: "idle" as SaveState };
      return {
        ...prev,
        [qid]: { ...old, draftValue: nextDraft },
      };
    });
  }

  function toggleFlag(qid: string) {
    setAnswers((prev) => {
      const old = prev[qid] ?? { savedValue: "", draftValue: "", flagged: false, seq: 0, saveState: "idle" as SaveState };
      return {
        ...prev,
        [qid]: { ...old, flagged: !old.flagged },
      };
    });
  }

  function handleSaveCurrent() {
    const qid = current.id;
    const valueToSave = currentAns.draftValue;

    setAnswers((prev) => {
      const old = prev[qid] ?? { savedValue: "", draftValue: valueToSave, flagged: false, seq: 0, saveState: "idle" as SaveState };
      return {
        ...prev,
        [qid]: {
          ...old,
          savedValue: valueToSave,
          draftValue: valueToSave,
          seq: old.seq + 1,
          saveState: "saving",
        },
      };
    });

    if (timersRef.current[qid]) {
      window.clearTimeout(timersRef.current[qid]);
    }

    timersRef.current[qid] = window.setTimeout(() => {
      setAnswers((prev) => {
        const rec = prev[qid];
        if (!rec) return prev;
        return { ...prev, [qid]: { ...rec, saveState: "saved" } };
      });
    }, 180);
  }

  function formatViStamp(ms: number) {
    const d = new Date(ms);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    const yyyy = d.getFullYear();
    const hh = String(d.getHours()).padStart(2, "0");
    const min = String(d.getMinutes()).padStart(2, "0");
    return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
  }

  function handleSubmit() {
    const endWall = Date.now();
    const startWall = startWallRef.current || endWall;
    const savedMap = Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, v.savedValue]));

    let answeredCount = 0;
    let correctCount = 0;
    for (const q of questions) {
      const val = (savedMap[q.id] ?? "").trim();
      if (val !== "") {
        answeredCount++;
        if (q.kind === "choice" && val === q.correctOptionId) correctCount++;
        if (q.kind === "number" && Number(val) === q.correctNumber) correctCount++;
      }
    }
    const score = questions.length > 0 ? Math.round((correctCount / questions.length) * 1000) / 100 : 0;
    const durationUsedMin = Math.max(1, Math.round((endWall - startWall) / 60000));

    const payload = {
      mode,
      title,
      submittedAt: formatViStamp(endWall),
      answers: savedMap,
      questionIds: questions.map((q) => q.id),
    };

    try {
      sessionStorage.setItem(`chii-result-${targetId}`, JSON.stringify(payload));
      if (mode === "exam") {
        sessionStorage.setItem(
          `chii-attempt-${targetId}`,
          JSON.stringify({
            attemptId: targetId,
            startedAt: formatViStamp(startWall),
            submittedAt: formatViStamp(endWall),
            durationUsedMin,
            answeredCount,
            correctCount,
            totalQuestions: questions.length,
            score,
            passed: score >= (room?.passScore ?? 5.0),
            released: room?.resultPolicy === "IMMEDIATE",
          })
        );
      }
    } catch {
      // ignore storage errors
    }

    if (mode === "exam") {
      router.push(`/student/rooms/${targetId}?tab=result`);
    } else {
      router.push(`/student/practice/${targetId}/result?subject=${subjectId}`);
    }
  }

  const saveLabel = hasUnsavedChange
    ? "Chưa lưu đáp án"
    : currentAns.saveState === "saving"
      ? "Đang lưu..."
      : currentAns.savedValue.trim()
        ? "Đã lưu"
        : "Chưa làm";

  const saveClass = hasUnsavedChange
    ? styles.saveUnsaved
    : currentAns.saveState === "saving"
      ? styles.saveSaving
      : currentAns.savedValue.trim()
        ? styles.saveSaved
        : styles.saveIdle;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <h1 className={styles.examTitle}>{title}</h1>

          <div className={styles.statusGroup}>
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
            Mất kết nối mạng — bài thi <strong>không bị nộp sớm</strong>. Vui lòng kiểm tra lại đường truyền.
          </span>
        </div>
      )}

      <div className={styles.layout}>
        <section className={`${styles.questionCard} animate-pop`} key={current.id}>
          <div className={styles.qHeader}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className={styles.qBadge}>
                Câu {index + 1} / {questions.length}
              </span>
              {mode === "practice" && (
                <span
                  className="cute-badge"
                  style={{
                    fontSize: "0.9rem",
                    padding: "5px 12px",
                    background:
                      current.level === "EASY"
                        ? "var(--mint-soft)"
                        : current.level === "MEDIUM"
                          ? "var(--yellow-soft)"
                          : "var(--danger-soft)",
                    color:
                      current.level === "EASY"
                        ? "var(--mint-dark)"
                        : current.level === "MEDIUM"
                          ? "#7c5905"
                          : "#b93b4b",
                    borderColor:
                      current.level === "EASY"
                        ? "#9ee2c2"
                        : current.level === "MEDIUM"
                          ? "#f0be38"
                          : "#f4b6be",
                  }}
                >
                  {LEVEL_LABELS[current.level]}
                </span>
              )}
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
                const selected = currentAns.draftValue === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    onClick={() => setDraft(current.id, opt.id)}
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
                value={currentAns.draftValue}
                onChange={(e) => setDraft(current.id, e.target.value)}
                placeholder="Nhập đáp án số..."
                className={styles.numberInput}
              />
              {current.unit && (
                <span style={{ fontWeight: 700, fontSize: "1.05rem", color: "var(--ink)" }}>{current.unit}</span>
              )}
            </div>
          )}

          <div className={styles.qFooter}>
            <button
              type="button"
              onClick={() => toggleFlag(current.id)}
              className={`${styles.flagBtn} ${currentAns.flagged ? styles.flagBtnActive : ""}`}
            >
              {currentAns.flagged ? "★ Đã đánh dấu" : "☆ Đánh dấu xem lại"}
            </button>

            <button
              type="button"
              className="cute-btn cute-btn-blue"
              onClick={handleSaveCurrent}
              disabled={!hasUnsavedChange && currentAns.saveState === "saved"}
            >
              {currentAns.saveState === "saving" ? "Đang lưu..." : "Lưu đáp án"}
            </button>

            <div className={styles.navBtns}>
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
                className="cute-btn cute-btn-soft"
                disabled={index === questions.length - 1}
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Câu sau →
              </button>
            </div>
          </div>
        </section>

        <aside className={styles.sidebar} aria-label="Danh sách câu hỏi">
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.14rem", fontWeight: 800 }}>Danh sách câu</h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.94rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                Đã lưu {savedCount}/{questions.length} câu
              </p>
            </div>
            {mode === "exam" ? <ChiiBear size={48} mood="study" /> : <HachiCat size={48} />}
          </div>

          <div className={styles.paletteGrid}>
            {questions.map((q, qi) => {
              const rec = answers[q.id];
              const isSaved = Boolean(rec?.savedValue.trim());
              const isFlagged = Boolean(rec?.flagged);
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIndex(qi)}
                  className={[
                    styles.paletteBtn,
                    qi === index ? styles.paletteActive : "",
                    isFlagged ? styles.paletteFlagged : isSaved ? styles.paletteSaved : "",
                  ].join(" ")}
                  aria-label={`Đi tới câu ${qi + 1}`}
                >
                  {qi + 1}
                </button>
              );
            })}
          </div>

          <div className={styles.legend}>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} /> Chưa làm
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "#2f96cc", borderColor: "#1e78a8" }} /> Đã lưu
            </span>
            <span className={styles.legendItem}>
              <span className={styles.legendDot} style={{ background: "var(--yellow-soft)", borderColor: "#f0be38" }} /> Đánh dấu
            </span>
          </div>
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
            <ChiiBear size={78} mood={unansweredCount > 0 ? "worried" : "cheer"} />
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800 }}>Xác nhận nộp bài?</h2>
            <p style={{ margin: 0, color: "var(--ink)", fontWeight: 600, fontSize: "1.02rem" }}>
              {unansweredCount > 0
                ? `Bạn còn ${unansweredCount} câu chưa lưu đáp án. Sau khi nộp sẽ không thể sửa lại bài làm.`
                : `Tuyệt vời! Bạn đã lưu đủ ${questions.length}/${questions.length} câu.`}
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

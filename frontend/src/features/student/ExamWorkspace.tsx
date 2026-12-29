"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import { isElectronRuntime, MSG, sendExamRequest } from "@/lib/examClient";
import { getAttemptTimerState, useRoomsRealtime } from "@/lib/roomApi";
import { LEVEL_LABELS, PRACTICE_SUBJECTS, SAMPLE_EXAM_QUESTIONS, STUDENT_ROOMS } from "./data";
import styles from "./exam.module.css";

type SaveState = "idle" | "saving" | "saved" | "retry";

type AnswerRecord = {
  /** Committed option IDs (sorted) or numeric string */
  savedIds: string[];
  draftIds: string[];
  numericDraft: string;
  numericSaved: string;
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

export function ExamWorkspace({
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

  // Đồng hồ đếm ngược đồng bộ theo giờ máy chủ (FR-30 / NFR-06):
  // dùng monotonic clock (performance.now) + hiệu chỉnh serverNow từ gateway PING/PONG
  // để chỉnh giờ máy cục bộ không làm sai đồng hồ thi.
  const durationSec = mode === "exam" ? (room?.durationMin ?? 30) * 60 : 15 * 60;
  const startMonoRef = useRef<number | null>(null);
  const startWallRef = useRef<number>(0);
  const syncRemainingMsRef = useRef<number>(durationSec * 1000);
  const serverOffsetMsRef = useRef<number>(0);
  const [remainingSec, setRemainingSec] = useState(durationSec);
  const [clockSynced, setClockSynced] = useState(false);
  const [roomPaused, setRoomPaused] = useState(false);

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

  // Lắng nghe trạng thái kết nối Gateway từ Electron
  useEffect(() => {
    if (!isElectronRuntime() || !window.examAPI) return;
    return window.examAPI.onPush(({ payload }) => {
      const p = (payload ?? {}) as { kind?: string; serverNow?: number };
      if (p.kind === "CONNECTION_DOWN") setOnline(false);
      else if (p.kind === "CONNECTION_UP") setOnline(true);
      if (typeof p.serverNow === "number") {
        serverOffsetMsRef.current = p.serverNow - Date.now();
        setClockSynced(true);
      }
    });
  }, []);

  // Lấy serverNow ban đầu qua PING nếu đang chạy trong Electron
  useEffect(() => {
    if (!isElectronRuntime()) return;
    const t0 = performance.now();
    void sendExamRequest<{ serverNow?: number }>(MSG.PING, {}).then((res) => {
      if (res.ok && typeof res.data?.serverNow === "number") {
        const rtt = performance.now() - t0;
        serverOffsetMsRef.current = res.data.serverNow + rtt / 2 - Date.now();
        setClockSynced(true);
      }
    });
  }, []);

  // Đồng bộ đồng hồ & trạng thái phòng (PAUSED / FINISHED / CLOSED) từ Backend
  const syncAttemptTimer = useCallback(async () => {
    if (mode !== "exam" || !isElectronRuntime()) return;
    const t0 = performance.now();
    try {
      const snap = await getAttemptTimerState(targetId);
      const rtt = performance.now() - t0;
      const serverNowEst = snap.serverNow + rtt / 2;
      serverOffsetMsRef.current = serverNowEst - Date.now();
      setClockSynced(true);

      if (snap.roomStatus === "PAUSED") {
        setRoomPaused(true);
        const frozenSec = Math.max(0, snap.remainingSeconds);
        syncRemainingMsRef.current = frozenSec * 1000;
        startMonoRef.current = performance.now();
        setRemainingSec(frozenSec);
        return;
      }

      if (snap.roomStatus === "FINISHED" || snap.roomStatus === "CLOSED" || snap.attemptStatus === "SUBMITTED" || snap.attemptStatus === "AUTO_SUBMITTED") {
        router.replace(`/student/rooms/${targetId}?tab=result`);
        return;
      }

      setRoomPaused(false);
      const remMs =
        typeof snap.endsAt === "number"
          ? Math.max(0, snap.endsAt - serverNowEst)
          : Math.max(0, snap.remainingSeconds * 1000);
      syncRemainingMsRef.current = remMs;
      startMonoRef.current = performance.now();
      setRemainingSec(remMs / 1000);
    } catch {
      // ignore transient sync error while offline
    }
  }, [mode, router, targetId]);

  useEffect(() => {
    void syncAttemptTimer();
  }, [syncAttemptTimer]);

  useRoomsRealtime(() => {
    void syncAttemptTimer();
  }, mode === "exam", targetId);

  useEffect(() => {
    startMonoRef.current = performance.now();
    startWallRef.current = Date.now() + serverOffsetMsRef.current;
    syncRemainingMsRef.current = durationSec * 1000;
    const id = window.setInterval(() => {
      if (roomPaused || startMonoRef.current === null) return;
      const elapsedMs = performance.now() - startMonoRef.current;
      const left = Math.max(0, (syncRemainingMsRef.current - elapsedMs) / 1000);
      setRemainingSec(left);
    }, 250);
    return () => window.clearInterval(id);
  }, [durationSec, roomPaused]);

  useEffect(() => {
    const timers = timersRef.current;
    return () => {
      Object.values(timers).forEach((t) => window.clearTimeout(t));
    };
  }, []);

  const current = questions[index];
  const emptyRec = (): AnswerRecord => ({
    savedIds: [],
    draftIds: [],
    numericDraft: "",
    numericSaved: "",
    flagged: false,
    seq: 0,
    saveState: "idle",
  });

  const currentAns: AnswerRecord = answers[current.id] ?? emptyRec();
  const isMulti = current.questionType === "MULTIPLE_CHOICE";

  const hasUnsavedChange = useMemo(() => {
    if (current.kind === "number") return currentAns.numericDraft !== currentAns.numericSaved;
    if (currentAns.draftIds.length !== currentAns.savedIds.length) return true;
    const savedSet = new Set(currentAns.savedIds);
    return currentAns.draftIds.some((id) => !savedSet.has(id));
  }, [current.kind, currentAns]);

  const setDraft = useCallback((qid: string, nextIds: string[], nextNum: string) => {
    setAnswers((prev) => {
      const old = prev[qid] ?? emptyRec();
      return {
        ...prev,
        [qid]: {
          ...old,
          draftIds: nextIds,
          numericDraft: nextNum,
        },
      };
    });
  }, []);

  const commitSave = useCallback((qid: string, nextIds: string[], nextNum: string) => {
    setAnswers((prev) => {
      const old = prev[qid] ?? emptyRec();
      return {
        ...prev,
        [qid]: {
          ...old,
          draftIds: nextIds,
          numericDraft: nextNum,
          seq: old.seq + 1,
          saveState: online ? "saving" : "retry",
        },
      };
    });

    if (timersRef.current[qid]) {
      window.clearTimeout(timersRef.current[qid]);
    }
    if (!online) return;

    // Khi nối CV-26 (EXAM_SAVE_ANSWER), thay timeout này bằng sendExamRequest với seq mới nhất
    timersRef.current[qid] = window.setTimeout(() => {
      setAnswers((prev) => {
        const rec = prev[qid];
        if (!rec) return prev;
        return {
          ...prev,
          [qid]: {
            ...rec,
            savedIds: rec.draftIds,
            numericSaved: rec.numericDraft,
            saveState: "saved",
          },
        };
      });
    }, 140);
  }, [online]);

  const handleSaveCurrent = useCallback(() => {
    commitSave(current.id, currentAns.draftIds, currentAns.numericDraft);
  }, [commitSave, current.id, currentAns.draftIds, currentAns.numericDraft]);

  // Tự động thử lưu lại các câu đã bấm "Lưu đáp án" nhưng bị mất mạng (retry) khi có mạng trở lại (FR-31)
  useEffect(() => {
    if (!online) return;
    for (const q of questions) {
      const rec = answers[q.id];
      if (rec?.saveState === "retry") {
        commitSave(q.id, rec.draftIds, rec.numericDraft);
      }
    }
  }, [online, questions, answers, commitSave]);

  const selectOption = useCallback(
    (optionId: string) => {
      const qid = current.id;
      const old = answers[qid] ?? emptyRec();
      let nextIds: string[];
      if (isMulti) {
        nextIds = old.draftIds.includes(optionId)
          ? old.draftIds.filter((x) => x !== optionId)
          : [...old.draftIds, optionId];
      } else {
        // Bấm lại phương án đang chọn để bỏ chọn (để trống)
        nextIds = old.draftIds.includes(optionId) ? [] : [optionId];
      }
      setDraft(qid, nextIds, old.numericDraft);
    },
    [current.id, answers, isMulti, setDraft]
  );

  const toggleFlag = useCallback((qid: string) => {
    setAnswers((prev) => {
      const old = prev[qid] ?? emptyRec();
      return { ...prev, [qid]: { ...old, flagged: !old.flagged } };
    });
  }, []);

  // Phím tắt làm bài (Mục 9 đặc tả): mũi tên chuyển câu, phím 1-6 chọn đáp án, F gắn cờ
  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (confirmOpen) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;

      if (e.key === "ArrowLeft" || e.key === "ArrowUp") {
        e.preventDefault();
        setIndex((i) => Math.max(0, i - 1));
      } else if (e.key === "ArrowRight" || e.key === "ArrowDown") {
        e.preventDefault();
        setIndex((i) => Math.min(questions.length - 1, i + 1));
      } else if (e.key >= "1" && e.key <= "6" && current.kind === "choice" && current.options) {
        const opt = current.options[Number(e.key) - 1];
        if (opt) {
          e.preventDefault();
          selectOption(opt.id);
        }
      } else if (e.key === "f" || e.key === "F") {
        e.preventDefault();
        toggleFlag(current.id);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen, questions.length, current, selectOption, toggleFlag]);

  const savedCount = useMemo(
    () =>
      questions.filter((q) => {
        const rec = answers[q.id];
        return Boolean(rec && (rec.savedIds.length > 0 || rec.numericSaved.trim() !== ""));
      }).length,
    [questions, answers]
  );
  const unsavedRetryCount = useMemo(
    () => questions.filter((q) => answers[q.id]?.saveState === "retry" || answers[q.id]?.saveState === "saving").length,
    [questions, answers]
  );
  const unansweredCount = questions.length - savedCount;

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
    const endWall = Date.now() + serverOffsetMsRef.current;
    const startWall = startWallRef.current || endWall;
    const savedMap = Object.fromEntries(
      Object.entries(answers).map(([k, v]) => [k, v.savedIds[0] ?? v.numericSaved])
    );

    let answeredCount = 0;
    let correctCount = 0;
    for (const q of questions) {
      const rec = answers[q.id];
      if (!rec) continue;
      if (q.kind === "choice" && rec.savedIds.length > 0) {
        answeredCount++;
        if (rec.savedIds.length === 1 && rec.savedIds[0] === q.correctOptionId) correctCount++;
      } else if (q.kind === "number" && rec.numericSaved.trim() !== "") {
        answeredCount++;
        if (Number(rec.numericSaved) === q.correctNumber) correctCount++;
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
    : currentAns.saveState === "retry"
      ? "Lưu thất bại, đang thử lại"
      : currentAns.saveState === "saving"
        ? "Đang lưu..."
        : currentAns.savedIds.length > 0 || currentAns.numericSaved.trim()
          ? "Đã lưu"
          : "Chưa làm";

  const saveClass = hasUnsavedChange
    ? styles.saveUnsaved
    : currentAns.saveState === "retry"
      ? styles.saveUnsaved
      : currentAns.saveState === "saving"
        ? styles.saveSaving
        : currentAns.savedIds.length > 0 || currentAns.numericSaved.trim()
          ? styles.saveSaved
          : styles.saveIdle;

  const isUrgent1Min = remainingSec <= 60;
  const isWarn5Min = remainingSec <= 300;

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <h1 className={styles.examTitle}>{title}</h1>

          <div className={styles.statusGroup}>
            <div
              className={`${styles.timerPill} ${isWarn5Min ? styles.timerUrgent : ""}`}
              aria-live="polite"
              title={clockSynced ? "Đã đồng bộ giờ máy chủ" : "Đang dùng bộ đếm nội bộ"}
            >
              <span>⏱</span>
              <span>{formatClock(remainingSec)}</span>
              {isUrgent1Min && <span style={{ fontSize: "0.78rem", marginLeft: 4 }}>(&lt; 1 phút!)</span>}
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
            Mất kết nối — đang thử lại. Bạn vẫn có thể chọn đáp án, hệ thống sẽ tự gửi khi có mạng lại.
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
              {isMulti && (
                <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                  Chọn tất cả đáp án đúng
                </span>
              )}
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
            <div
              className={styles.options}
              role={isMulti ? "group" : "radiogroup"}
              aria-label={`Phương án câu ${index + 1}`}
            >
              {current.options.map((opt) => {
                const selected = currentAns.draftIds.includes(opt.id);
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role={isMulti ? "checkbox" : "radio"}
                    aria-checked={selected}
                    onClick={() => selectOption(opt.id)}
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
                value={currentAns.numericDraft}
                onChange={(e) => setDraft(current.id, [], e.target.value)}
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
              title="Phím tắt: F"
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
                title="Phím tắt: ←"
              >
                ← Câu trước
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={index === questions.length - 1}
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
                title="Phím tắt: →"
              >
                Câu sau →
              </button>
            </div>
          </div>

          <p style={{ margin: "4px 0 0", fontSize: "0.82rem", color: "var(--ink-muted)", fontWeight: 600 }}>
            Phím tắt: ← / → chuyển câu · 1–6 chọn phương án · F đánh dấu xem lại
          </p>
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
              const isSaved = Boolean(rec && (rec.savedIds.length > 0 || rec.numericSaved.trim() !== ""));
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

      {roomPaused && (
        <div
          className={styles.backdrop}
          role="dialog"
          aria-modal="true"
          aria-label="Phòng thi đang tạm dừng"
        >
          <div className={`${styles.modal} animate-pop`}>
            <ChiiBear size={78} mood="sleepy" />
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 900, color: "#a85200" }}>
              Phòng thi đang tạm dừng
            </h2>
            <p style={{ margin: 0, color: "var(--ink)", fontWeight: 700, fontSize: "1rem", lineHeight: 1.5 }}>
              Giảng viên đã tạm dừng ca thi. Đồng hồ của bạn đã dừng ở{" "}
              <strong>{formatClock(remainingSec)}</strong> và thao tác làm bài được khóa tạm thời.
            </p>
            <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 600, fontSize: "0.9rem" }}>
              Hệ thống sẽ tự mở lại ngay khi giảng viên tiếp tục phòng thi.
            </p>
          </div>
        </div>
      )}

      {confirmOpen && !roomPaused && (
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
              {unsavedRetryCount > 0
                ? `Cảnh báo: còn ${unsavedRetryCount} câu chưa lưu xong lên máy chủ! `
                : ""}
              {unansweredCount > 0
                ? `Bạn còn ${unansweredCount} câu chưa trả lời. Sau khi nộp sẽ không thể sửa lại bài làm.`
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

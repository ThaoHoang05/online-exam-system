"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import { isElectronRuntime } from "@/lib/examClient";
import {
  getAttemptTimerState,
  getRoomDetail,
  saveAttemptAnswer,
  startOrResumeAttempt,
  submitExamAttempt,
  useRoomsRealtime,
  type AttemptTimerSnapshot,
  type ExamPaperQuestion,
} from "@/lib/roomApi";
import type { QuestionBlock } from "./data";
import { OptionText, QuestionBlocks } from "./QuestionBlocks";
import cardStyles from "./cards.module.css";
import styles from "./exam.module.css";

const RETRY_MS = 3000;

type SaveState = "idle" | "saving" | "saved" | "failed";

type AnswerRecord = {
  savedIds: string[];
  flagged: boolean;
  seq: number;
  state: SaveState;
};

const EMPTY_ANS: AnswerRecord = { savedIds: [], flagged: false, seq: 0, state: "idle" };
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(s / 60)).padStart(2, "0");
  const ss = String(s % 60).padStart(2, "0");
  return `${mm}:${ss}`;
}

export function ExamWorkspace({
  targetId,
}: {
  mode: "exam" | "practice";
  targetId: string;
}) {
  const router = useRouter();
  const roomId = targetId;

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [roomTitle, setRoomTitle] = useState("Phòng thi trực tuyến");
  const [attemptId, setAttemptId] = useState<string | null>(null);
  const [questions, setQuestions] = useState<ExamPaperQuestion[]>([]);
  const [roomPaused, setRoomPaused] = useState(false);
  const [online, setOnline] = useState(true);

  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, AnswerRecord>>({});
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const latestRef = useRef(answers);

  const [confirmOpen, setConfirmOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // Đồng hồ đếm ngược đơn điệu theo server snapshot (H7: dùng getServerTime thay vì PING bị chặn)
  const syncRemainingMsRef = useRef(0);
  const syncMonoRef = useRef<number | null>(null);
  const [remainingSec, setRemainingSec] = useState(0);

  const applyTimerSnapshot = useCallback(
    (snap: AttemptTimerSnapshot, localServerNowFallback?: number | null) => {
      const serverNowEst = localServerNowFallback ?? snap.serverNow;

      if (snap.attemptStatus === "SUBMITTED" || snap.attemptStatus === "AUTO_SUBMITTED") {
        router.replace(`/student/rooms/${roomId}?tab=result`);
        return;
      }

      if (snap.roomStatus === "FINISHED" || snap.roomStatus === "CLOSED") {
        router.replace(`/student/rooms/${roomId}?tab=result`);
        return;
      }

      if (snap.roomStatus === "PAUSED") {
        setRoomPaused(true);
        const frozen = Math.max(0, snap.remainingSeconds);
        syncRemainingMsRef.current = frozen * 1000;
        syncMonoRef.current = performance.now();
        setRemainingSec(frozen);
        return;
      }

      setRoomPaused(false);
      const remMs =
        typeof snap.endsAt === "number"
          ? Math.max(0, snap.endsAt - serverNowEst)
          : Math.max(0, snap.remainingSeconds * 1000);
      syncRemainingMsRef.current = remMs;
      syncMonoRef.current = performance.now();
      setRemainingSec(remMs / 1000);
    },
    [roomId, router]
  );

  // Tải đề & khởi tạo / khôi phục bài thi thật từ Backend (H1)
  useEffect(() => {
    let alive = true;
    async function init() {
      setLoading(true);
      setError(null);
      try {
        const [snap, detail] = await Promise.all([
          startOrResumeAttempt(roomId),
          getRoomDetail(roomId).catch(() => null),
        ]);
        if (!alive) return;

        if (detail?.title) setRoomTitle(detail.title);
        setAttemptId(snap.attemptId);
        setQuestions(Array.isArray(snap.paperQuestions) ? snap.paperQuestions : []);

        const initialAnswers: Record<string, AnswerRecord> = {};
        if (Array.isArray(snap.savedAnswers)) {
          for (const s of snap.savedAnswers) {
            initialAnswers[s.questionId] = {
              savedIds: [...(s.answerValue?.optionIds ?? [])].sort(),
              flagged: Boolean(s.flagged),
              seq: Number(s.seq) || 0,
              state: "saved",
            };
          }
        }
        latestRef.current = initialAnswers;
        setAnswers(initialAnswers);

        const gwServerTime =
          isElectronRuntime() && window.examAPI?.getServerTime
            ? await window.examAPI.getServerTime().catch(() => null)
            : null;
        if (!alive) return;
        applyTimerSnapshot(snap, gwServerTime);
      } catch (e) {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "Không thể tải bài thi từ máy chủ.");
      } finally {
        if (alive) setLoading(false);
      }
    }
    void init();
    return () => {
      alive = false;
    };
  }, [applyTimerSnapshot, roomId]);

  // Đồng bộ định kỳ / push NOTICE khi phòng đổi trạng thái (PAUSED / RUNNING / FINISHED / CLOSED)
  const syncState = useCallback(async () => {
    if (!attemptId) return;
    try {
      const snap = await getAttemptTimerState(roomId);
      const gwServerTime =
        isElectronRuntime() && window.examAPI?.getServerTime
          ? await window.examAPI.getServerTime().catch(() => null)
          : null;
      applyTimerSnapshot(snap, gwServerTime);
    } catch {
      // ignore transient network error
    }
  }, [applyTimerSnapshot, attemptId, roomId]);

  useRoomsRealtime(() => {
    void syncState();
  }, Boolean(attemptId), roomId);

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
    if (!isElectronRuntime() || !window.examAPI) return;
    return window.examAPI.onPush(({ payload }) => {
      const p = (payload ?? {}) as { kind?: string };
      if (p.kind === "CONNECTION_DOWN") setOnline(false);
      else if (p.kind === "CONNECTION_UP") {
        setOnline(true);
        void syncState();
      }
    });
  }, [syncState]);

  useEffect(() => {
    const id = window.setInterval(() => {
      if (roomPaused || syncMonoRef.current === null) return;
      const elapsedMs = performance.now() - syncMonoRef.current;
      const left = Math.max(0, (syncRemainingMsRef.current - elapsedMs) / 1000);
      setRemainingSec(left);
    }, 250);
    return () => window.clearInterval(id);
  }, [roomPaused]);

  const updateAnswer = useCallback((qid: string, next: AnswerRecord) => {
    latestRef.current = { ...latestRef.current, [qid]: next };
    setAnswers(latestRef.current);
  }, []);

  const sendSave = useCallback(
    async (qid: string) => {
      if (!attemptId) return;
      const cur = latestRef.current[qid];
      if (!cur) return;
      const sent: AnswerRecord = { ...cur, state: "saving" };
      updateAnswer(qid, sent);
      try {
        await saveAttemptAnswer({
          attemptId,
          questionId: qid,
          answerValue: { optionIds: sent.savedIds },
          flagged: sent.flagged,
          seq: sent.seq,
        });
        if (latestRef.current[qid]?.seq === sent.seq) {
          updateAnswer(qid, { ...sent, state: "saved" });
        }
      } catch {
        if (latestRef.current[qid]?.seq === sent.seq) {
          updateAnswer(qid, { ...sent, state: "failed" });
        }
      }
    },
    [attemptId, updateAnswer]
  );

  // Tự gửi lại các lần lưu bị lỗi mỗi 3 giây khi mạng trở lại
  useEffect(() => {
    const id = window.setInterval(() => {
      if (roomPaused || !online) return;
      for (const [qid, rec] of Object.entries(latestRef.current)) {
        if (rec.state === "failed") void sendSave(qid);
      }
    }, RETRY_MS);
    return () => window.clearInterval(id);
  }, [online, roomPaused, sendSave]);

  const handleSaveCurrent = useCallback(() => {
    const q = questions[index];
    if (!q || roomPaused) return;
    const prev = latestRef.current[q.id] ?? EMPTY_ANS;
    const chosen = drafts[q.id] !== undefined ? [...drafts[q.id]].sort() : prev.savedIds;
    const next: AnswerRecord = {
      savedIds: chosen,
      flagged: prev.flagged,
      seq: prev.seq + 1,
      state: "saving",
    };
    updateAnswer(q.id, next);
    setDrafts((prevDrafts) => {
      const copy = { ...prevDrafts };
      delete copy[q.id];
      return copy;
    });
    void sendSave(q.id);
  }, [drafts, index, questions, roomPaused, sendSave, updateAnswer]);

  const handleToggleFlag = useCallback(() => {
    const q = questions[index];
    if (!q || roomPaused) return;
    const prev = latestRef.current[q.id] ?? EMPTY_ANS;
    const next: AnswerRecord = {
      ...prev,
      flagged: !prev.flagged,
      seq: prev.seq + 1,
      state: "saving",
    };
    updateAnswer(q.id, next);
    void sendSave(q.id);
  }, [index, questions, roomPaused, sendSave, updateAnswer]);

  const handleSubmit = useCallback(async () => {
    if (!attemptId || submitting || roomPaused) return;
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitExamAttempt(attemptId);
      router.replace(`/student/rooms/${roomId}?tab=result`);
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : "Không thể nộp bài, vui lòng thử lại.");
    } finally {
      setSubmitting(false);
    }
  }, [attemptId, roomId, roomPaused, router, submitting]);

  const unsavedDraftCount = useMemo(() => {
    let cnt = 0;
    for (const q of questions) {
      const d = drafts[q.id];
      if (d === undefined) continue;
      const saved = answers[q.id]?.savedIds ?? [];
      if (!sameSet([...d].sort(), saved)) cnt++;
    }
    return cnt;
  }, [answers, drafts, questions]);

  const failedCount = useMemo(
    () => Object.values(answers).filter((a) => a.state === "failed" || a.state === "saving").length,
    [answers]
  );

  const unansweredCount = useMemo(
    () => questions.filter((q) => (answers[q.id]?.savedIds.length ?? 0) === 0).length,
    [answers, questions]
  );

  if (loading) return <PageLoading />;

  if (error || !attemptId || questions.length === 0) {
    return (
      <div className={cardStyles.emptyState} role="alert">
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>{error || "Đề thi chưa sẵn sàng hoặc phòng chưa mở."}</h2>
        <Link href={`/student/rooms/${roomId}`} className="cute-btn cute-btn-blue">
          ← Quay lại phòng thi
        </Link>
      </div>
    );
  }

  const current = questions[index];
  const curAns = answers[current.id] ?? EMPTY_ANS;
  const isMulti = current.questionType === "MULTIPLE_CHOICE";
  const displayedSelected = drafts[current.id] !== undefined ? drafts[current.id] : curAns.savedIds;
  const hasUnsavedChange = !sameSet([...displayedSelected].sort(), curAns.savedIds);
  const timerUrgent = remainingSec <= 120;

  function toggleOption(optionId: string) {
    if (roomPaused) return;
    setDrafts((prev) => {
      const cur = prev[current.id] !== undefined ? prev[current.id] : curAns.savedIds;
      const next = isMulti
        ? cur.includes(optionId)
          ? cur.filter((id) => id !== optionId)
          : [...cur, optionId]
        : [optionId];
      return { ...prev, [current.id]: next };
    });
  }

  return (
    <div className={styles.page}>
      {!online && (
        <div className={styles.offlineBanner} role="alert">
          ⚠ Mất kết nối tới máy chủ — đáp án đã chọn vẫn giữ trên máy và sẽ tự gửi lại khi có mạng.
        </div>
      )}

      <header className={styles.topBar}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <HachiCat size={36} />
          <h1 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>{roomTitle}</h1>
        </div>

        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <div className={`${styles.timer} ${timerUrgent ? styles.timerUrgent : ""}`} aria-label="Thời gian còn lại">
            {roomPaused ? "⏸ " : ""}
            {formatClock(remainingSec)}
          </div>
          <button
            type="button"
            className="cute-btn cute-btn-primary"
            disabled={roomPaused || submitting}
            onClick={() => {
              setSubmitError(null);
              setConfirmOpen(true);
            }}
          >
            Nộp bài
          </button>
        </div>
      </header>

      <div className={styles.workspace}>
        <main className={styles.questionCard}>
          <div className={styles.qHeader}>
            <div style={{ fontWeight: 900, fontSize: "1.08rem" }}>
              Câu {index + 1} / {questions.length}
            </div>
            <div style={{ fontSize: "0.88rem", fontWeight: 800 }}>
              {hasUnsavedChange ? (
                <span style={{ color: "#a85200" }}>● Chưa bấm Lưu đáp án</span>
              ) : curAns.state === "saving" ? (
                <span style={{ color: "#1e78a8" }}>Đang lưu...</span>
              ) : curAns.state === "failed" ? (
                <span style={{ color: "#b93b4b" }}>Lỗi lưu — sẽ tự thử lại</span>
              ) : curAns.state === "saved" ? (
                <span style={{ color: "#1d7a52" }}>✓ Đã lưu</span>
              ) : null}
            </div>
          </div>

          <div className={styles.qBody}>
            <QuestionBlocks blocks={current.contentBlocks as QuestionBlock[]} />
          </div>

          <div className={styles.optionsList}>
            {current.options.map((opt) => {
              const selected = displayedSelected.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  disabled={roomPaused}
                  onClick={() => toggleOption(opt.id)}
                  className={`${styles.optionBtn} ${selected ? styles.optionSelected : ""}`}
                >
                  <span className={styles.optLabel}>{opt.label}</span>
                  <span className={styles.optContent}>
                    <OptionText blocks={opt.content as QuestionBlock[]} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className={styles.qFooter}>
            <button
              type="button"
              className={`cute-btn ${curAns.flagged ? "cute-btn-yellow" : "cute-btn-soft"}`}
              disabled={roomPaused}
              onClick={handleToggleFlag}
            >
              {curAns.flagged ? "★ Bỏ đánh dấu" : "☆ Đánh dấu xem lại"}
            </button>

            <button
              type="button"
              className="cute-btn cute-btn-blue"
              disabled={roomPaused || curAns.state === "saving"}
              onClick={handleSaveCurrent}
            >
              {curAns.state === "saving" ? "Đang lưu..." : "Lưu đáp án"}
            </button>

            <div style={{ display: "inline-flex", gap: 8 }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={index <= 0}
                onClick={() => setIndex((i) => Math.max(0, i - 1))}
              >
                ← Câu trước
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={index >= questions.length - 1}
                onClick={() => setIndex((i) => Math.min(questions.length - 1, i + 1))}
              >
                Câu sau →
              </button>
            </div>
          </div>
        </main>

        <aside className={styles.paletteCard} aria-label="Danh sách câu hỏi">
          <h2 style={{ margin: "0 0 12px", fontSize: "1.05rem", fontWeight: 900 }}>Danh sách câu</h2>
          <div className={styles.paletteGrid}>
            {questions.map((q, qi) => {
              const rec = answers[q.id];
              const isSaved = (rec?.savedIds.length ?? 0) > 0;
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
        <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Phòng thi đang tạm dừng">
          <div className={`${styles.modal} animate-pop`}>
            <ChiiBear size={78} mood="sleepy" />
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 900, color: "#a85200" }}>
              Phòng thi đang tạm dừng
            </h2>
            <p style={{ margin: 0, color: "var(--ink)", fontWeight: 700, fontSize: "1rem", lineHeight: 1.5 }}>
              Giảng viên đã tạm dừng ca thi. Đồng hồ của bạn đã dừng ở <strong>{formatClock(remainingSec)}</strong> và thao tác làm bài được khóa tạm thời.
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
            if (e.target === e.currentTarget && !submitting) setConfirmOpen(false);
          }}
        >
          <div className={`${styles.modal} animate-pop`}>
            <ChiiBear size={78} mood={unansweredCount > 0 || unsavedDraftCount > 0 ? "worried" : "cheer"} />
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800 }}>Xác nhận nộp bài?</h2>
            <p style={{ margin: 0, color: "var(--ink)", fontWeight: 600, fontSize: "1.02rem", lineHeight: 1.5 }}>
              {unsavedDraftCount > 0 && (
                <strong style={{ color: "#a85200" }}>
                  ⚠ Bạn còn {unsavedDraftCount} câu đã chọn nhưng chưa bấm &quot;Lưu đáp án&quot;!{" "}
                </strong>
              )}
              {failedCount > 0 && (
                <strong style={{ color: "#b93b4b" }}>
                  Còn {failedCount} câu đang lưu/lỗi mạng!{" "}
                </strong>
              )}
              {unansweredCount > 0
                ? `Bạn còn ${unansweredCount} câu chưa lưu đáp án.`
                : `Bạn đã lưu đủ ${questions.length}/${questions.length} câu.`}
            </p>
            {submitError && <p style={{ margin: 0, color: "#b93b4b", fontWeight: 800 }}>{submitError}</p>}
            <div style={{ display: "flex", gap: 10, marginTop: 8, width: "100%", justifyContent: "center" }}>
              <button type="button" className="cute-btn cute-btn-soft" disabled={submitting} onClick={() => setConfirmOpen(false)}>
                Làm tiếp
              </button>
              <button type="button" className="cute-btn cute-btn-primary" disabled={submitting} onClick={() => void handleSubmit()}>
                {submitting ? "Đang nộp..." : "Nộp bài ngay"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

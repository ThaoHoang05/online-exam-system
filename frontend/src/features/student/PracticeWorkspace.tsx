"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import { PracticeError, savePracticeAnswer, submitPractice, usePracticeAttempt, type PracticeAttempt } from "@/lib/practiceApi";
import { LEVEL_LABELS } from "./data";
import { OptionText, QuestionBlocks } from "./QuestionBlocks";
import cardStyles from "./cards.module.css";
import styles from "./exam.module.css";

const RETRY_MS = 3000;

type Answer = { optionIds: string[]; flagged: boolean; seq: number; state: "saved" | "saving" | "failed" };
const EMPTY: Answer = { optionIds: [], flagged: false, seq: 0, state: "saved" };
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x));

export function PracticeWorkspace({ attemptId }: { attemptId: string }) {
  const router = useRouter();
  const { data: attempt, error } = usePracticeAttempt(attemptId);
  const submitted = attempt?.status === "SUBMITTED";

  useEffect(() => {
    if (submitted) router.replace(`/student/practice/${attemptId}/result`);
  }, [submitted, router, attemptId]);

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
  if (!attempt || submitted) return <PageLoading />;
  return <Workspace key={attemptId} attempt={attempt} />;
}

function Workspace({ attempt }: { attempt: PracticeAttempt }) {
  const router = useRouter();
  const { attemptId, paperQuestions: questions } = attempt;
  const [index, setIndex] = useState(0);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [leaveOpen, setLeaveOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  // seq đếm tiếp từ số server đã nhận: đếm lại từ 1 thì server coi là bản cũ và bỏ qua
  const [answers, setAnswers] = useState<Record<string, Answer>>(() =>
    Object.fromEntries(
      attempt.savedAnswers.map((s) => [
        s.questionId,
        { optionIds: s.answerValue.optionIds, flagged: s.flagged, seq: s.seq, state: "saved" as const },
      ])
    )
  );
  // Lựa chọn chưa bấm "Lưu đáp án": chỉ nằm trên máy, chưa gửi lên server (FR-28)
  const [drafts, setDrafts] = useState<Record<string, string[]>>({});
  const latest = useRef(answers);   // bản mới nhất, để lần lưu trả lời muộn không đè lên lựa chọn sau nó

  const update = useCallback((questionId: string, next: Answer) => {
    latest.current = { ...latest.current, [questionId]: next };
    setAnswers(latest.current);
  }, []);

  const send = useCallback(
    async (questionId: string) => {
      const sent: Answer = { ...latest.current[questionId], state: "saving" };
      update(questionId, sent);
      let state: Answer["state"] = "saved";
      try {
        const { optionIds, flagged, seq } = sent;
        await savePracticeAnswer({ attemptId, questionId, answerValue: { optionIds }, flagged, seq });
      } catch (e) {
        if (e instanceof PracticeError && e.code === "PRACTICE_SUBMITTED") {
          router.replace(`/student/practice/${attemptId}/result`);
          return;
        }
        state = "failed";
      }
      if (latest.current[questionId].seq === sent.seq) update(questionId, { ...sent, state });
    },
    [attemptId, router, update]
  );

  useEffect(() => {
    const id = window.setInterval(() => {
      for (const [questionId, a] of Object.entries(latest.current)) if (a.state === "failed") void send(questionId);
    }, RETRY_MS);
    return () => window.clearInterval(id);
  }, [send]);

  const change = useCallback(
    (questionId: string, patch: (old: Answer) => Partial<Answer>) => {
      const old = latest.current[questionId] ?? EMPTY;
      update(questionId, { ...old, ...patch(old), seq: old.seq + 1 });
      void send(questionId);
    },
    [send, update]
  );

  const current = questions[index];
  const isMulti = current.questionType === "MULTIPLE_CHOICE";
  const answer = answers[current.id] ?? EMPTY;

  const chosen = drafts[current.id] ?? answer.optionIds;
  const isDraft = (questionId: string) =>
    questionId in drafts && !sameSet(drafts[questionId], (answers[questionId] ?? EMPTY).optionIds);

  const pick = useCallback(
    (optionId: string) =>
      setDrafts((prev) => {
        const old = prev[current.id] ?? latest.current[current.id]?.optionIds ?? [];
        if (old.includes(optionId)) return { ...prev, [current.id]: old.filter((x) => x !== optionId) };   // bấm lại để bỏ chọn
        return { ...prev, [current.id]: isMulti ? [...old, optionId] : [optionId] };
      }),
    [current.id, isMulti]
  );
  const saveCurrent = () => change(current.id, () => ({ optionIds: chosen }));
  // Cờ không phải đáp án nên gửi ngay, kèm đáp án đã lưu gần nhất chứ không kèm bản nháp
  const toggleFlag = useCallback(() => change(current.id, ({ flagged }) => ({ flagged: !flagged })), [change, current.id]);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (confirmOpen || leaveOpen || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === "ArrowLeft") setIndex((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight") setIndex((i) => Math.min(questions.length - 1, i + 1));
      else if (/^[1-6]$/.test(e.key)) {
        const option = current.options[Number(e.key) - 1];
        if (option) pick(option.id);
      } else if (e.key.toLowerCase() === "f") toggleFlag();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [confirmOpen, leaveOpen, current, pick, questions.length, toggleFlag]);

  const all = Object.values(answers);
  const answeredCount = all.filter((a) => a.optionIds.length > 0).length;
  const unsavedCount = all.filter((a) => a.state !== "saved").length;
  const draftCount = questions.filter((q) => isDraft(q.id)).length;
  const anyFailed = all.some((a) => a.state === "failed");

  async function handleSubmit() {
    setSubmitting(true);
    setSubmitError(null);
    try {
      await submitPractice(attemptId);
      router.replace(`/student/practice/${attemptId}/result`);
    } catch (e) {
      setSubmitError((e as Error).message);
      setSubmitting(false);
    }
  }

  const [saveLabel, saveClass] = isDraft(current.id)
    ? ["Chưa lưu đáp án", styles.saveUnsaved]
    : answer.state === "failed"
      ? ["Lưu thất bại, đang thử lại", styles.saveUnsaved]
      : answer.state === "saving"
        ? ["Đang lưu...", styles.saveSaving]
        : answer.optionIds.length > 0
          ? ["Đã lưu", styles.saveSaved]
          : ["Chưa làm", styles.saveIdle];

  return (
    <div className={styles.shell}>
      <header className={styles.topbar}>
        <div className={styles.topbarInner}>
          <h1 className={styles.examTitle}>Luyện tập: {attempt.title}</h1>
          <div className={styles.statusGroup}>
            <Link
              href={`/student/practice/subject/${attempt.subjectId}`}
              className="cute-btn cute-btn-soft"
              onClick={(e) => {
                if (draftCount === 0) return;
                e.preventDefault();
                setLeaveOpen(true);
              }}
            >
              Để sau
            </Link>
            <button type="button" className="cute-btn cute-btn-primary" onClick={() => setConfirmOpen(true)}>
              Nộp bài
            </button>
          </div>
        </div>
      </header>

      {anyFailed && (
        <div className={styles.offlineBanner} role="alert">
          <span>Chưa gửi được đáp án, đang thử lại. Bạn vẫn có thể làm tiếp.</span>
        </div>
      )}

      <div className={styles.layout}>
        <section className={`${styles.questionCard} animate-pop`} key={current.id}>
          <div className={styles.qHeader}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <span className={styles.qBadge}>
                Câu {index + 1} / {questions.length}
              </span>
              <span className="cute-badge">{LEVEL_LABELS[current.difficulty]}</span>
              {isMulti && (
                <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                  Chọn tất cả đáp án đúng
                </span>
              )}
            </div>
            <span className={`${styles.saveState} ${saveClass}`} aria-live="polite">
              {saveLabel}
            </span>
          </div>

          <div className={styles.qBody}>
            <QuestionBlocks blocks={current.contentBlocks} />
          </div>

          <div className={styles.options} role={isMulti ? "group" : "radiogroup"} aria-label={`Phương án câu ${index + 1}`}>
            {current.options.map((opt) => {
              const selected = chosen.includes(opt.id);
              return (
                <button
                  key={opt.id}
                  type="button"
                  role={isMulti ? "checkbox" : "radio"}
                  aria-checked={selected}
                  onClick={() => pick(opt.id)}
                  className={`${styles.option} ${selected ? styles.optionSelected : ""}`}
                >
                  <span className={styles.optionKey}>{opt.label}</span>
                  <span>
                    <OptionText blocks={opt.content} />
                  </span>
                </button>
              );
            })}
          </div>

          <div className={styles.qFooter}>
            <button type="button" onClick={toggleFlag} className={`${styles.flagBtn} ${answer.flagged ? styles.flagBtnActive : ""}`} title="Phím tắt: F">
              {answer.flagged ? "★ Đã đánh dấu" : "☆ Đánh dấu xem lại"}
            </button>
            <button type="button" className="cute-btn cute-btn-blue" onClick={saveCurrent} disabled={!isDraft(current.id)}>
              Lưu đáp án
            </button>
            <div className={styles.navBtns}>
              <button type="button" className="cute-btn cute-btn-soft" disabled={index === 0} onClick={() => setIndex(index - 1)}>
                ← Câu trước
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={index === questions.length - 1}
                onClick={() => setIndex(index + 1)}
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
                Đã lưu {answeredCount}/{questions.length} câu
              </p>
            </div>
            <HachiCat size={48} />
          </div>
          <div className={styles.paletteGrid}>
            {questions.map((q, i) => {
              const a = answers[q.id] ?? EMPTY;
              const look = a.flagged ? styles.paletteFlagged : a.optionIds.length > 0 ? styles.paletteSaved : "";
              return (
                <button
                  key={q.id}
                  type="button"
                  onClick={() => setIndex(i)}
                  className={`${styles.paletteBtn} ${i === index ? styles.paletteActive : ""} ${look}`}
                  style={isDraft(q.id) ? { borderStyle: "dashed", borderColor: "#d9822b" } : undefined}
                  aria-label={`Đi tới câu ${i + 1}${a.optionIds.length > 0 ? ", đã lưu" : ""}${isDraft(q.id) ? ", có lựa chọn chưa lưu" : ""}${a.flagged ? ", đã đánh dấu" : ""}`}
                >
                  {i + 1}
                </button>
              );
            })}
          </div>
        </aside>
      </div>

      {leaveOpen && (
        <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Rời bài luyện tập">
          <div className={`${styles.modal} animate-pop`}>
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800 }}>Rời bài luyện tập?</h2>
            <p style={{ margin: 0, fontWeight: 600 }}>
              Còn {draftCount} câu có lựa chọn chưa bấm &quot;Lưu đáp án&quot;. Rời đi sẽ mất lựa chọn ở các câu đó.
            </p>
            <div style={{ display: "flex", gap: 10, marginTop: 8, justifyContent: "center" }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setLeaveOpen(false)}>
                Ở lại
              </button>
              <Link href={`/student/practice/subject/${attempt.subjectId}`} className="cute-btn cute-btn-primary">
                Vẫn rời đi
              </Link>
            </div>
          </div>
        </div>
      )}

      {confirmOpen && (
        <div className={styles.backdrop} role="dialog" aria-modal="true" aria-label="Xác nhận nộp bài">
          <div className={`${styles.modal} animate-pop`}>
            <h2 style={{ margin: 0, fontSize: "1.4rem", fontWeight: 800 }}>Nộp bài luyện tập?</h2>
            <p style={{ margin: 0, fontWeight: 600 }} aria-live="polite">
              {unsavedCount > 0
                ? `Đang chờ lưu ${unsavedCount} câu, lưu xong mới nộp được.`
                : answeredCount < questions.length
                  ? `Bạn còn ${questions.length - answeredCount} câu chưa có đáp án đã lưu.`
                  : "Bạn đã làm đủ các câu."}
            </p>
            {draftCount > 0 && (
              <p role="alert" style={{ margin: 0, fontWeight: 700, color: "#b93b4b" }}>
                Cảnh báo: {draftCount} câu có lựa chọn chưa bấm &quot;Lưu đáp án&quot; sẽ không được tính.
              </p>
            )}
            {submitError && (
              <p role="alert" style={{ margin: 0, fontWeight: 700, color: "#b93b4b" }}>
                {submitError}
              </p>
            )}
            <div style={{ display: "flex", gap: 10, marginTop: 8, justifyContent: "center" }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setConfirmOpen(false)}>
                Làm tiếp
              </button>
              <button type="button" className="cute-btn cute-btn-primary" disabled={submitting || unsavedCount > 0} onClick={handleSubmit}>
                {submitting ? "Đang nộp..." : "Nộp bài ngay"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

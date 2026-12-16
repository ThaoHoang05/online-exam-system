"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ChiiBear } from "@/components/mascot/ChiikawaMascots";
import { ChiiDropdown, type DropdownOption } from "@/features/student-chii/ChiiDropdown";
import { LEVEL_LABELS, type DifficultyLevel, type QuestionBlock } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import examStyles from "@/features/student-chii/chii-exam.module.css";
import styles from "./teacher.module.css";
import {
  loadBankQuestions,
  loadBankSubjects,
  saveBankQuestions,
  type BankQuestion,
  type BankSubject,
  type QuestionBankKind,
} from "./teacherData";

const LEVEL_FILTER_OPTIONS: DropdownOption<"ALL" | DifficultyLevel>[] = [
  { value: "ALL", label: "Tất cả mức độ", dotColor: "#c9b5ae" },
  { value: "EASY", label: "Dễ", dotColor: "#6fd3a6" },
  { value: "MEDIUM", label: "Trung bình", dotColor: "#ffd966" },
  { value: "HARD", label: "Khó", dotColor: "#f06e7d" },
];

export function TeacherTopicQuestionsView({
  subjectId,
  topicId,
}: {
  subjectId: string;
  topicId: string;
}) {
  const searchParams = useSearchParams();
  const initialBank: QuestionBankKind = searchParams.get("bank") === "PRACTICE" ? "PRACTICE" : "EXAM";

  const [bank, setBank] = useState<QuestionBankKind>(initialBank);
  const [subjects, setSubjects] = useState<BankSubject[]>([]);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [loaded, setLoaded] = useState(false);

  const [levelFilter, setLevelFilter] = useState<"ALL" | DifficultyLevel>("ALL");
  const [showHidden, setShowHidden] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  // Editor state (dynamic options: 2 to 8 choices A–H)
  const [editorOpen, setEditorOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [qBank, setQBank] = useState<QuestionBankKind>(initialBank);
  const [qLevel, setQLevel] = useState<DifficultyLevel>("MEDIUM");
  const [qKind, setQKind] = useState<"choice" | "number">("choice");
  const [qText, setQText] = useState("");
  const [qCode, setQCode] = useState("");
  const [optValues, setOptValues] = useState<string[]>(["", "", "", ""]);
  const [correctIdx, setCorrectIdx] = useState(0);
  const [correctNum, setCorrectNum] = useState("0");
  const [unit, setUnit] = useState("");
  const [explanation, setExplanation] = useState("");
  const [formErr, setFormErr] = useState<string | null>(null);

  useEffect(() => {
    setSubjects(loadBankSubjects());
    setQuestions(loadBankQuestions());
    setLoaded(true);
  }, []);

  const subject = useMemo(() => subjects.find((s) => s.id === subjectId), [subjects, subjectId]);
  const chapterAndTopic = useMemo(() => {
    if (!subject) return null;
    for (const ch of subject.chapters) {
      const tp = ch.topics.find((t) => t.id === topicId);
      if (tp) return { chapter: ch, topic: tp };
    }
    return null;
  }, [subject, topicId]);

  const topicQuestions = useMemo(() => {
    return questions.filter((q) => {
      if (q.subjectId !== subjectId || q.topicId !== topicId) return false;
      if (q.bank !== bank) return false;
      if (!showHidden && q.hidden) return false;
      if (levelFilter !== "ALL" && q.level !== levelFilter) return false;
      return true;
    });
  }, [questions, subjectId, topicId, bank, showHidden, levelFilter]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  function openNewQuestion() {
    setEditingId(null);
    setQBank(bank);
    setQLevel("MEDIUM");
    setQKind("choice");
    setQText("");
    setQCode("");
    setOptValues(["", "", "", ""]);
    setCorrectIdx(0);
    setCorrectNum("0");
    setUnit("");
    setExplanation("");
    setFormErr(null);
    setEditorOpen(true);
  }

  function openEditQuestion(q: BankQuestion) {
    setEditingId(q.id);
    setQBank(q.bank);
    setQLevel(q.level);
    setQKind(q.kind);
    const textBlock = q.content.find((b) => b.type === "text");
    const codeBlock = q.content.find((b) => b.type === "code");
    setQText(textBlock && textBlock.type === "text" ? textBlock.value : "");
    setQCode(codeBlock && codeBlock.type === "code" ? codeBlock.value : "");

    if (q.kind === "choice" && q.options) {
      const vals = q.options.map((o) =>
        o.content.map((b) => (b.type === "image" ? b.alt : b.value)).join(" ")
      );
      setOptValues(vals.length >= 2 ? vals : ["", ""]);
      const cIdx = q.options.findIndex((o) => o.id === q.correctOptionId);
      setCorrectIdx(cIdx >= 0 ? cIdx : 0);
    } else {
      setCorrectNum(String(q.correctNumber ?? 0));
      setUnit(q.unit ?? "");
    }

    setExplanation(q.explanation ?? "");
    setFormErr(null);
    setEditorOpen(true);
  }

  function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    if (!subject || !chapterAndTopic) return;
    setFormErr(null);

    if (!qText.trim()) {
      setFormErr("Vui lòng nhập nội dung câu hỏi.");
      return;
    }

    const content: QuestionBlock[] = [{ type: "text", value: qText.trim() }];
    if (qCode.trim()) {
      content.push({ type: "code", lang: "c", value: qCode.trim() });
    }

    const qid = editingId ?? `bq-${Date.now()}`;

    let built: BankQuestion;
    if (qKind === "choice") {
      if (optValues.length < 2) {
        setFormErr("Câu trắc nghiệm cần tối thiểu 2 phương án.");
        return;
      }
      if (optValues.some((v) => !v.trim())) {
        setFormErr("Vui lòng điền đầy đủ nội dung cho tất cả phương án (hoặc xóa dòng trống).");
        return;
      }
      const labels = ["A", "B", "C", "D", "E", "F", "G", "H"];
      const safeCorrect = Math.min(optValues.length - 1, Math.max(0, correctIdx));
      const options = optValues.map((val, i) => ({
        id: `${qid}-o${i}`,
        label: labels[i] ?? String(i + 1),
        content: [{ type: "text" as const, value: val.trim() }],
      }));
      built = {
        id: qid,
        subjectId: subject.id,
        chapterId: chapterAndTopic.chapter.id,
        topicId: chapterAndTopic.topic.id,
        topic: chapterAndTopic.topic.title,
        bank: qBank,
        kind: "choice",
        level: qLevel,
        content,
        options,
        correctOptionId: options[safeCorrect].id,
        explanation: explanation.trim() || undefined,
        hidden: false,
        usedInExam: editingId ? Boolean(questions.find((x) => x.id === editingId)?.usedInExam) : false,
      };
    } else {
      if (correctNum.trim() === "" || Number.isNaN(Number(correctNum))) {
        setFormErr("Vui lòng nhập đáp án số hợp lệ.");
        return;
      }
      built = {
        id: qid,
        subjectId: subject.id,
        chapterId: chapterAndTopic.chapter.id,
        topicId: chapterAndTopic.topic.id,
        topic: chapterAndTopic.topic.title,
        bank: qBank,
        kind: "number",
        level: qLevel,
        content,
        unit: unit.trim() || undefined,
        correctNumber: Number(correctNum),
        explanation: explanation.trim() || undefined,
        hidden: false,
        usedInExam: editingId ? Boolean(questions.find((x) => x.id === editingId)?.usedInExam) : false,
      };
    }

    const next = editingId
      ? questions.map((x) => (x.id === editingId ? built : x))
      : [built, ...questions];

    setQuestions(next);
    saveBankQuestions(next);
    setBank(qBank);
    setEditorOpen(false);
    notify(editingId ? "Đã cập nhật câu hỏi!" : `Đã thêm câu hỏi vào kho ${qBank === "EXAM" ? "Đề thi" : "Luyện tập"}!`);
  }

  function toggleHidden(q: BankQuestion) {
    const next = questions.map((x) => (x.id === q.id ? { ...x, hidden: !x.hidden } : x));
    setQuestions(next);
    saveBankQuestions(next);
    notify(q.hidden ? "Đã mở hiển thị lại câu hỏi." : "Đã ẩn câu hỏi khỏi các đợt rút đề mới.");
  }

  function handleDeleteQuestion(q: BankQuestion) {
    if (q.usedInExam) {
      notify("Câu hỏi đã từng dùng trong phòng thi không được xóa hẳn (BR-10) — hãy dùng nút Ẩn.");
      return;
    }
    const next = questions.filter((x) => x.id !== q.id);
    setQuestions(next);
    saveBankQuestions(next);
    notify("Đã xóa câu hỏi khỏi ngân hàng đề.");
  }

  if (!loaded) return null;

  if (!subject || !chapterAndTopic) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Không tìm thấy chủ đề này</h2>
        <Link href="/teacher/subjects" className="cute-btn cute-btn-blue">
          ← Quay lại Ngân hàng đề
        </Link>
      </div>
    );
  }

  const examCount = questions.filter((q) => q.subjectId === subjectId && q.topicId === topicId && q.bank === "EXAM").length;
  const practiceCount = questions.filter((q) => q.subjectId === subjectId && q.topicId === topicId && q.bank === "PRACTICE").length;

  return (
    <div className={cardStyles.page}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href={`/teacher/subjects/${subject.id}?bank=${bank}`} className="cute-btn cute-btn-soft">
          ← {subject.name}
        </Link>

        <button type="button" className="cute-btn cute-btn-primary" onClick={openNewQuestion}>
          + Thêm câu hỏi ({bank === "EXAM" ? "Đề thi" : "Luyện tập"})
        </button>
      </div>

      <div>
        <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          {chapterAndTopic.chapter.title}
        </div>
        <h1 className={cardStyles.pageTitle} style={{ marginTop: 4 }}>
          {chapterAndTopic.topic.title}
        </h1>
      </div>

      <div className={cardStyles.detailTabs} role="tablist" aria-label="Kho câu hỏi chủ đề">
        <button
          type="button"
          role="tab"
          aria-selected={bank === "EXAM"}
          onClick={() => setBank("EXAM")}
          className={`${cardStyles.detailTab} ${bank === "EXAM" ? cardStyles.detailTabActive : ""}`}
        >
          Đề thi ({examCount})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={bank === "PRACTICE"}
          onClick={() => setBank("PRACTICE")}
          className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${bank === "PRACTICE" ? cardStyles.detailTabActiveBlue : ""}`}
        >
          Luyện tập ({practiceCount})
        </button>
      </div>

      {toast && <div className={styles.alertSuccess}>{toast}</div>}

      {editorOpen && (
        <form onSubmit={handleSaveQuestion} className={`${styles.formCard} animate-pop`}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 900 }}>
              {editingId ? "Chỉnh sửa câu hỏi" : "Soạn câu hỏi mới"}
            </h2>
            <button type="button" className={cardStyles.closeBtn} onClick={() => setEditorOpen(false)}>
              ✕
            </button>
          </div>

          <div className={styles.formGrid3}>
            <label className={styles.field}>
              <span className={styles.label}>Thuộc ngân hàng</span>
              <select
                className={styles.select}
                value={qBank}
                onChange={(e) => setQBank(e.target.value as QuestionBankKind)}
              >
                <option value="EXAM">Ngân hàng Đề thi (riêng tư)</option>
                <option value="PRACTICE">Ngân hàng Luyện tập (công khai SV)</option>
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Mức độ khó</span>
              <select
                className={styles.select}
                value={qLevel}
                onChange={(e) => setQLevel(e.target.value as DifficultyLevel)}
              >
                <option value="EASY">Dễ</option>
                <option value="MEDIUM">Trung bình</option>
                <option value="HARD">Khó</option>
              </select>
            </label>

            <label className={styles.field}>
              <span className={styles.label}>Loại câu hỏi</span>
              <select
                className={styles.select}
                value={qKind}
                onChange={(e) => setQKind(e.target.value as "choice" | "number")}
              >
                <option value="choice">Trắc nghiệm nhiều phương án</option>
                <option value="number">Điền đáp án số</option>
              </select>
            </label>
          </div>

          <label className={styles.field}>
            <span className={styles.label}>Nội dung câu hỏi</span>
            <textarea
              className={styles.textarea}
              value={qText}
              onChange={(e) => setQText(e.target.value)}
              placeholder="Nhập đề bài câu hỏi..."
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Đoạn code đính kèm (tùy chọn)</span>
            <textarea
              className={styles.textarea}
              style={{ fontFamily: "ui-monospace, Consolas, monospace", minHeight: 74 }}
              value={qCode}
              onChange={(e) => setQCode(e.target.value)}
              placeholder="ssize_t n = recv(fd, buf, sizeof(buf), 0);"
            />
          </label>

          {qKind === "choice" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div className={styles.formGrid2}>
                {optValues.map((val, idx) => {
                  const letter = ["A", "B", "C", "D", "E", "F", "G", "H"][idx] ?? String(idx + 1);
                  return (
                    <div key={idx} className={styles.field}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                        <label className={styles.checkLabel} style={{ fontSize: "0.94rem" }}>
                          <input
                            type="radio"
                            name="correct-option"
                            checked={correctIdx === idx}
                            onChange={() => setCorrectIdx(idx)}
                          />
                          <span>
                            Phương án {letter} {correctIdx === idx ? "(Đáp án đúng ✓)" : ""}
                          </span>
                        </label>
                        {optValues.length > 2 && (
                          <button
                            type="button"
                            className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                            style={{ padding: "2px 10px", fontSize: "0.78rem" }}
                            onClick={() => {
                              const next = optValues.filter((_, i) => i !== idx);
                              setOptValues(next);
                              if (correctIdx >= next.length) setCorrectIdx(next.length - 1);
                              else if (idx < correctIdx) setCorrectIdx(correctIdx - 1);
                            }}
                          >
                            Xóa
                          </button>
                        )}
                      </div>
                      <input
                        className={styles.input}
                        value={val}
                        onChange={(e) => {
                          const next = [...optValues];
                          next[idx] = e.target.value;
                          setOptValues(next);
                        }}
                        placeholder={`Nội dung phương án ${letter}...`}
                      />
                    </div>
                  );
                })}
              </div>

              {optValues.length < 8 && (
                <div>
                  <button
                    type="button"
                    className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                    onClick={() => setOptValues((prev) => [...prev, ""])}
                  >
                    + Thêm đáp án ({["A", "B", "C", "D", "E", "F", "G", "H"][optValues.length] ?? optValues.length + 1})
                  </button>
                </div>
              )}
            </div>
          ) : (
            <div className={styles.formGrid2}>
              <label className={styles.field}>
                <span className={styles.label}>Đáp án số chính xác</span>
                <input
                  type="number"
                  step="any"
                  className={styles.input}
                  value={correctNum}
                  onChange={(e) => setCorrectNum(e.target.value)}
                />
              </label>
              <label className={styles.field}>
                <span className={styles.label}>Đơn vị hiển thị (tùy chọn)</span>
                <input
                  className={styles.input}
                  value={unit}
                  onChange={(e) => setUnit(e.target.value)}
                  placeholder="Ví dụ: host, byte, ms..."
                />
              </label>
            </div>
          )}

          <label className={styles.field}>
            <span className={styles.label}>Giải thích đáp án</span>
            <input
              className={styles.input}
              value={explanation}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Giải thích ngắn gọn vì sao chọn đáp án này..."
            />
          </label>

          {formErr && (
            <div className={styles.alertWarn} role="alert">
              <span>{formErr}</span>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="cute-btn cute-btn-soft" onClick={() => setEditorOpen(false)}>
              Hủy
            </button>
            <button type="submit" className="cute-btn cute-btn-primary">
              {editingId ? "Lưu cập nhật" : "Thêm vào ngân hàng đề"}
            </button>
          </div>
        </form>
      )}

      <div className={cardStyles.contentLayout}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {topicQuestions.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>
                Chưa có câu hỏi nào trong kho <strong>{bank === "EXAM" ? "Đề thi" : "Luyện tập"}</strong> của chủ đề này.
              </p>
            </div>
          ) : (
            topicQuestions.map((q, idx) => (
              <article
                key={q.id}
                className={`${styles.qItemCard} ${q.hidden ? styles.qItemHidden : ""} animate-pop`}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span className="cute-badge" style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)", color: "var(--ink)" }}>
                      Câu #{idx + 1}
                    </span>
                    <span
                      className="cute-badge"
                      style={{
                        background:
                          q.level === "EASY"
                            ? "var(--mint-soft)"
                            : q.level === "MEDIUM"
                              ? "var(--yellow-soft)"
                              : "var(--danger-soft)",
                        color:
                          q.level === "EASY"
                            ? "#1d7a52"
                            : q.level === "MEDIUM"
                              ? "#7c5905"
                              : "#b93b4b",
                        borderColor:
                          q.level === "EASY"
                            ? "#9ee2c2"
                            : q.level === "MEDIUM"
                              ? "#f0be38"
                              : "#f4b6be",
                      }}
                    >
                      {LEVEL_LABELS[q.level]}
                    </span>
                    {q.usedInExam && (
                      <span className="cute-badge" style={{ background: "var(--lavender-soft)", color: "#5e3ca8", borderColor: "#d4c2f7" }}>
                        Đã dùng thi
                      </span>
                    )}
                    {q.hidden && (
                      <span className="cute-badge" style={{ background: "#eee6e2", color: "#5c4b45", borderColor: "#d2c3bc" }}>
                        Đã ẩn
                      </span>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button type="button" className={`${styles.smallBtn} ${styles.smallBtnBlue}`} onClick={() => openEditQuestion(q)}>
                      Sửa
                    </button>
                    <button type="button" className={styles.smallBtn} onClick={() => toggleHidden(q)}>
                      {q.hidden ? "Hiện lại" : "Ẩn"}
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                      onClick={() => handleDeleteQuestion(q)}
                    >
                      Xóa
                    </button>
                  </div>
                </div>

                {q.content.map((b, bi) =>
                  b.type === "code" ? (
                    <pre key={bi} className={examStyles.codeBlock}>
                      <code>{b.value}</code>
                    </pre>
                  ) : b.type === "image" ? (
                    <img key={bi} src={b.url} alt={b.alt} style={{ maxWidth: "100%", borderRadius: 12 }} />
                  ) : (
                    <p key={bi} style={{ margin: 0, fontSize: "1.08rem", fontWeight: 700, lineHeight: 1.5 }}>
                      {b.value}
                    </p>
                  )
                )}

                {q.kind === "choice" && q.options ? (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
                    {q.options.map((o) => {
                      const isRight = o.id === q.correctOptionId;
                      return (
                        <div
                          key={o.id}
                          style={{
                            padding: "10px 14px",
                            borderRadius: 14,
                            border: `2px solid ${isRight ? "#74d3a7" : "var(--border)"}`,
                            background: isRight ? "var(--mint-soft)" : "var(--bg-cream)",
                            fontWeight: isRight ? 800 : 600,
                            fontSize: "0.95rem",
                          }}
                        >
                          <strong>{o.label}.</strong>{" "}
                          {o.content.map((c) => (c.type === "image" ? c.alt : c.value)).join(" ")}
                          {isRight && " ✓"}
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ fontWeight: 800, color: "#1d7a52" }}>
                    Đáp án số: {q.correctNumber} {q.unit ?? ""}
                  </div>
                )}

                {q.explanation && (
                  <div className={examStyles.explainBox}>💡 Giải thích: {q.explanation}</div>
                )}
              </article>
            ))
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc câu hỏi">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Mức độ khó</span>
            <ChiiDropdown
              value={levelFilter}
              options={LEVEL_FILTER_OPTIONS}
              onChange={setLevelFilter}
              ariaLabel="Lọc theo mức độ khó"
            />
          </div>

          <label className={styles.checkLabel} style={{ fontSize: "0.92rem", marginTop: 4 }}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={showHidden}
              onChange={(e) => setShowHidden(e.target.checked)}
            />
            <span>Hiển thị cả câu đã ẩn</span>
          </label>
        </aside>
      </div>
    </div>
  );
}

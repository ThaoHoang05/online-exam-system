"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ChiiBear } from "@/components/mascot/Mascots";
import { Dropdown, type DropdownOption } from "@/features/student/Dropdown";
import { LEVEL_LABELS, type DifficultyLevel, type QuestionBlock } from "@/features/student/data";
import cardStyles from "@/features/student/cards.module.css";
import examStyles from "@/features/student/exam.module.css";
import { getAuthSession } from "@/lib/examClient";
import {
  createQuestion,
  deleteQuestion,
  listCatalog,
  listQuestions,
  setQuestionVisibility,
  updateQuestion,
  type AuthorSummary,
  type CatalogSubject,
  type QuestionItem,
} from "@/lib/questionBankApi";
import {
  BUILTIN_VAR_DOCS,
  containsPlaceholder,
  normalizeParamSpec,
  previewParameterizedQuestion,
  validateParameterizedDraft,
  type CustomParamVar,
} from "@/lib/paramEngine";
import { QuestionImportModal } from "./QuestionImportModal";
import styles from "./teacher.module.css";
import { type QuestionBankKind } from "./teacherData";

const LABELS = ["A", "B", "C", "D", "E", "F"];
const MAX_OPTIONS = 6;

const LEVEL_FILTER_OPTIONS: DropdownOption<"ALL" | DifficultyLevel>[] = [
  { value: "ALL", label: "Tất cả mức độ", dotColor: "#c9b5ae" },
  { value: "EASY", label: "Dễ", dotColor: "#6fd3a6" },
  { value: "MEDIUM", label: "Trung bình", dotColor: "#ffd966" },
  { value: "HARD", label: "Khó", dotColor: "#f06e7d" },
];

const VISIBILITY_FILTER_OPTIONS: DropdownOption<"ALL" | "VISIBLE" | "HIDDEN">[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "VISIBLE", label: "Đang hiển thị", dotColor: "#6fd3a6" },
  { value: "HIDDEN", label: "Đã ẩn", dotColor: "#a3938d" },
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
  const [subject, setSubject] = useState<CatalogSubject | null>(null);
  const [authors, setAuthors] = useState<AuthorSummary[]>([]);
  const [items, setItems] = useState<QuestionItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [loading, setLoading] = useState(true);
  const [loadErr, setLoadErr] = useState<string | null>(null);

  // Bộ lọc FR-12
  const [searchQuery, setSearchQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"ALL" | DifficultyLevel>("ALL");
  const [authorFilter, setAuthorFilter] = useState<string>("ALL");
  const [visibilityFilter, setVisibilityFilter] = useState<"ALL" | "VISIBLE" | "HIDDEN">("ALL");
  const [toast, setToast] = useState<string | null>(null);

  // Editor (2-6 lựa chọn A-F, hỗ trợ nhiều đáp án đúng)
  const [editorOpen, setEditorOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState<{
    type: "hide" | "unhide" | "delete";
    question: QuestionItem;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [editingItem, setEditingItem] = useState<QuestionItem | null>(null);
  const [qBank, setQBank] = useState<QuestionBankKind>(initialBank);
  const [qLevel, setQLevel] = useState<DifficultyLevel>("MEDIUM");
  const [qText, setQText] = useState("");
  const [qCode, setQCode] = useState("");
  const [optValues, setOptValues] = useState<string[]>(["", "", "", ""]);
  const [correctIndices, setCorrectIndices] = useState<number[]>([0]);
  const [explanation, setExplanation] = useState("");
  const [paramEnabled, setParamEnabled] = useState(false);
  const [paramVars, setParamVars] = useState<CustomParamVar[]>([]);
  const [previewMssv, setPreviewMssv] = useState("20230250");
  const [activeTarget, setActiveTarget] = useState<
    { kind: "text" } | { kind: "code" } | { kind: "explanation" } | { kind: "opt"; index: number }
  >({ kind: "text" });
  const [formErr, setFormErr] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const chapterAndTopic = useMemo(() => {
    if (!subject) return null;
    for (const ch of subject.chapters) {
      const tp = ch.topics.find((t) => t.id === topicId);
      if (tp) return { chapter: ch, topic: tp };
    }
    return null;
  }, [subject, topicId]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setLoadErr(null);
    try {
      const [catRes, qRes] = await Promise.all([
        listCatalog(bank),
        listQuestions({
          bank,
          subjectId,
          topicId,
          q: searchQuery.trim() || undefined,
          difficulty: levelFilter === "ALL" ? null : levelFilter,
          authorId: authorFilter === "ALL" ? null : authorFilter,
          visibility: visibilityFilter === "ALL" ? null : visibilityFilter,
          page,
        }),
      ]);
      setSubject(catRes.subjects.find((s) => s.id === subjectId) ?? null);
      setAuthors(catRes.authors);
      setItems(qRes.items);
      setTotal(qRes.total);
      setPageSize(qRes.pageSize || 20);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Không thể tải danh sách câu hỏi.");
    } finally {
      setLoading(false);
    }
  }, [bank, subjectId, topicId, searchQuery, levelFilter, authorFilter, visibilityFilter, page]);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  useEffect(() => {
    setPage(1);
  }, [bank, searchQuery, levelFilter, authorFilter, visibilityFilter]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }

  function openNewQuestion() {
    setEditingItem(null);
    setQBank(bank);
    setQLevel("MEDIUM");
    setQText("");
    setQCode("");
    setOptValues(["", "", "", ""]);
    setCorrectIndices([0]);
    setExplanation("");
    setParamEnabled(false);
    setParamVars([]);
    setPreviewMssv("20230250");
    setActiveTarget({ kind: "text" });
    setFormErr(null);
    setEditorOpen(true);
  }

  function openEditQuestion(q: QuestionItem) {
    setEditingItem(q);
    setQBank(q.bank);
    setQLevel(q.difficulty);
    const textBlock = q.contentBlocks.find((b) => b.type === "text");
    const codeBlock = q.contentBlocks.find((b) => b.type === "code");
    setQText(textBlock && textBlock.type === "text" ? textBlock.value : "");
    setQCode(codeBlock && codeBlock.type === "code" ? codeBlock.value : "");

    const vals = q.options.slice(0, MAX_OPTIONS).map((o) =>
      o.content.map((b) => (b.type === "image" ? b.alt : b.value)).join(" ")
    );
    setOptValues(vals.length >= 2 ? vals : ["", ""]);
    const rightSet = new Set(q.answerKey.optionIds);
    const idxs = q.options.map((o, i) => (rightSet.has(o.id) ? i : -1)).filter((i) => i >= 0 && i < MAX_OPTIONS);
    setCorrectIndices(idxs.length > 0 ? idxs : [0]);
    setExplanation(q.explanation ?? "");
    setParamEnabled(Boolean(q.paramSpec?.enabled));
    setParamVars(q.paramSpec?.vars?.map((v) => ({ name: v.name, expr: v.expr })) ?? []);
    setPreviewMssv("20230250");
    setActiveTarget({ kind: "text" });
    setFormErr(null);
    setEditorOpen(true);
  }

  function insertChipToken(tokenText: string) {
    if (activeTarget.kind === "text") {
      setQText((prev) => (prev ? `${prev}${prev.endsWith(" ") ? "" : " "}${tokenText}` : tokenText));
    } else if (activeTarget.kind === "code") {
      setQCode((prev) => `${prev}${tokenText}`);
    } else if (activeTarget.kind === "explanation") {
      setExplanation((prev) => (prev ? `${prev}${prev.endsWith(" ") ? "" : " "}${tokenText}` : tokenText));
    } else if (activeTarget.kind === "opt") {
      setOptValues((prev) => {
        const idx = activeTarget.index;
        if (idx < 0 || idx >= prev.length) return prev;
        const next = [...prev];
        const cur = next[idx] ?? "";
        next[idx] = cur ? `${cur}${cur.endsWith(" ") ? "" : " "}${tokenText}` : tokenText;
        return next;
      });
    }
  }

  function applyParamQuickTemplate(mode: "calc" | "trick") {
    setParamEnabled(true);
    if (mode === "calc") {
      setParamVars([
        { name: "n", expr: "(d2 % 15) + 8" },
        { name: "ans", expr: "n * (n - 1) / 2" },
      ]);
      if (!qText.trim()) {
        setQText(
          "Cho sinh viên MSSV {{mssv}} khảo sát một hệ thống gồm {{n}} nút kết nối đôi một hoàn toàn (Full-mesh). Tổng số liên kết trực tiếp cần thiết là bao nhiêu?"
        );
        setOptValues([
          "{{ans}} liên kết",
          "{{n * n}} liên kết",
          "{{n * (n + 1) / 2}} liên kết",
          "{{2 * n - 1}} liên kết",
        ]);
        setCorrectIndices([0]);
        setExplanation("Số cạnh của đồ thị đầy đủ K_n với n = {{n}} là n*(n-1)/2 = {{ans}} liên kết.");
      }
    } else {
      setParamVars([{ name: "k", expr: "(d2 % 40) + 20" }]);
      if (!qText.trim()) {
        setQText(
          "Máy trạm của sinh viên MSSV {{mssv}} gửi gói tin mang {{k}} byte tải dữ liệu qua mạng sử dụng giao thức IPv6 chuẩn (không có Extension Header). Kích thước phần tiêu đề cố định (Fixed Header) của gói IPv6 đó là bao nhiêu?"
        );
        setOptValues([
          "40 byte",
          "{{k}} byte",
          "{{k + 20}} byte",
          "20 byte",
        ]);
        setCorrectIndices([0]);
        setExplanation("Câu hỏi mẹo: kích thước Fixed Header của IPv6 luôn cố định bằng 40 byte, không phụ thuộc tải {{k}} byte hay MSSV {{mssv}}.");
      }
    }
  }

  function randomizePreviewMssv() {
    const samples = [
      "20230250",
      "20230000",
      "20230007",
      "20224589",
      "20229999",
      `2023${String(Math.floor(Math.random() * 10000)).padStart(4, "0")}`,
    ];
    const candidates = samples.filter((s) => s !== previewMssv);
    setPreviewMssv(candidates[Math.floor(Math.random() * candidates.length)] ?? "20230250");
  }

  const unflaggedPlaceholderDetected = useMemo(
    () =>
      !paramEnabled &&
      (containsPlaceholder(qText) ||
        containsPlaceholder(qCode) ||
        optValues.some((o) => containsPlaceholder(o)) ||
        containsPlaceholder(explanation)),
    [paramEnabled, qText, qCode, optValues, explanation]
  );

  const liveParamPreview = useMemo(() => {
    if (!paramEnabled) return null;
    return previewParameterizedQuestion(
      { text: qText, code: qCode, options: optValues, explanation, vars: paramVars },
      previewMssv
    );
  }, [paramEnabled, qText, qCode, optValues, explanation, paramVars, previewMssv]);

  const liveParamSafety = useMemo(() => {
    if (!paramEnabled) return null;
    return validateParameterizedDraft({
      text: qText,
      code: qCode,
      options: optValues,
      explanation,
      vars: paramVars,
    });
  }, [paramEnabled, qText, qCode, optValues, explanation, paramVars]);

  function toggleCorrectIndex(idx: number) {
    setCorrectIndices((prev) =>
      prev.includes(idx) ? prev.filter((x) => x !== idx) : [...prev, idx].sort((a, b) => a - b)
    );
  }

  function removeOptionAt(idx: number) {
    if (optValues.length <= 2) return;
    setOptValues((prev) => prev.filter((_, i) => i !== idx));
    setCorrectIndices((prev) =>
      prev
        .filter((i) => i !== idx)
        .map((i) => (i > idx ? i - 1 : i))
    );
  }

  async function handleSaveQuestion(e: FormEvent) {
    e.preventDefault();
    if (!subject || !chapterAndTopic || submitting) return;
    setFormErr(null);

    const textTrim = qText.trim();
    if (!textTrim) {
      setFormErr("Vui lòng nhập nội dung câu hỏi.");
      return;
    }
    if ([...textTrim].length > 2000) {
      setFormErr("Nội dung câu hỏi tối đa 2.000 ký tự.");
      return;
    }
    if (optValues.length < 2 || optValues.length > MAX_OPTIONS) {
      setFormErr("Câu hỏi cần từ 2 đến 6 phương án (A–F).");
      return;
    }

    const trimmedOpts = optValues.map((v) => v.trim());
    if (trimmedOpts.some((v) => !v)) {
      setFormErr("Vui lòng điền đầy đủ nội dung cho tất cả phương án (hoặc xóa dòng trống).");
      return;
    }
    if (trimmedOpts.some((v) => [...v].length > 500)) {
      setFormErr("Mỗi phương án tối đa 500 ký tự.");
      return;
    }
    const lowerSet = new Set(trimmedOpts.map((v) => v.toLowerCase()));
    if (lowerSet.size !== trimmedOpts.length) {
      setFormErr("Các phương án lựa chọn không được trùng nội dung nhau.");
      return;
    }
    if (correctIndices.length === 0) {
      setFormErr("Vui lòng chọn ít nhất 1 đáp án đúng.");
      return;
    }
    if ([...explanation.trim()].length > 2000) {
      setFormErr("Giải thích tối đa 2.000 ký tự.");
      return;
    }

    let paramSpecPayload = null;
    if (paramEnabled) {
      const safety = validateParameterizedDraft({
        text: textTrim,
        code: qCode.trim(),
        options: trimmedOpts,
        explanation: explanation.trim(),
        vars: paramVars,
      });
      if (!safety.ok) {
        setFormErr(safety.error ?? "Công thức tham số hóa MSSV chưa hợp lệ.");
        return;
      }
      paramSpecPayload = normalizeParamSpec(paramVars);
    }

    const contentBlocks: QuestionBlock[] = [{ type: "text", value: textTrim }];
    if (qCode.trim()) {
      contentBlocks.push({ type: "code", lang: "c", value: qCode.trim() });
    }

    const options = trimmedOpts.map((text, i) => ({
      id: editingItem?.options[i]?.id ?? `o${i + 1}`,
      text,
    }));
    const optionIds = correctIndices.map((idx) => options[idx]?.id).filter(Boolean) as string[];

    setSubmitting(true);
    try {
      if (editingItem) {
        const res = await updateQuestion({
          questionId: editingItem.id,
          topicId,
          bank: qBank,
          difficulty: qLevel,
          contentBlocks,
          options,
          answerKey: { optionIds },
          paramSpec: paramSpecPayload,
          explanation: explanation.trim() || undefined,
        });
        notify(
          res.versioned
            ? `Câu đã từng thi nên đã tạo phiên bản mới (v${res.question.version}) và ẩn bản cũ!`
            : "Đã cập nhật câu hỏi!"
        );
      } else {
        await createQuestion({
          topicId,
          bank: qBank,
          difficulty: qLevel,
          contentBlocks,
          options,
          answerKey: { optionIds },
          paramSpec: paramSpecPayload,
          explanation: explanation.trim() || undefined,
        });
        notify(`Đã thêm câu hỏi vào kho ${qBank === "EXAM" ? "Đề thi" : "Luyện tập"}!`);
      }
      setBank(qBank);
      setEditorOpen(false);
      await loadAll();
    } catch (err) {
      setFormErr(err instanceof Error ? err.message : "Không thể lưu câu hỏi.");
    } finally {
      setSubmitting(false);
    }
  }

  async function executeConfirmedAction() {
    if (!confirmAction || confirmBusy) return;
    const { type, question: q } = confirmAction;
    setConfirmBusy(true);
    try {
      if (type === "delete") {
        await deleteQuestion(q.id);
        notify("Đã xóa câu hỏi khỏi ngân hàng đề.");
      } else {
        const nextVis = type === "unhide" ? "VISIBLE" : "HIDDEN";
        await setQuestionVisibility(q.id, nextVis);
        notify(nextVis === "VISIBLE" ? "Đã mở hiển thị lại câu hỏi." : "Đã ẩn câu hỏi khỏi các đợt rút đề mới.");
      }
      setConfirmAction(null);
      await loadAll();
    } catch (err) {
      notify(err instanceof Error ? err.message : "Thao tác không thành công.");
    } finally {
      setConfirmBusy(false);
    }
  }

  function requestToggleHidden(q: QuestionItem) {
    setConfirmAction({
      type: q.visibility === "HIDDEN" ? "unhide" : "hide",
      question: q,
    });
  }

  function requestDeleteQuestion(q: QuestionItem) {
    if (q.usedInExam) {
      notify("Câu hỏi đã từng dùng trong bài thi không được xóa hẳn — hãy dùng nút Ẩn.");
      return;
    }
    setConfirmAction({ type: "delete", question: q });
  }

  const authorFilterOptions: DropdownOption<string>[] = useMemo(() => {
    const myId = getAuthSession()?.user?.id;
    const me = myId ? authors.find((a) => a.id === myId) : undefined;
    const others = myId ? authors.filter((a) => a.id !== myId) : authors;
    return [
      { value: "ALL", label: "Tất cả tác giả", dotColor: "#c9b5ae" },
      ...(me ? [{ value: me.id, label: "Tôi", dotColor: "#ff8fae" }] : []),
      ...others.map((a) => ({ value: a.id, label: a.displayName, dotColor: "#6ec6ea" })),
    ];
  }, [authors]);

  const totalPages = Math.max(1, Math.ceil(total / pageSize));

  if (loading && !subject) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={64} mood="study" />
        <p style={{ margin: 0 }}>Đang tải câu hỏi...</p>
      </div>
    );
  }

  if (loadErr && !subject) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={68} mood="worried" />
        <p style={{ margin: 0, color: "#b93b4b" }}>{loadErr}</p>
        <button type="button" className="cute-btn cute-btn-blue" onClick={() => void loadAll()}>
          Thử lại
        </button>
      </div>
    );
  }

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

  return (
    <div className={cardStyles.page}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href={`/teacher/subjects/${subject.id}?bank=${bank}`} className="cute-btn cute-btn-soft">
          ← {subject.name}
        </Link>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="cute-btn cute-btn-blue" onClick={() => setImportOpen(true)}>
            Nhập từ Word / PDF
          </button>
          <button type="button" className="cute-btn cute-btn-primary" onClick={openNewQuestion}>
            + Thêm câu hỏi ({bank === "EXAM" ? "Đề thi" : "Luyện tập"})
          </button>
        </div>
      </div>

      <div>
        <div style={{ fontSize: "0.95rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          {chapterAndTopic.chapter.name}
        </div>
        <h1 className={cardStyles.pageTitle} style={{ marginTop: 4 }}>
          {chapterAndTopic.topic.name}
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
          Đề thi (riêng tư)
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={bank === "PRACTICE"}
          onClick={() => setBank("PRACTICE")}
          className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${bank === "PRACTICE" ? cardStyles.detailTabActiveBlue : ""}`}
        >
          Luyện tập (công khai SV)
        </button>
      </div>

      {toast && <div className={styles.alertSuccess}>{toast}</div>}

      {editorOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={editingItem ? "Chỉnh sửa câu hỏi" : "Soạn câu hỏi mới"}
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.5)",
            display: "grid",
            placeItems: "center",
            zIndex: 90,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setEditorOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveQuestion}
            className={`${styles.formCard} animate-pop`}
            style={{ width: "100%", maxWidth: 860, maxHeight: "90dvh", overflowY: "auto" }}
          >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: "1.3rem", fontWeight: 900 }}>
              {editingItem ? `Chỉnh sửa câu hỏi (v${editingItem.version})` : "Soạn câu hỏi mới"}
            </h2>
            <button type="button" className={cardStyles.closeBtn} onClick={() => setEditorOpen(false)}>
              ✕
            </button>
          </div>

          {editingItem?.usedInExam && (
            <div className={styles.alertWarn}>
              <span>Câu hỏi này đã từng dùng trong bài thi: khi lưu sẽ tự tạo phiên bản mới (v{editingItem.version + 1}) và ẩn bản cũ để không làm đổi đề đã thi.</span>
            </div>
          )}

          <div className={styles.formGrid2}>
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
          </div>

          <div
            style={{
              borderRadius: 16,
              border: `2px solid ${paramEnabled ? "#c9b3f8" : "#ece1da"}`,
              background: paramEnabled ? "#faf7ff" : "#fcf8f4",
              padding: "14px 16px",
              display: "flex",
              flexDirection: "column",
              gap: 12,
            }}
          >
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
              <label className={styles.checkLabel} style={{ fontSize: "1rem", fontWeight: 900, color: "#4e2f91" }}>
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={paramEnabled}
                  onChange={(e) => setParamEnabled(e.target.checked)}
                />
                <span>✨ Tham số hóa đề & đáp án theo MSSV sinh viên</span>
              </label>

              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                  onClick={() => applyParamQuickTemplate("calc")}
                  title="Điền nhanh mẫu câu hỏi tính toán công thức theo MSSV"
                >
                  📐 Mẫu tính toán MSSV
                </button>
                <button
                  type="button"
                  className={styles.smallBtn}
                  onClick={() => applyParamQuickTemplate("trick")}
                  title="Điền nhanh mẫu câu hỏi mẹo (đề gài MSSV nhưng đáp án là hằng số lý thuyết)"
                >
                  🎭 Mẫu câu hỏi mẹo
                </button>
              </div>
            </div>

            {unflaggedPlaceholderDetected && (
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "8px 12px",
                  borderRadius: 12,
                  background: "#fff5d6",
                  border: "1.5px solid #f0be38",
                  fontSize: "0.88rem",
                  fontWeight: 700,
                  color: "#7c5905",
                }}
              >
                <span>Phát hiện ký hiệu {"{{...}}"} trong nội dung — bật chế độ Tham số hóa để hệ thống tự thay số theo MSSV?</span>
                <button type="button" className={styles.smallBtn} onClick={() => setParamEnabled(true)}>
                  Bật ngay
                </button>
              </div>
            )}

            {paramEnabled && (
              <>
                <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#5f4b7a", lineHeight: 1.45 }}>
                  Bấm vào chip bên dưới để chèn biến vào ô đang chọn (<strong>
                    {activeTarget.kind === "text"
                      ? "Nội dung câu hỏi"
                      : activeTarget.kind === "code"
                        ? "Đoạn code"
                        : activeTarget.kind === "explanation"
                          ? "Giải thích"
                          : `Phương án ${LABELS[activeTarget.index] ?? activeTarget.index + 1}`}
                  </strong>), hoặc gõ trực tiếp biểu thức như <code>{"{{2^(32 - p) - 2}}"}</code>. Khi rút đề, máy chủ tự tính ra số cụ thể cho từng MSSV.
                </div>

                <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                  <span style={{ fontSize: "0.82rem", fontWeight: 800, color: "#4e2f91" }}>Chèn nhanh:</span>
                  {BUILTIN_VAR_DOCS.map((b) => (
                    <button
                      key={b.name}
                      type="button"
                      title={b.hint}
                      onClick={() => insertChipToken(b.label)}
                      style={{
                        padding: "4px 10px",
                        borderRadius: 999,
                        border: "1.5px solid #cdb8f7",
                        background: "#fff",
                        color: "#4e2f91",
                        fontFamily: "ui-monospace, Consolas, monospace",
                        fontSize: "0.84rem",
                        fontWeight: 800,
                        cursor: "pointer",
                      }}
                    >
                      {b.label}
                    </button>
                  ))}
                  {paramVars
                    .filter((v) => v.name.trim())
                    .map((v, vi) => (
                      <button
                        key={`${v.name}-${vi}`}
                        type="button"
                        title={`Biến tự đặt: ${v.name} = ${v.expr}`}
                        onClick={() => insertChipToken(`{{${v.name.trim()}}}`)}
                        style={{
                          padding: "4px 10px",
                          borderRadius: 999,
                          border: "1.5px solid #8ac9e8",
                          background: "#eef8fd",
                          color: "#14577a",
                          fontFamily: "ui-monospace, Consolas, monospace",
                          fontSize: "0.84rem",
                          fontWeight: 800,
                          cursor: "pointer",
                        }}
                      >
                        {`{{${v.name.trim()}}}`}
                      </button>
                    ))}
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                    <span style={{ fontSize: "0.88rem", fontWeight: 800, color: "#4e2f91" }}>
                      Biến công thức phụ (tùy chọn · toán tử: <code>+ - * / % ^</code> · hàm: <code>floor, ceil, round, abs, min, max, log2, pow, gcd</code>)
                    </span>
                    <button
                      type="button"
                      className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                      onClick={() => setParamVars((prev) => [...prev, { name: "", expr: "" }])}
                    >
                      + Thêm biến phụ
                    </button>
                  </div>

                  {paramVars.map((v, vi) => (
                    <div key={vi} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <input
                        className={styles.input}
                        style={{ width: 130, fontFamily: "ui-monospace, Consolas, monospace", padding: "7px 10px" }}
                        placeholder="Tên biến (vd: p)"
                        value={v.name}
                        onChange={(e) => {
                          const next = [...paramVars];
                          next[vi] = { ...next[vi], name: e.target.value };
                          setParamVars(next);
                        }}
                      />
                      <span style={{ fontWeight: 900, color: "#4e2f91" }}>=</span>
                      <input
                        className={styles.input}
                        style={{ flex: 1, minWidth: 220, fontFamily: "ui-monospace, Consolas, monospace", padding: "7px 10px" }}
                        placeholder="Công thức (vd: (d2 % 6) + 24)"
                        value={v.expr}
                        onChange={(e) => {
                          const next = [...paramVars];
                          next[vi] = { ...next[vi], expr: e.target.value };
                          setParamVars(next);
                        }}
                      />
                      <button
                        type="button"
                        className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                        onClick={() => setParamVars((prev) => prev.filter((_, i) => i !== vi))}
                      >
                        Xóa
                      </button>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          <label className={styles.field}>
            <span className={styles.label}>Nội dung câu hỏi (1–2.000 ký tự)</span>
            <textarea
              className={styles.textarea}
              value={qText}
              onFocus={() => setActiveTarget({ kind: "text" })}
              onChange={(e) => setQText(e.target.value)}
              placeholder={paramEnabled ? "Ví dụ: Cho sinh viên MSSV {{mssv}} xét mạng IPv4 có prefix /{{p}}..." : "Nhập đề bài câu hỏi..."}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Đoạn code đính kèm (tùy chọn)</span>
            <textarea
              className={styles.textarea}
              style={{ fontFamily: "ui-monospace, Consolas, monospace", minHeight: 74 }}
              value={qCode}
              onFocus={() => setActiveTarget({ kind: "code" })}
              onChange={(e) => setQCode(e.target.value)}
              placeholder="ssize_t n = recv(fd, buf, sizeof(buf), 0);"
            />
          </label>

          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span className={styles.label}>
                Phương án lựa chọn (2–6 phương án · tích chọn tất cả đáp án đúng)
              </span>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                {correctIndices.length > 1 ? "Câu nhiều đáp án" : "Câu một đáp án"}
              </span>
            </div>

            <div className={styles.formGrid2}>
              {optValues.map((val, idx) => {
                const letter = LABELS[idx] ?? String(idx + 1);
                const checked = correctIndices.includes(idx);
                return (
                  <div key={idx} className={styles.field}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <label className={styles.checkLabel} style={{ fontSize: "0.94rem" }}>
                        <input
                          type="checkbox"
                          className={styles.checkbox}
                          checked={checked}
                          onChange={() => toggleCorrectIndex(idx)}
                        />
                        <span>
                          Phương án {letter} {checked ? "(Đúng ✓)" : ""}
                        </span>
                      </label>
                      {optValues.length > 2 && (
                        <button
                          type="button"
                          className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                          style={{ padding: "2px 10px", fontSize: "0.78rem" }}
                          onClick={() => removeOptionAt(idx)}
                        >
                          Xóa
                        </button>
                      )}
                    </div>
                    <input
                      className={styles.input}
                      value={val}
                      onFocus={() => setActiveTarget({ kind: "opt", index: idx })}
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

            {optValues.length < MAX_OPTIONS && (
              <div>
                <button
                  type="button"
                  className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                  onClick={() => setOptValues((prev) => [...prev, ""])}
                >
                  + Thêm đáp án ({LABELS[optValues.length]})
                </button>
              </div>
            )}
          </div>

          <label className={styles.field}>
            <span className={styles.label}>Giải thích đáp án (tối đa 2.000 ký tự)</span>
            <input
              className={styles.input}
              value={explanation}
              onFocus={() => setActiveTarget({ kind: "explanation" })}
              onChange={(e) => setExplanation(e.target.value)}
              placeholder="Giải thích ngắn gọn vì sao chọn đáp án này..."
            />
          </label>

          {paramEnabled && (
            <div
              style={{
                borderRadius: 16,
                border: "2px dashed #c4adf5",
                background: "#fff",
                padding: "14px 16px",
                display: "flex",
                flexDirection: "column",
                gap: 10,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                <span style={{ fontWeight: 900, fontSize: "0.96rem", color: "#4e2f91" }}>
                  🔍 Xem thử đề sinh viên nhận được
                </span>

                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span style={{ fontSize: "0.86rem", fontWeight: 800, color: "var(--ink-muted)" }}>MSSV mẫu:</span>
                  <input
                    className={styles.input}
                    style={{ width: 126, padding: "5px 10px", fontFamily: "ui-monospace, Consolas, monospace", fontWeight: 800 }}
                    value={previewMssv}
                    onChange={(e) => setPreviewMssv(e.target.value)}
                    placeholder="20230250"
                  />
                  <button type="button" className={styles.smallBtn} onClick={randomizePreviewMssv}>
                    🎲 Đổi MSSV
                  </button>
                </div>
              </div>

              {liveParamSafety && (
                <div
                  style={{
                    padding: "8px 12px",
                    borderRadius: 12,
                    fontSize: "0.88rem",
                    fontWeight: 800,
                    background: liveParamSafety.ok ? "var(--mint-soft)" : "var(--danger-soft)",
                    border: `1.5px solid ${liveParamSafety.ok ? "#82d8b2" : "#f2a9b3"}`,
                    color: liveParamSafety.ok ? "#1a6e4a" : "#a82e3e",
                  }}
                >
                  {liveParamSafety.ok
                    ? `✓ Đã quét tự động ${liveParamSafety.sampleCount} mẫu MSSV biên (00..99): công thức an toàn, không trùng đáp án.`
                    : `⚠ ${liveParamSafety.error}`}
                </div>
              )}

              {liveParamPreview?.ok && liveParamPreview.resolvedVars ? (
                <>
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    {Object.entries(liveParamPreview.resolvedVars).map(([k, v]) => (
                      <span
                        key={k}
                        style={{
                          fontSize: "0.8rem",
                          fontFamily: "ui-monospace, Consolas, monospace",
                          fontWeight: 800,
                          padding: "3px 8px",
                          borderRadius: 8,
                          background: "#f4efff",
                          color: "#4e2f91",
                        }}
                      >
                        {k} = {k === "mssv" ? liveParamPreview.mssvStr : Number(v.toFixed(6))}
                      </span>
                    ))}
                  </div>

                  <div style={{ padding: "10px 12px", borderRadius: 12, background: "#fcf8f4", border: "1px solid #ece1da" }}>
                    <p style={{ margin: 0, fontWeight: 800, fontSize: "0.98rem", lineHeight: 1.45 }}>
                      {liveParamPreview.renderedText || "(Chưa nhập nội dung câu hỏi)"}
                    </p>
                    {liveParamPreview.renderedCode && (
                      <pre className={examStyles.codeBlock} style={{ marginTop: 8, marginBottom: 0 }}>
                        <code>{liveParamPreview.renderedCode}</code>
                      </pre>
                    )}
                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))", gap: 8, marginTop: 10 }}>
                      {(liveParamPreview.renderedOptions ?? []).map((ro, oi) => {
                        const isRight = correctIndices.includes(oi);
                        return (
                          <div
                            key={oi}
                            style={{
                              padding: "7px 11px",
                              borderRadius: 10,
                              border: `1.5px solid ${isRight ? "#74d3a7" : "var(--border)"}`,
                              background: isRight ? "var(--mint-soft)" : "#fff",
                              fontWeight: isRight ? 800 : 600,
                              fontSize: "0.9rem",
                            }}
                          >
                            <strong>{LABELS[oi] ?? oi + 1}.</strong> {ro || "(Trống)"}
                            {isRight && " ✓"}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </>
              ) : (
                liveParamPreview?.error && (
                  <div style={{ color: "#a82e3e", fontSize: "0.88rem", fontWeight: 700 }}>
                    {liveParamPreview.error}
                  </div>
                )
              )}
            </div>
          )}

          {formErr && (
            <div className={styles.alertWarn} role="alert">
              <span>{formErr}</span>
            </div>
          )}

          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="cute-btn cute-btn-soft" onClick={() => setEditorOpen(false)} disabled={submitting}>
              Hủy
            </button>
            <button type="submit" className="cute-btn cute-btn-primary" disabled={submitting}>
              {submitting ? "Đang lưu..." : editingItem ? "Lưu cập nhật" : "Thêm vào ngân hàng đề"}
            </button>
          </div>
          </form>
        </div>
      )}

      <div className={cardStyles.contentLayout}>
        <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
            <span style={{ fontWeight: 800, color: "var(--ink)" }}>
              Tổng: {total} câu khớp bộ lọc
            </span>
            {total > pageSize && (
              <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                Trang {page} / {totalPages}
              </span>
            )}
          </div>

          {loading ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={58} mood="study" />
              <p style={{ margin: 0 }}>Đang tải câu hỏi...</p>
            </div>
          ) : items.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>
                Không có câu hỏi nào trong kho <strong>{bank === "EXAM" ? "Đề thi" : "Luyện tập"}</strong> khớp bộ lọc.
              </p>
            </div>
          ) : (
            items.map((q, idx) => {
              const rightSet = new Set(q.answerKey.optionIds);
              return (
                <article
                  key={q.id}
                  className={`${styles.qItemCard} ${q.visibility === "HIDDEN" ? styles.qItemHidden : ""} animate-pop`}
                >
                  <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <span className="cute-badge" style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)", color: "var(--ink)" }}>
                        #{(page - 1) * pageSize + idx + 1} · v{q.version}
                      </span>
                      <span
                        className="cute-badge"
                        style={{
                          background:
                            q.difficulty === "EASY"
                              ? "var(--mint-soft)"
                              : q.difficulty === "MEDIUM"
                                ? "var(--yellow-soft)"
                                : "var(--danger-soft)",
                          color:
                            q.difficulty === "EASY"
                              ? "#1d7a52"
                              : q.difficulty === "MEDIUM"
                                ? "#7c5905"
                                : "#b93b4b",
                          borderColor:
                            q.difficulty === "EASY"
                              ? "#9ee2c2"
                              : q.difficulty === "MEDIUM"
                                ? "#f0be38"
                                : "#f4b6be",
                        }}
                      >
                        {LEVEL_LABELS[q.difficulty]}
                      </span>
                      {q.questionType === "MULTIPLE_CHOICE" && (
                        <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                          Nhiều đáp án
                        </span>
                      )}
                      {q.paramSpec?.enabled && (
                        <span className="cute-badge" style={{ background: "#f2ebff", color: "#5e3ca8", borderColor: "#d3befa" }}>
                          ✨ Tham số MSSV
                        </span>
                      )}
                      {q.usedInExam && (
                        <span className="cute-badge" style={{ background: "var(--lavender-soft)", color: "#5e3ca8", borderColor: "#d4c2f7" }}>
                          Đã dùng thi
                        </span>
                      )}
                      {q.visibility === "HIDDEN" && (
                        <span className="cute-badge" style={{ background: "#eee6e2", color: "#5c4b45", borderColor: "#d2c3bc" }}>
                          Đã ẩn
                        </span>
                      )}
                      <span style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                        Tác giả: {q.authorName}
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                      <button type="button" className={`${styles.smallBtn} ${styles.smallBtnBlue}`} onClick={() => openEditQuestion(q)}>
                        Sửa
                      </button>
                      {q.authorId === getAuthSession()?.user.id && (
                        <button type="button" className={styles.smallBtn} onClick={() => requestToggleHidden(q)}>
                          {q.visibility === "HIDDEN" ? "Hiện lại" : "Ẩn"}
                        </button>
                      )}
                      <button
                        type="button"
                        className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                        onClick={() => requestDeleteQuestion(q)}
                      >
                        Xóa
                      </button>
                    </div>
                  </div>

                  {q.contentBlocks.map((b, bi) =>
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

                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 8 }}>
                    {q.options.map((o) => {
                      const isRight = rightSet.has(o.id);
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

                  {q.paramSpec?.enabled && q.paramSpec.vars.length > 0 && (
                    <div
                      style={{
                        display: "flex",
                        flexWrap: "wrap",
                        gap: 6,
                        alignItems: "center",
                        fontSize: "0.84rem",
                        fontWeight: 800,
                        color: "#5e3ca8",
                        background: "#faf7ff",
                        border: "1px solid #dfd1fb",
                        borderRadius: 10,
                        padding: "6px 10px",
                      }}
                    >
                      <span>Biến MSSV:</span>
                      {q.paramSpec.vars.map((v) => (
                        <code
                          key={v.name}
                          style={{
                            background: "#fff",
                            border: "1px solid #d5c2f8",
                            borderRadius: 6,
                            padding: "1px 7px",
                          }}
                        >
                          {v.name} = {v.expr}
                        </code>
                      ))}
                    </div>
                  )}

                  {q.explanation && (
                    <div className={examStyles.explainBox}>💡 Giải thích: {q.explanation}</div>
                  )}
                </article>
              );
            })
          )}

          {totalPages > 1 && (
            <div style={{ display: "flex", justifyContent: "center", gap: 10, paddingTop: 8 }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                ← Trang trước
              </button>
              <span style={{ display: "inline-flex", alignItems: "center", fontWeight: 800 }}>
                {page} / {totalPages}
              </span>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              >
                Trang sau →
              </button>
            </div>
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc câu hỏi">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="q-keyword" className={cardStyles.sidebarLabel}>
              Từ khóa nội dung
            </label>
            <div className={cardStyles.searchWrap}>
              <span className={cardStyles.searchIcon} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="q-keyword"
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Tìm nội dung..."
                className={cardStyles.searchInput}
              />
              {searchQuery && (
                <button
                  type="button"
                  className={cardStyles.searchClear}
                  onClick={() => setSearchQuery("")}
                  aria-label="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Mức độ khó</span>
            <Dropdown
              value={levelFilter}
              options={LEVEL_FILTER_OPTIONS}
              onChange={setLevelFilter}
              ariaLabel="Lọc theo mức độ khó"
            />
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Tác giả</span>
            <Dropdown
              value={authorFilter}
              options={authorFilterOptions}
              onChange={setAuthorFilter}
              ariaLabel="Lọc theo tác giả"
            />
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Trạng thái</span>
            <Dropdown
              value={visibilityFilter}
              options={VISIBILITY_FILTER_OPTIONS}
              onChange={setVisibilityFilter}
              ariaLabel="Lọc theo trạng thái"
            />
          </div>
        </aside>
      </div>
      {confirmAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xác nhận thao tác câu hỏi"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.5)",
            display: "grid",
            placeItems: "center",
            zIndex: 95,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !confirmBusy) setConfirmAction(null);
          }}
        >
          <div className={`${styles.formCard} animate-pop`} style={{ maxWidth: 440, width: "100%", textAlign: "center", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <ChiiBear size={64} mood={confirmAction.type === "delete" ? "worried" : "study"} />
            </div>
            <h2 style={{ margin: 0, fontSize: "1.22rem", fontWeight: 900, color: confirmAction.type === "delete" ? "#9b3342" : "var(--ink)" }}>
              {confirmAction.type === "delete"
                ? "Bạn có chắc muốn xóa câu hỏi này?"
                : confirmAction.type === "hide"
                  ? "Bạn có chắc muốn ẩn câu hỏi này?"
                  : "Bạn có chắc muốn hiện lại câu hỏi này?"}
            </h2>
            <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 600, color: "var(--ink-muted)", lineHeight: 1.5 }}>
              {confirmAction.type === "delete"
                ? "Câu hỏi sẽ bị xóa vĩnh viễn khỏi ngân hàng đề và không thể khôi phục."
                : confirmAction.type === "hide"
                  ? "Câu hỏi sẽ không còn được rút vào các đề thi / lượt luyện tập mới, nhưng lịch sử bài cũ vẫn giữ nguyên."
                  : "Câu hỏi sẽ hiển thị lại và có thể được rút vào các đợt đề mới."}
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 4 }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={confirmBusy}
                onClick={() => setConfirmAction(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={confirmAction.type === "delete" ? "cute-btn cute-btn-danger" : "cute-btn cute-btn-primary"}
                disabled={confirmBusy}
                onClick={() => void executeConfirmedAction()}
              >
                {confirmBusy
                  ? "Đang xử lý..."
                  : confirmAction.type === "delete"
                    ? "Xóa ngay"
                    : confirmAction.type === "hide"
                      ? "Xác nhận ẩn"
                      : "Hiện lại"}
              </button>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <QuestionImportModal
          topicId={topicId}
          topicName={chapterAndTopic.topic.name}
          initialBank={bank}
          onClose={() => setImportOpen(false)}
          onImported={(count) => {
            setImportOpen(false);
            notify(`Đã nhập thành công ${count} câu hỏi vào chủ đề!`);
            void loadAll();
          }}
        />
      )}
    </div>
  );
}

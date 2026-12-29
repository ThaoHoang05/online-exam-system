"use client";

import { ChangeEvent, useMemo, useRef, useState } from "react";
import { LEVEL_LABELS, type DifficultyLevel } from "@/features/student/data";
import { createQuestionsBatch } from "@/lib/questionBankApi";
import {
  downloadSampleQuestionTemplate,
  parseQuestionFile,
  parseQuestionPastedText,
  validateQuestionDraft,
  type ParsedQuestionDraft,
} from "./questionDocParser";
import type { QuestionBankKind } from "./teacherData";
import styles from "./teacher.module.css";

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export function QuestionImportModal({
  topicId,
  topicName,
  initialBank,
  onClose,
  onImported,
}: {
  topicId: string;
  topicName: string;
  initialBank: QuestionBankKind;
  onClose: () => void;
  onImported: (count: number) => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [tab, setTab] = useState<"file" | "paste">("file");
  const [targetBank, setTargetBank] = useState<QuestionBankKind>(initialBank);
  const [defaultDiff, setDefaultDiff] = useState<DifficultyLevel>("MEDIUM");
  const [fileName, setFileName] = useState<string | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [drafts, setDrafts] = useState<ParsedQuestionDraft[]>([]);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const validDrafts = useMemo(() => drafts.filter((d) => d.issues.length === 0), [drafts]);
  const issueCount = drafts.length - validDrafts.length;

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setParsing(true);
    try {
      const parsed = await parseQuestionFile(file, defaultDiff);
      if (parsed.length === 0) {
        setError("Không nhận diện được câu hỏi nào trong file. Hãy kiểm tra định dạng mẫu.");
        setDrafts([]);
        return;
      }
      setFileName(file.name);
      setDrafts(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đọc file đề.");
      setDrafts([]);
    } finally {
      setParsing(false);
    }
  }

  function handleParsePaste() {
    setError(null);
    if (!pasteText.trim()) {
      setError("Vui lòng dán nội dung câu hỏi trước.");
      return;
    }
    const parsed = parseQuestionPastedText(pasteText, defaultDiff);
    if (parsed.length === 0) {
      setError("Không nhận diện được câu hỏi nào. Hãy thử theo định dạng mẫu bên dưới.");
      setDrafts([]);
      return;
    }
    setFileName("Văn bản đã dán");
    setDrafts(parsed);
  }

  function updateDraft(id: string, updater: (d: ParsedQuestionDraft) => ParsedQuestionDraft) {
    setDrafts((prev) =>
      prev.map((d) => {
        if (d.id !== id) return d;
        const next = updater(d);
        return { ...next, issues: validateQuestionDraft(next) };
      })
    );
  }

  function toggleCorrect(id: string, optIdx: number) {
    updateDraft(id, (d) => {
      const exists = d.correctIndices.includes(optIdx);
      const next = exists
        ? d.correctIndices.filter((i) => i !== optIdx)
        : [...d.correctIndices, optIdx].sort((a, b) => a - b);
      return { ...d, correctIndices: next, sourceHint: "Chỉnh tay" };
    });
  }

  function removeDraft(id: string) {
    setDrafts((prev) => prev.filter((d) => d.id !== id));
  }

  async function handleSaveAll() {
    if (validDrafts.length === 0) {
      setError("Chưa có câu hỏi hợp lệ nào để lưu.");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const payload = validDrafts.map((d) => ({
        topicId,
        bank: targetBank,
        difficulty: d.difficulty,
        contentBlocks: [{ type: "text" as const, value: d.text.trim() }],
        options: d.options.map((text, idx) => ({ id: `o${idx + 1}`, text: text.trim() })),
        answerKey: { optionIds: d.correctIndices.map((idx) => `o${idx + 1}`) },
        explanation: d.explanation.trim() || undefined,
      }));
      const count = await createQuestionsBatch(payload);
      onImported(count);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Lưu câu hỏi vào ngân hàng thất bại.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Nhập câu hỏi từ file Word hoặc PDF"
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
        if (e.target === e.currentTarget && !saving) onClose();
      }}
    >
      <div
        className={`${styles.formCard} animate-pop`}
        style={{ width: "100%", maxWidth: 920, maxHeight: "90dvh", overflowY: "auto", gap: 14 }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.24rem", fontWeight: 900 }}>
              Nhập câu hỏi nhanh từ Word / PDF
            </h2>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Chủ đề đích: <strong>{topicName}</strong>
            </div>
          </div>
          <button type="button" className={styles.smallBtn} onClick={onClose} disabled={saving}>
            ✕ Đóng
          </button>
        </div>

        {/* Config bar */}
        <div className={styles.formGrid2}>
          <label className={styles.field}>
            <span className={styles.label}>Kho lưu câu hỏi</span>
            <select
              className={styles.select}
              value={targetBank}
              onChange={(e) => setTargetBank(e.target.value as QuestionBankKind)}
            >
              <option value="EXAM">Ngân hàng Đề thi (Riêng tư)</option>
              <option value="PRACTICE">Ngân hàng Luyện tập (Công khai SV)</option>
            </select>
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Độ khó mặc định (nếu file không ghi nhãn)</span>
            <select
              className={styles.select}
              value={defaultDiff}
              onChange={(e) => setDefaultDiff(e.target.value as DifficultyLevel)}
            >
              <option value="EASY">Dễ (EASY)</option>
              <option value="MEDIUM">Trung bình (MEDIUM)</option>
              <option value="HARD">Khó (HARD)</option>
            </select>
          </label>
        </div>

        {/* Source tabs */}
        <div className={styles.excelBox} style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "inline-flex", gap: 8 }}>
              <button
                type="button"
                className={`${styles.smallBtn} ${tab === "file" ? styles.smallBtnBlue : ""}`}
                onClick={() => setTab("file")}
              >
                Chọn file (.docx / .pdf / .txt)
              </button>
              <button
                type="button"
                className={`${styles.smallBtn} ${tab === "paste" ? styles.smallBtnBlue : ""}`}
                onClick={() => setTab("paste")}
              >
                Dán văn bản
              </button>
            </div>
            <button type="button" className={styles.smallBtn} onClick={downloadSampleQuestionTemplate}>
              Tải mẫu định dạng
            </button>
          </div>

          {tab === "file" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <input
                ref={fileRef}
                type="file"
                accept=".docx,.pdf,.txt,.md"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
              <button
                type="button"
                className="cute-btn cute-btn-blue"
                disabled={parsing}
                onClick={() => fileRef.current?.click()}
              >
                {parsing ? "Đang đọc file..." : "Chọn file Word / PDF / TXT"}
              </button>
              {fileName && (
                <span style={{ fontWeight: 800, color: "#1d7a52" }}>
                  Đã đọc: {fileName} ({drafts.length} câu)
                </span>
              )}
              <span style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                Word <code>.docx</code> tự nhận diện gạch chân / tô màu / in đậm / dòng <code>Đáp án:</code> / dấu <code>*</code>. PDF dạng text cần dòng <code>Đáp án:</code> hoặc tick tay bên dưới.
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <textarea
                className={styles.textarea}
                style={{ minHeight: 130 }}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Câu 1: [Dễ] Nội dung câu hỏi...\nA. Lựa chọn 1\n*B. Lựa chọn 2\nC. Lựa chọn 3\nD. Lựa chọn 4\nĐáp án: B"}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button type="button" className="cute-btn cute-btn-blue" onClick={handleParsePaste}>
                  Phân tích nội dung
                </button>
              </div>
            </div>
          )}
        </div>

        {error && (
          <div className={styles.alertWarn} role="alert">
            <span>{error}</span>
          </div>
        )}

        {/* Preview & quick-fix list */}
        {drafts.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
              <div style={{ fontWeight: 900, fontSize: "1rem" }}>
                Xem trước: <span style={{ color: "#1d7a52" }}>{validDrafts.length} câu hợp lệ</span>
                {issueCount > 0 && (
                  <span style={{ color: "#b93b4b" }}> · {issueCount} câu cần bổ sung</span>
                )}
              </div>
              <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                Click vào chữ cái A–F để chọn/đổi đáp án đúng ngay tại đây.
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10, maxHeight: 360, overflowY: "auto", paddingRight: 4 }}>
              {drafts.map((d, idx) => {
                const hasIssue = d.issues.length > 0;
                return (
                  <div
                    key={d.id}
                    style={{
                      padding: 12,
                      borderRadius: 14,
                      background: hasIssue ? "#fff6f7" : "var(--bg-cream)",
                      border: `1.5px solid ${hasIssue ? "#e78995" : "var(--border)"}`,
                      display: "flex",
                      flexDirection: "column",
                      gap: 8,
                    }}
                  >
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <div style={{ display: "inline-flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong>Câu #{idx + 1}</strong>
                        <select
                          className={styles.select}
                          style={{ padding: "3px 8px", fontSize: "0.82rem" }}
                          value={d.difficulty}
                          onChange={(e) => updateDraft(d.id, (cur) => ({ ...cur, difficulty: e.target.value as DifficultyLevel }))}
                        >
                          <option value="EASY">{LEVEL_LABELS.EASY}</option>
                          <option value="MEDIUM">{LEVEL_LABELS.MEDIUM}</option>
                          <option value="HARD">{LEVEL_LABELS.HARD}</option>
                        </select>
                        {d.sourceHint && (
                          <span className="cute-badge" style={{ background: "#e9f7fd", color: "#1e6f91", borderColor: "#9fd6ee", fontSize: "0.76rem" }}>
                            {d.sourceHint}
                          </span>
                        )}
                      </div>
                      <button
                        type="button"
                        className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                        onClick={() => removeDraft(d.id)}
                      >
                        Bỏ câu
                      </button>
                    </div>

                    <div style={{ fontWeight: 700, fontSize: "0.94rem", whiteSpace: "pre-wrap" }}>{d.text}</div>

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 6 }}>
                      {d.options.map((opt, oi) => {
                        const isCorrect = d.correctIndices.includes(oi);
                        return (
                          <button
                            key={oi}
                            type="button"
                            onClick={() => toggleCorrect(d.id, oi)}
                            style={{
                              textAlign: "left",
                              padding: "6px 10px",
                              borderRadius: 10,
                              border: `1.5px solid ${isCorrect ? "#2f9e71" : "var(--border)"}`,
                              background: isCorrect ? "#e9faf2" : "#fff",
                              fontWeight: isCorrect ? 800 : 600,
                              fontSize: "0.86rem",
                              cursor: "pointer",
                            }}
                          >
                            <strong>{LETTERS[oi] ?? oi + 1}.</strong> {opt} {isCorrect ? "✓" : ""}
                          </button>
                        );
                      })}
                    </div>

                    {hasIssue && (
                      <div style={{ fontSize: "0.82rem", fontWeight: 800, color: "#b93b4b" }}>
                        ⚠ {d.issues.join(" · ")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
          <button type="button" className="cute-btn cute-btn-soft" disabled={saving} onClick={onClose}>
            Hủy
          </button>
          <button
            type="button"
            className="cute-btn cute-btn-primary"
            disabled={saving || validDrafts.length === 0}
            onClick={() => void handleSaveAll()}
          >
            {saving ? "Đang lưu..." : `Lưu ${validDrafts.length} câu hỏi hợp lệ`}
          </button>
        </div>
      </div>
    </div>
  );
}

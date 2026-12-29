"use client";

import { ChangeEvent, useRef, useState } from "react";
import { type DifficultyLevel } from "@/features/student/data";
import { createQuestionsBatch } from "@/lib/questionBankApi";
import {
  downloadSampleQuestionTemplate,
  parseQuestionFile,
  parseQuestionPastedText,
  type ParsedQuestionDraft,
} from "./questionDocParser";
import type { QuestionBankKind } from "./teacherData";
import styles from "./teacher.module.css";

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
  const [pasteText, setPasteText] = useState("");
  const [skipped, setSkipped] = useState<ParsedQuestionDraft[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedCount, setSavedCount] = useState<number | null>(null);

  async function saveScannedQuestions(parsed: ParsedQuestionDraft[]) {
    if (parsed.length === 0) {
      setError("Không nhận diện được câu hỏi nào. Hãy kiểm tra định dạng mẫu.");
      return;
    }

    const valid = parsed.filter((d) => d.issues.length === 0);
    const bad = parsed.filter((d) => d.issues.length > 0);
    setSkipped(bad);

    if (valid.length === 0) {
      setError(`Đã quét được ${parsed.length} câu nhưng chưa có câu nào hợp lệ (xem lý do bên dưới).`);
      return;
    }

    const payload = valid.map((d) => ({
      topicId,
      bank: targetBank,
      difficulty: d.difficulty,
      contentBlocks: [{ type: "text" as const, value: d.text.trim() }],
      options: d.options.map((text, idx) => ({ id: `o${idx + 1}`, text: text.trim() })),
      answerKey: { optionIds: d.correctIndices.map((idx) => `o${idx + 1}`) },
      explanation: d.explanation.trim() || undefined,
    }));

    const count = await createQuestionsBatch(payload);
    setSavedCount(count);
    if (bad.length === 0) {
      onImported(count);
    }
  }

  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setSkipped([]);
    setSavedCount(null);
    setBusy(true);
    try {
      // Mặc định độ khó EASY ("Dễ") theo yêu cầu; GV cần sửa câu nào sẽ bấm Sửa trên popup của câu đó.
      const defaultDifficulty: DifficultyLevel = "EASY";
      const parsed = await parseQuestionFile(file, defaultDifficulty);
      await saveScannedQuestions(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể đọc hoặc lưu file đề.");
    } finally {
      setBusy(false);
    }
  }

  async function handlePasteImport() {
    setError(null);
    setSkipped([]);
    setSavedCount(null);
    if (!pasteText.trim()) {
      setError("Vui lòng dán nội dung câu hỏi trước.");
      return;
    }
    setBusy(true);
    try {
      const parsed = parseQuestionPastedText(pasteText, "EASY");
      await saveScannedQuestions(parsed);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không thể phân tích hoặc lưu nội dung.");
    } finally {
      setBusy(false);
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
        if (e.target === e.currentTarget && !busy) {
          if (savedCount && savedCount > 0) onImported(savedCount);
          else onClose();
        }
      }}
    >
      <div
        className={`${styles.formCard} animate-pop`}
        style={{ width: "100%", maxWidth: 640, maxHeight: "90dvh", overflowY: "auto", gap: 14 }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: "1.22rem", fontWeight: 900 }}>
              Nhập câu hỏi nhanh từ Word / PDF
            </h2>
            <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Chủ đề: <strong>{topicName}</strong> · Mặc định lưu mức độ <strong>Dễ</strong>
            </div>
          </div>
          <button
            type="button"
            className={styles.smallBtn}
            onClick={() => (savedCount && savedCount > 0 ? onImported(savedCount) : onClose())}
            disabled={busy}
          >
            ✕ Đóng
          </button>
        </div>

        <label className={styles.field}>
          <span className={styles.label}>Kho lưu câu hỏi</span>
          <select
            className={styles.select}
            value={targetBank}
            onChange={(e) => setTargetBank(e.target.value as QuestionBankKind)}
            disabled={busy}
          >
            <option value="EXAM">Ngân hàng Đề thi (riêng tư)</option>
            <option value="PRACTICE">Ngân hàng Luyện tập (công khai SV)</option>
          </select>
        </label>

        <div className={styles.excelBox} style={{ flexDirection: "column", alignItems: "stretch", gap: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <div style={{ display: "inline-flex", gap: 8 }}>
              <button
                type="button"
                className={`${styles.smallBtn} ${tab === "file" ? styles.smallBtnBlue : ""}`}
                onClick={() => setTab("file")}
                disabled={busy}
              >
                Chọn file (.docx / .pdf / .txt)
              </button>
              <button
                type="button"
                className={`${styles.smallBtn} ${tab === "paste" ? styles.smallBtnBlue : ""}`}
                onClick={() => setTab("paste")}
                disabled={busy}
              >
                Dán văn bản
              </button>
            </div>
            <button type="button" className={styles.smallBtn} onClick={downloadSampleQuestionTemplate}>
              Tải mẫu định dạng
            </button>
          </div>

          {tab === "file" ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <input
                ref={fileRef}
                type="file"
                accept=".docx,.pdf,.txt,.md"
                onChange={handleFileChange}
                style={{ display: "none" }}
              />
              <button
                type="button"
                className="cute-btn cute-btn-primary"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                style={{ alignSelf: "flex-start" }}
              >
                {busy ? "Đang quét & lưu..." : "Chọn file để quét và lưu ngay"}
              </button>
              <span style={{ fontSize: "0.84rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                Quét được câu nào hợp lệ sẽ lưu thẳng vào chủ đề (mặc định độ khó <strong>Dễ</strong>). Cần chỉnh câu nào thì bấm <strong>Sửa</strong> trên pop-up của câu đó.
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              <textarea
                className={styles.textarea}
                style={{ minHeight: 150 }}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                placeholder={"Câu 1: Nội dung câu hỏi...\nA. Lựa chọn 1\n*B. Lựa chọn 2\nC. Lựa chọn 3\nD. Lựa chọn 4\nĐáp án: B"}
                disabled={busy}
              />
              <div style={{ display: "flex", justifyContent: "flex-end" }}>
                <button
                  type="button"
                  className="cute-btn cute-btn-primary"
                  disabled={busy}
                  onClick={() => void handlePasteImport()}
                >
                  {busy ? "Đang quét & lưu..." : "Quét và lưu ngay"}
                </button>
              </div>
            </div>
          )}
        </div>

        {savedCount !== null && savedCount > 0 && (
          <div className={styles.alertSuccess}>
            ✓ Đã lưu thẳng <strong>{savedCount} câu hỏi</strong> vào chủ đề!
          </div>
        )}

        {error && (
          <div className={styles.alertWarn} role="alert">
            <span>{error}</span>
          </div>
        )}

        {skipped.length > 0 && (
          <div className={styles.previewBox} style={{ background: "var(--danger-soft)", borderColor: "#f2adb6" }}>
            <div style={{ fontWeight: 900, color: "#a93241" }}>
              Bỏ qua {skipped.length} câu chưa hợp lệ:
            </div>
            <ul style={{ margin: 0, paddingLeft: 20, color: "#a93241", fontWeight: 700, fontSize: "0.86rem", maxHeight: 160, overflowY: "auto" }}>
              {skipped.map((d, i) => (
                <li key={i}>
                  <strong>Câu #{d.index}:</strong> {d.text.slice(0, 60) || "(trống)"} — {d.issues.join(", ")}
                </li>
              ))}
            </ul>
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button
                type="button"
                className="cute-btn cute-btn-blue"
                onClick={() => (savedCount && savedCount > 0 ? onImported(savedCount) : onClose())}
              >
                Đóng &amp; làm mới danh sách
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

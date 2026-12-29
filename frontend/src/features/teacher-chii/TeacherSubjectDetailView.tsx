"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, type DifficultyLevel } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import { createQuestionsBatch, listCatalog, type CatalogSubject } from "@/lib/questionBankApi";
import styles from "./teacher.module.css";
import { type QuestionBankKind } from "./teacherData";

export function TeacherSubjectDetailView({ subjectId }: { subjectId: string }) {
  const searchParams = useSearchParams();
  const initialBank: QuestionBankKind = searchParams.get("bank") === "PRACTICE" ? "PRACTICE" : "EXAM";

  const [bank, setBank] = useState<QuestionBankKind>(initialBank);
  const [subject, setSubject] = useState<CatalogSubject | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [openChapterId, setOpenChapterId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  async function refresh(selectedBank: QuestionBankKind) {
    setLoading(true);
    setError(null);
    try {
      const res = await listCatalog(selectedBank);
      const found = res.subjects.find((s) => s.id === subjectId) ?? null;
      setSubject(found);
      if (found?.chapters[0]) {
        setOpenChapterId((prev) => prev ?? found.chapters[0].id);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải chi tiết môn học.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(bank);
  }, [subjectId, bank]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  async function handleImportQuestionsFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !subject) return;

    const firstTopic = subject.chapters[0]?.topics[0];
    if (!firstTopic) {
      notify("Môn học chưa có chủ đề nào. Vui lòng liên hệ Quản trị viên để thêm chủ đề.");
      return;
    }

    setImporting(true);
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Array<{
        text?: string;
        level?: DifficultyLevel;
        options?: string[];
        correctIndex?: number;
        correctIndices?: number[];
        explanation?: string;
      }>;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        notify("File JSON cần chứa mảng các câu hỏi.");
        return;
      }

      const items = parsed
        .filter((item) => Boolean(item.text?.trim()))
        .map((item) => {
          const rawOpts = (item.options && item.options.length >= 2 ? item.options : ["Đúng", "Sai"]).slice(0, 6);
          const options = rawOpts.map((o, oi) => ({ id: `o${oi + 1}`, text: String(o).trim() }));
          const indices =
            Array.isArray(item.correctIndices) && item.correctIndices.length > 0
              ? item.correctIndices
              : [item.correctIndex ?? 0];
          const optionIds = [...new Set(indices.map((idx) => options[Math.min(options.length - 1, Math.max(0, idx))].id))];

          return {
            topicId: firstTopic.id,
            bank,
            difficulty: (item.level && ["EASY", "MEDIUM", "HARD"].includes(item.level) ? item.level : "MEDIUM") as DifficultyLevel,
            contentBlocks: [{ type: "text" as const, value: String(item.text).trim() }],
            options,
            answerKey: { optionIds },
            explanation: item.explanation?.trim() || undefined,
          };
        });

      const count = await createQuestionsBatch(items);
      notify(`Đã nhập ${count} câu hỏi vào kho ${bank === "EXAM" ? "Đề thi" : "Luyện tập"}!`);
      await refresh(bank);
    } catch (err) {
      notify(err instanceof Error ? err.message : "File không đúng định dạng JSON mẫu.");
    } finally {
      setImporting(false);
    }
  }

  const vis = useMemo(() => subject?.counts.visible ?? { EASY: 0, MEDIUM: 0, HARD: 0, total: 0 }, [subject]);

  if (loading) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={64} mood="study" />
        <p style={{ margin: 0 }}>Đang tải môn học...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={72} mood="worried" />
        <p style={{ margin: 0, color: "#b93b4b" }}>{error}</p>
        <button type="button" className="cute-btn cute-btn-blue" onClick={() => void refresh(bank)}>
          Thử lại
        </button>
      </div>
    );
  }

  if (!subject) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Không tìm thấy môn học này</h2>
        <Link href="/teacher/subjects" className="cute-btn cute-btn-blue">
          ← Quay lại Ngân hàng đề
        </Link>
      </div>
    );
  }

  const accent = ACCENT_STYLES.pink;

  return (
    <div className={cardStyles.detailWrap}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href="/teacher/subjects" className="cute-btn cute-btn-soft">
          ← Tất cả môn học
        </Link>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <input
            ref={importInputRef}
            type="file"
            accept=".json"
            onChange={handleImportQuestionsFile}
            style={{ display: "none" }}
          />
          <button
            type="button"
            className="cute-btn cute-btn-soft"
            disabled={importing}
            onClick={() => importInputRef.current?.click()}
          >
            {importing ? "Đang nhập..." : "Nhập câu hỏi từ file (.json)"}
          </button>
        </div>
      </div>

      <div className={cardStyles.detailTabs} role="tablist" aria-label="Chọn kho câu hỏi">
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

      <article className={`${cardStyles.detailCard} animate-pop`}>
        <div className={cardStyles.detailHeader}>
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 2.8vw, 2.1rem)", fontWeight: 900, lineHeight: 1.25 }}>
              {subject.name}
            </h1>
            <p style={{ margin: "12px 0 0", color: "var(--ink)", fontWeight: 700, fontSize: "1.04rem", lineHeight: 1.5 }}>
              <strong style={{ color: accent.text }}>{vis.total} câu ({bank === "EXAM" ? "Đề thi" : "Luyện tập"})</strong> · Dễ: {vis.EASY} · Trung bình: {vis.MEDIUM} · Khó: {vis.HARD}
            </p>
            <p style={{ margin: "6px 0 0", fontSize: "0.88rem", color: "var(--ink-muted)", fontWeight: 600 }}>
              Danh mục Môn / Chương / Chủ đề do Quản trị viên quản lý (FR-01).
            </p>
          </div>
          <ChiiBear size={72} mood="study" />
        </div>

        <div className={cardStyles.accordion}>
          {subject.chapters.length === 0 ? (
            <p style={{ margin: "12px 0", color: "var(--ink-muted)", fontWeight: 700 }}>
              Môn học này chưa có chương nào.
            </p>
          ) : (
            subject.chapters.map((chapter) => {
              const isOpen = openChapterId === chapter.id;
              return (
                <div key={chapter.id} className={cardStyles.chapterItem}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenChapterId(isOpen ? null : chapter.id)}
                    className={`${cardStyles.chapterBtn} ${isOpen ? cardStyles.chapterBtnOpen : ""}`}
                  >
                    <span>
                      {chapter.name} ({chapter.counts.visible.total} câu)
                    </span>
                    <svg
                      width="20"
                      height="20"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.8"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      className={`${cardStyles.chapterChevron} ${isOpen ? cardStyles.chapterChevronOpen : ""}`}
                      aria-hidden="true"
                    >
                      <polyline points="9 18 15 12 9 6" />
                    </svg>
                  </button>

                  {isOpen && (
                    <div className={cardStyles.topicList}>
                      {chapter.topics.map((topic) => (
                        <Link
                          key={topic.id}
                          href={`/teacher/subjects/${subject.id}/topics/${topic.id}?bank=${bank}`}
                          className={cardStyles.topicLink}
                        >
                          <span>{topic.name}</span>
                          <span className={cardStyles.topicCount}>{topic.counts.visible.total} câu · Quản lý →</span>
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </article>
    </div>
  );
}

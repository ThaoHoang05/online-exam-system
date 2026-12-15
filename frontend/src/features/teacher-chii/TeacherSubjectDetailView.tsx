"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, type DifficultyLevel } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import styles from "./teacher.module.css";
import {
  countSubjectQuestions,
  loadBankQuestions,
  loadBankSubjects,
  saveBankQuestions,
  saveBankSubjects,
  type BankQuestion,
  type BankSubject,
  type QuestionBankKind,
} from "./teacherData";

function SubjectMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={72} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={72} />;
  return <ChiiBear size={72} mood="study" />;
}

export function TeacherSubjectDetailView({ subjectId }: { subjectId: string }) {
  const searchParams = useSearchParams();
  const initialBank: QuestionBankKind = searchParams.get("bank") === "PRACTICE" ? "PRACTICE" : "EXAM";

  const [bank, setBank] = useState<QuestionBankKind>(initialBank);
  const [subjects, setSubjects] = useState<BankSubject[]>([]);
  const [questions, setQuestions] = useState<BankQuestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [openChapterId, setOpenChapterId] = useState<string | null>(null);

  const [addingChapter, setAddingChapter] = useState(false);
  const [newChapterTitle, setNewChapterTitle] = useState("");
  const [addingTopicForChapter, setAddingTopicForChapter] = useState<string | null>(null);
  const [newTopicTitle, setNewTopicTitle] = useState("");
  const [toast, setToast] = useState<string | null>(null);
  const importInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const subs = loadBankSubjects();
    const qs = loadBankQuestions();
    setSubjects(subs);
    setQuestions(qs);
    const found = subs.find((s) => s.id === subjectId);
    if (found?.chapters[0]) setOpenChapterId(found.chapters[0].id);
    setLoaded(true);
  }, [subjectId]);

  const subject = useMemo(() => subjects.find((s) => s.id === subjectId), [subjects, subjectId]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  if (!loaded) return null;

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

  const accent = ACCENT_STYLES[subject.accent];
  const counts = countSubjectQuestions(subject.id, questions, bank);

  function handleAddChapter(e: FormEvent) {
    e.preventDefault();
    if (!newChapterTitle.trim() || !subject) return;
    const newId = `ch-${Date.now()}`;
    const next = subjects.map((s) =>
      s.id === subject.id
        ? { ...s, chapters: [...s.chapters, { id: newId, title: newChapterTitle.trim(), topics: [] }] }
        : s
    );
    setSubjects(next);
    saveBankSubjects(next);
    setOpenChapterId(newId);
    setNewChapterTitle("");
    setAddingChapter(false);
    notify("Đã thêm chương mới!");
  }

  function handleAddTopic(e: FormEvent, chapterId: string) {
    e.preventDefault();
    if (!newTopicTitle.trim() || !subject) return;
    const newTopicId = `t-${Date.now()}`;
    const next = subjects.map((s) =>
      s.id === subject.id
        ? {
            ...s,
            chapters: s.chapters.map((ch) =>
              ch.id === chapterId
                ? { ...ch, topics: [...ch.topics, { id: newTopicId, title: newTopicTitle.trim() }] }
                : ch
            ),
          }
        : s
    );
    setSubjects(next);
    saveBankSubjects(next);
    setNewTopicTitle("");
    setAddingTopicForChapter(null);
    notify("Đã thêm chủ đề mới!");
  }

  async function handleImportQuestionsFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !subject) return;

    const firstCh = subject.chapters[0];
    const firstTopic = firstCh?.topics[0];
    if (!firstCh || !firstTopic) {
      notify("Vui lòng tạo ít nhất 1 chương và 1 chủ đề trước khi nhập file câu hỏi.");
      return;
    }

    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as Array<{
        text?: string;
        level?: DifficultyLevel;
        options?: string[];
        correctIndex?: number;
        explanation?: string;
      }>;
      if (!Array.isArray(parsed) || parsed.length === 0) {
        notify("File JSON cần chứa mảng các câu hỏi.");
        return;
      }

      const imported: BankQuestion[] = parsed
        .filter((item) => Boolean(item.text))
        .map((item, idx) => {
          const opts = (item.options && item.options.length >= 2 ? item.options : ["Đúng", "Sai"]).slice(0, 4);
          const labels = ["A", "B", "C", "D"];
          const qid = `bq-imp-${Date.now()}-${idx}`;
          const mappedOpts = opts.map((o, oi) => ({
            id: `${qid}-o${oi}`,
            label: labels[oi] ?? String(oi + 1),
            content: [{ type: "text" as const, value: String(o) }],
          }));
          const rightIdx = Math.min(mappedOpts.length - 1, Math.max(0, item.correctIndex ?? 0));

          return {
            id: qid,
            subjectId: subject.id,
            chapterId: firstCh.id,
            topicId: firstTopic.id,
            topic: firstTopic.title,
            bank,
            kind: "choice" as const,
            level: item.level && ["EASY", "MEDIUM", "HARD"].includes(item.level) ? item.level : "MEDIUM",
            content: [{ type: "text" as const, value: String(item.text) }],
            options: mappedOpts,
            correctOptionId: mappedOpts[rightIdx].id,
            explanation: item.explanation ?? "",
            hidden: false,
            usedInExam: false,
          };
        });

      const nextQs = [...questions, ...imported];
      setQuestions(nextQs);
      saveBankQuestions(nextQs);
      notify(`Đã nhập ${imported.length} câu hỏi vào kho ${bank === "EXAM" ? "Đề thi" : "Luyện tập"}!`);
    } catch {
      notify("File không đúng định dạng JSON mẫu.");
    }
  }

  return (
    <div className={cardStyles.detailWrap}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href="/teacher/subjects" className="cute-btn cute-btn-soft">
          ← Tất cả môn học
        </Link>

        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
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
            onClick={() => importInputRef.current?.click()}
          >
            Nhập câu hỏi từ file (.json)
          </button>
          <button
            type="button"
            className="cute-btn cute-btn-blue"
            onClick={() => setAddingChapter((v) => !v)}
          >
            + Thêm chương mới
          </button>
        </div>
      </div>

      {/* 2 separate banks inside subject detail too */}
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
              <strong style={{ color: accent.text }}>{counts.total} câu ({bank === "EXAM" ? "Đề thi" : "Luyện tập"})</strong> · Dễ: {counts.byLevel.EASY} · Trung bình: {counts.byLevel.MEDIUM} · Khó: {counts.byLevel.HARD}
            </p>
          </div>
          <SubjectMascot accent={subject.accent} />
        </div>

        {addingChapter && (
          <form onSubmit={handleAddChapter} className={styles.previewBox} style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
            <input
              className={styles.input}
              style={{ flex: 1, minWidth: 240 }}
              value={newChapterTitle}
              onChange={(e) => setNewChapterTitle(e.target.value)}
              placeholder="Ví dụ: Chương 5: Bảo mật tầng giao vận..."
            />
            <button type="submit" className="cute-btn cute-btn-blue">
              Lưu chương
            </button>
            <button type="button" className="cute-btn cute-btn-soft" onClick={() => setAddingChapter(false)}>
              Hủy
            </button>
          </form>
        )}

        <div className={cardStyles.accordion}>
          {subject.chapters.map((chapter) => {
            const isOpen = openChapterId === chapter.id;
            return (
              <div key={chapter.id} className={cardStyles.chapterItem}>
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenChapterId(isOpen ? null : chapter.id)}
                  className={`${cardStyles.chapterBtn} ${isOpen ? cardStyles.chapterBtnOpen : ""}`}
                >
                  <span>{chapter.title}</span>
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
                    {chapter.topics.map((topic) => {
                      const topicQCount = questions.filter(
                        (q) => q.subjectId === subject.id && q.topicId === topic.id && q.bank === bank && !q.hidden
                      ).length;

                      return (
                        <Link
                          key={topic.id}
                          href={`/teacher/subjects/${subject.id}/topics/${topic.id}?bank=${bank}`}
                          className={cardStyles.topicLink}
                        >
                          <span>{topic.title}</span>
                          <span className={cardStyles.topicCount}>{topicQCount} câu · Quản lý →</span>
                        </Link>
                      );
                    })}

                    {addingTopicForChapter === chapter.id ? (
                      <form
                        onSubmit={(e) => handleAddTopic(e, chapter.id)}
                        style={{ display: "flex", gap: 10, padding: "10px 22px", alignItems: "center", flexWrap: "wrap" }}
                      >
                        <input
                          className={styles.input}
                          style={{ flex: 1, minWidth: 220 }}
                          value={newTopicTitle}
                          onChange={(e) => setNewTopicTitle(e.target.value)}
                          placeholder={`${chapter.topics.length + 1}. Tên chủ đề mới...`}
                        />
                        <button type="submit" className={`${styles.smallBtn} ${styles.smallBtnBlue}`}>
                          Lưu chủ đề
                        </button>
                        <button type="button" className={styles.smallBtn} onClick={() => setAddingTopicForChapter(null)}>
                          Hủy
                        </button>
                      </form>
                    ) : (
                      <div style={{ padding: "8px 24px 12px" }}>
                        <button
                          type="button"
                          className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                          onClick={() => {
                            setAddingTopicForChapter(chapter.id);
                            setNewTopicTitle(`${chapter.topics.length + 1}. `);
                          }}
                        >
                          + Thêm chủ đề trong chương này
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </article>
    </div>
  );
}

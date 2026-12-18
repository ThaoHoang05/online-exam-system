"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ChiiBear, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ChiiDropdown, type DropdownOption } from "@/features/student-chii/ChiiDropdown";
import { LEVEL_LABELS, type DifficultyLevel } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import examStyles from "@/features/student-chii/chii-exam.module.css";
import tStyles from "@/features/teacher-chii/teacher.module.css";
import { type QuestionBankKind } from "@/features/teacher-chii/teacherData";
import {
  deleteQuestion,
  listCatalog,
  listQuestions,
  manageCatalog,
  setQuestionVisibility,
  type AuthorSummary,
  type CatalogSubject,
  type QuestionItem,
} from "@/lib/questionBankApi";

const LEVEL_OPTIONS: DropdownOption<"ALL" | DifficultyLevel>[] = [
  { value: "ALL", label: "Tất cả mức độ", dotColor: "#c9b5ae" },
  { value: "EASY", label: "Dễ", dotColor: "#6fd3a6" },
  { value: "MEDIUM", label: "Trung bình", dotColor: "#ffd966" },
  { value: "HARD", label: "Khó", dotColor: "#f06e7d" },
];

const VIS_OPTIONS: DropdownOption<"ALL" | "VISIBLE" | "HIDDEN">[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "VISIBLE", label: "Đang hiển thị", dotColor: "#6fd3a6" },
  { value: "HIDDEN", label: "Đã ẩn", dotColor: "#a3938d" },
];

export function AdminCatalogView() {
  const [tab, setTab] = useState<"CATALOG" | "QUESTIONS">("CATALOG");
  const [bank, setBank] = useState<QuestionBankKind>("EXAM");
  const [subjects, setSubjects] = useState<CatalogSubject[]>([]);
  const [authors, setAuthors] = useState<AuthorSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  // Catalog CRUD state
  const [newSubjectName, setNewSubjectName] = useState("");
  const [addingChapterFor, setAddingChapterFor] = useState<string | null>(null);
  const [newChapterName, setNewChapterName] = useState("");
  const [addingTopicFor, setAddingTopicFor] = useState<string | null>(null);
  const [newTopicName, setNewTopicName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState("");

  // Question moderation state (FR-01, FR-11, FR-12)
  const [qItems, setQItems] = useState<QuestionItem[]>([]);
  const [qTotal, setQTotal] = useState(0);
  const [qPage, setQPage] = useState(1);
  const [qPageSize, setQPageSize] = useState(20);
  const [qLoading, setQLoading] = useState(false);
  const [qKeyword, setQKeyword] = useState("");
  const [qSubjectId, setQSubjectId] = useState<string>("ALL");
  const [qLevel, setQLevel] = useState<"ALL" | DifficultyLevel>("ALL");
  const [qAuthorId, setQAuthorId] = useState<string>("ALL");
  const [qVisibility, setQVisibility] = useState<"ALL" | "VISIBLE" | "HIDDEN">("ALL");

  function notify(msg: string) {
    setErrMsg(null);
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  }

  const refreshCatalog = useCallback(async () => {
    setLoading(true);
    try {
      const res = await listCatalog(bank);
      setSubjects(res.subjects);
      setAuthors(res.authors);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể tải danh mục.");
    } finally {
      setLoading(false);
    }
  }, [bank]);

  const refreshQuestions = useCallback(async () => {
    if (tab !== "QUESTIONS") return;
    setQLoading(true);
    try {
      const res = await listQuestions({
        bank,
        subjectId: qSubjectId === "ALL" ? null : qSubjectId,
        q: qKeyword.trim() || undefined,
        difficulty: qLevel === "ALL" ? null : qLevel,
        authorId: qAuthorId === "ALL" ? null : qAuthorId,
        visibility: qVisibility === "ALL" ? null : qVisibility,
        page: qPage,
      });
      setQItems(res.items);
      setQTotal(res.total);
      setQPageSize(res.pageSize || 20);
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể tải danh sách câu hỏi.");
    } finally {
      setQLoading(false);
    }
  }, [tab, bank, qSubjectId, qKeyword, qLevel, qAuthorId, qVisibility, qPage]);

  useEffect(() => {
    void refreshCatalog();
  }, [refreshCatalog]);

  useEffect(() => {
    void refreshQuestions();
  }, [refreshQuestions]);

  useEffect(() => {
    setQPage(1);
  }, [bank, qSubjectId, qKeyword, qLevel, qAuthorId, qVisibility]);

  async function handleCreateSubject(e: FormEvent) {
    e.preventDefault();
    if (!newSubjectName.trim()) return;
    setErrMsg(null);
    try {
      await manageCatalog({ op: "create", kind: "SUBJECT", name: newSubjectName.trim() });
      setNewSubjectName("");
      notify("Đã thêm môn học mới.");
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể thêm môn học.");
    }
  }

  async function handleCreateChapter(e: FormEvent, subjectId: string) {
    e.preventDefault();
    if (!newChapterName.trim()) return;
    setErrMsg(null);
    try {
      await manageCatalog({ op: "create", kind: "CHAPTER", parentId: subjectId, name: newChapterName.trim() });
      setNewChapterName("");
      setAddingChapterFor(null);
      notify("Đã thêm chương mới.");
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể thêm chương.");
    }
  }

  async function handleCreateTopic(e: FormEvent, chapterId: string) {
    e.preventDefault();
    if (!newTopicName.trim()) return;
    setErrMsg(null);
    try {
      await manageCatalog({ op: "create", kind: "TOPIC", parentId: chapterId, name: newTopicName.trim() });
      setNewTopicName("");
      setAddingTopicFor(null);
      notify("Đã thêm chủ đề mới.");
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể thêm chủ đề.");
    }
  }

  async function handleRename(e: FormEvent, topicId: string) {
    e.preventDefault();
    if (!renameValue.trim()) return;
    setErrMsg(null);
    try {
      await manageCatalog({ op: "update", topicId, name: renameValue.trim() });
      setRenamingId(null);
      setRenameValue("");
      notify("Đã đổi tên danh mục.");
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể đổi tên.");
    }
  }

  async function handleDeleteNode(topicId: string, label: string) {
    setErrMsg(null);
    try {
      await manageCatalog({ op: "delete", topicId });
      notify(`Đã xóa "${label}".`);
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể xóa mục đang được sử dụng.");
    }
  }

  async function handleToggleVisibility(q: QuestionItem) {
    setErrMsg(null);
    try {
      const next = q.visibility === "HIDDEN" ? "VISIBLE" : "HIDDEN";
      await setQuestionVisibility(q.id, next);
      notify(next === "VISIBLE" ? "Đã mở hiển thị câu hỏi." : "Đã ẩn câu hỏi.");
      await refreshQuestions();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể cập nhật trạng thái.");
    }
  }

  async function handleDeleteQuestion(q: QuestionItem) {
    setErrMsg(null);
    if (q.usedInExam) {
      setErrMsg("Câu hỏi đã từng dùng trong bài thi không thể xóa hẳn — hãy dùng nút Ẩn.");
      return;
    }
    try {
      await deleteQuestion(q.id);
      notify("Đã xóa câu hỏi.");
      await refreshQuestions();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể xóa câu hỏi.");
    }
  }

  const subjectOptions: DropdownOption<string>[] = useMemo(
    () => [
      { value: "ALL", label: "Tất cả môn học", dotColor: "#c9b5ae" },
      ...subjects.map((s) => ({ value: s.id, label: s.name, dotColor: "#f06e7d" })),
    ],
    [subjects]
  );

  const authorOptions: DropdownOption<string>[] = useMemo(
    () => [
      { value: "ALL", label: "Tất cả tác giả", dotColor: "#c9b5ae" },
      ...authors.map((a) => ({ value: a.id, label: a.displayName, dotColor: "#6ec6ea" })),
    ],
    [authors]
  );

  const totalPages = Math.max(1, Math.ceil(qTotal / qPageSize));

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Danh mục &amp; Kiểm duyệt ngân hàng đề</h1>
        <UsaBunny size={52} />
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div className={cardStyles.detailTabs} role="tablist" aria-label="Chức năng quản trị ngân hàng đề">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "CATALOG"}
            onClick={() => setTab("CATALOG")}
            className={`${cardStyles.detailTab} ${tab === "CATALOG" ? cardStyles.detailTabActive : ""}`}
          >
            Cây danh mục (Môn · Chương · Chủ đề)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "QUESTIONS"}
            onClick={() => setTab("QUESTIONS")}
            className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${tab === "QUESTIONS" ? cardStyles.detailTabActiveBlue : ""}`}
          >
            Kiểm duyệt câu hỏi
          </button>
        </div>

        <div style={{ display: "flex", gap: 8 }}>
          <button
            type="button"
            className={`${tStyles.smallBtn} ${bank === "EXAM" ? tStyles.smallBtnBlue : ""}`}
            onClick={() => setBank("EXAM")}
          >
            Kho Đề thi
          </button>
          <button
            type="button"
            className={`${tStyles.smallBtn} ${bank === "PRACTICE" ? tStyles.smallBtnBlue : ""}`}
            onClick={() => setBank("PRACTICE")}
          >
            Kho Luyện tập
          </button>
        </div>
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {tab === "CATALOG" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <form onSubmit={handleCreateSubject} className={tStyles.formCard} style={{ flexDirection: "row", alignItems: "center", flexWrap: "wrap" }}>
            <input
              className={tStyles.input}
              style={{ flex: 1, minWidth: 260 }}
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="Tên môn học mới..."
            />
            <button type="submit" className="cute-btn cute-btn-primary">
              + Thêm môn học
            </button>
          </form>

          {loading ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={60} mood="study" />
              <p style={{ margin: 0 }}>Đang tải cây danh mục...</p>
            </div>
          ) : subjects.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={60} mood="sleepy" />
              <p style={{ margin: 0 }}>Chưa có môn học nào.</p>
            </div>
          ) : (
            subjects.map((subj) => (
              <section key={subj.id} className={tStyles.formCard} style={{ gap: 14 }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    {renamingId === subj.id ? (
                      <form onSubmit={(e) => void handleRename(e, subj.id)} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                        <input
                          className={tStyles.input}
                          value={renameValue}
                          onChange={(e) => setRenameValue(e.target.value)}
                        />
                        <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>Lưu</button>
                        <button type="button" className={tStyles.smallBtn} onClick={() => setRenamingId(null)}>Hủy</button>
                      </form>
                    ) : (
                      <h2 style={{ margin: 0, fontSize: "1.22rem", fontWeight: 900 }}>
                        {subj.name}{" "}
                        <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                          ({subj.counts.visible.total} câu hiển thị · {subj.roomCount} phòng)
                        </span>
                      </h2>
                    )}
                  </div>

                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                      onClick={() => {
                        setAddingChapterFor(subj.id);
                        setNewChapterName("");
                      }}
                    >
                      + Thêm chương
                    </button>
                    <button
                      type="button"
                      className={tStyles.smallBtn}
                      onClick={() => {
                        setRenamingId(subj.id);
                        setRenameValue(subj.name);
                      }}
                    >
                      Đổi tên
                    </button>
                    <button
                      type="button"
                      className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                      onClick={() => void handleDeleteNode(subj.id, subj.name)}
                    >
                      Xóa
                    </button>
                  </div>
                </div>

                {addingChapterFor === subj.id && (
                  <form onSubmit={(e) => void handleCreateChapter(e, subj.id)} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                    <input
                      className={tStyles.input}
                      style={{ flex: 1, minWidth: 240 }}
                      value={newChapterName}
                      onChange={(e) => setNewChapterName(e.target.value)}
                      placeholder="Tên chương mới..."
                    />
                    <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>Lưu chương</button>
                    <button type="button" className={tStyles.smallBtn} onClick={() => setAddingChapterFor(null)}>Hủy</button>
                  </form>
                )}

                <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingLeft: 14 }}>
                  {subj.chapters.map((ch) => (
                    <div
                      key={ch.id}
                      style={{
                        padding: "12px 14px",
                        borderRadius: 14,
                        background: "var(--bg-cream)",
                        border: "1.5px solid var(--border)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 8,
                      }}
                    >
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        {renamingId === ch.id ? (
                          <form onSubmit={(e) => void handleRename(e, ch.id)} style={{ display: "flex", gap: 8 }}>
                            <input
                              className={tStyles.input}
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                            />
                            <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>Lưu</button>
                            <button type="button" className={tStyles.smallBtn} onClick={() => setRenamingId(null)}>Hủy</button>
                          </form>
                        ) : (
                          <strong>
                            {ch.name}{" "}
                            <span style={{ fontSize: "0.84rem", color: "var(--ink-muted)", fontWeight: 700 }}>
                              ({ch.counts.visible.total} câu)
                            </span>
                          </strong>
                        )}

                        <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                            onClick={() => {
                              setAddingTopicFor(ch.id);
                              setNewTopicName("");
                            }}
                          >
                            + Thêm chủ đề
                          </button>
                          <button
                            type="button"
                            className={tStyles.smallBtn}
                            onClick={() => {
                              setRenamingId(ch.id);
                              setRenameValue(ch.name);
                            }}
                          >
                            Đổi tên
                          </button>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                            onClick={() => void handleDeleteNode(ch.id, ch.name)}
                          >
                            Xóa
                          </button>
                        </div>
                      </div>

                      {addingTopicFor === ch.id && (
                        <form onSubmit={(e) => void handleCreateTopic(e, ch.id)} style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                          <input
                            className={tStyles.input}
                            style={{ flex: 1, minWidth: 220 }}
                            value={newTopicName}
                            onChange={(e) => setNewTopicName(e.target.value)}
                            placeholder="Tên chủ đề mới..."
                          />
                          <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>Lưu chủ đề</button>
                          <button type="button" className={tStyles.smallBtn} onClick={() => setAddingTopicFor(null)}>Hủy</button>
                        </form>
                      )}

                      <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingLeft: 14 }}>
                        {ch.topics.map((tp) => (
                          <div
                            key={tp.id}
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 8,
                              flexWrap: "wrap",
                              padding: "6px 10px",
                              borderRadius: 10,
                              background: "#fff",
                              border: "1px solid var(--border)",
                            }}
                          >
                            {renamingId === tp.id ? (
                              <form onSubmit={(e) => void handleRename(e, tp.id)} style={{ display: "flex", gap: 8 }}>
                                <input
                                  className={tStyles.input}
                                  value={renameValue}
                                  onChange={(e) => setRenameValue(e.target.value)}
                                />
                                <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>Lưu</button>
                                <button type="button" className={tStyles.smallBtn} onClick={() => setRenamingId(null)}>Hủy</button>
                              </form>
                            ) : (
                              <span>
                                {tp.name}{" "}
                                <span style={{ fontSize: "0.82rem", color: "var(--ink-muted)", fontWeight: 700 }}>
                                  (Hiện: {tp.counts.visible.total} · Ẩn: {tp.counts.hidden.total})
                                </span>
                              </span>
                            )}
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className={tStyles.smallBtn}
                                onClick={() => {
                                  setRenamingId(tp.id);
                                  setRenameValue(tp.name);
                                }}
                              >
                                Đổi tên
                              </button>
                              <button
                                type="button"
                                className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                                onClick={() => void handleDeleteNode(tp.id, tp.name)}
                              >
                                Xóa
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            ))
          )}
        </div>
      ) : (
        <div className={cardStyles.contentLayout}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <span style={{ fontWeight: 800 }}>Tổng: {qTotal} câu khớp bộ lọc</span>
              {totalPages > 1 && (
                <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                  Trang {qPage} / {totalPages}
                </span>
              )}
            </div>

            {qLoading ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={58} mood="study" />
                <p style={{ margin: 0 }}>Đang tải câu hỏi...</p>
              </div>
            ) : qItems.length === 0 ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={64} mood="sleepy" />
                <p style={{ margin: 0 }}>Không có câu hỏi nào khớp bộ lọc.</p>
              </div>
            ) : (
              qItems.map((q, idx) => {
                const rightSet = new Set(q.answerKey.optionIds);
                return (
                  <article
                    key={q.id}
                    className={`${tStyles.qItemCard} ${q.visibility === "HIDDEN" ? tStyles.qItemHidden : ""} animate-pop`}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <span className="cute-badge" style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)", color: "var(--ink)" }}>
                          #{(qPage - 1) * qPageSize + idx + 1} · v{q.version}
                        </span>
                        <span className="cute-badge" style={{ background: "var(--yellow-soft)", color: "#7c5905", borderColor: "#f0be38" }}>
                          {LEVEL_LABELS[q.difficulty]}
                        </span>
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
                          {q.subjectName} · {q.topicName} · GV: {q.authorName}
                        </span>
                      </div>

                      <div style={{ display: "flex", gap: 8 }}>
                        <button type="button" className={tStyles.smallBtn} onClick={() => void handleToggleVisibility(q)}>
                          {q.visibility === "HIDDEN" ? "Hiện lại" : "Ẩn"}
                        </button>
                        <button
                          type="button"
                          className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                          onClick={() => void handleDeleteQuestion(q)}
                        >
                          Xóa
                        </button>
                      </div>
                    </div>

                    {q.contentBlocks.map((b, bi) =>
                      b.type === "code" ? (
                        <pre key={bi} className={examStyles.codeBlock}><code>{b.value}</code></pre>
                      ) : b.type === "image" ? (
                        <img key={bi} src={b.url} alt={b.alt} style={{ maxWidth: "100%", borderRadius: 12 }} />
                      ) : (
                        <p key={bi} style={{ margin: 0, fontSize: "1.04rem", fontWeight: 700 }}>{b.value}</p>
                      )
                    )}

                    <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8 }}>
                      {q.options.map((o) => {
                        const isRight = rightSet.has(o.id);
                        return (
                          <div
                            key={o.id}
                            style={{
                              padding: "8px 12px",
                              borderRadius: 12,
                              border: `1.5px solid ${isRight ? "#74d3a7" : "var(--border)"}`,
                              background: isRight ? "var(--mint-soft)" : "var(--bg-cream)",
                              fontWeight: isRight ? 800 : 600,
                              fontSize: "0.92rem",
                            }}
                          >
                            <strong>{o.label}.</strong> {o.content.map((c) => (c.type === "image" ? c.alt : c.value)).join(" ")}
                            {isRight && " ✓"}
                          </div>
                        );
                      })}
                    </div>
                  </article>
                );
              })
            )}

            {totalPages > 1 && (
              <div style={{ display: "flex", justifyContent: "center", gap: 10, paddingTop: 8 }}>
                <button
                  type="button"
                  className="cute-btn cute-btn-soft"
                  disabled={qPage <= 1}
                  onClick={() => setQPage((p) => Math.max(1, p - 1))}
                >
                  ← Trang trước
                </button>
                <span style={{ display: "inline-flex", alignItems: "center", fontWeight: 800 }}>
                  {qPage} / {totalPages}
                </span>
                <button
                  type="button"
                  className="cute-btn cute-btn-soft"
                  disabled={qPage >= totalPages}
                  onClick={() => setQPage((p) => Math.min(totalPages, p + 1))}
                >
                  Trang sau →
                </button>
              </div>
            )}
          </div>

          <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc kiểm duyệt">
            <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

            <div className={cardStyles.sidebarField}>
              <label htmlFor="admin-q-search" className={cardStyles.sidebarLabel}>Từ khóa</label>
              <input
                id="admin-q-search"
                type="text"
                value={qKeyword}
                onChange={(e) => setQKeyword(e.target.value)}
                placeholder="Tìm nội dung..."
                className={cardStyles.searchInput}
              />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Môn học</span>
              <ChiiDropdown value={qSubjectId} options={subjectOptions} onChange={setQSubjectId} ariaLabel="Lọc theo môn học" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Mức độ</span>
              <ChiiDropdown value={qLevel} options={LEVEL_OPTIONS} onChange={setQLevel} ariaLabel="Lọc theo mức độ" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Tác giả</span>
              <ChiiDropdown value={qAuthorId} options={authorOptions} onChange={setQAuthorId} ariaLabel="Lọc theo tác giả" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Trạng thái</span>
              <ChiiDropdown value={qVisibility} options={VIS_OPTIONS} onChange={setQVisibility} ariaLabel="Lọc theo trạng thái" />
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

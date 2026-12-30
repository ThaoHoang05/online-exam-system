"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { ChiiBear, UsaBunny } from "@/components/mascot/Mascots";
import { Dropdown, type DropdownOption } from "@/features/student/Dropdown";
import { LEVEL_LABELS, type DifficultyLevel } from "@/features/student/data";
import cardStyles from "@/features/student/cards.module.css";
import examStyles from "@/features/student/exam.module.css";
import tStyles from "@/features/teacher/teacher.module.css";
import { type QuestionBankKind } from "@/features/teacher/teacherData";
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
import { SubjectEditModal } from "./SubjectEditModal";

const BANK_OPTIONS: DropdownOption<QuestionBankKind>[] = [
  { value: "EXAM", label: "Kho Đề thi", dotColor: "#ff8fae" },
  { value: "PRACTICE", label: "Kho Luyện tập", dotColor: "#2f96cc" },
];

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

  // Catalog state: ALL subjects collapsed by default
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [newSubjectName, setNewSubjectName] = useState("");
  const [editingSubjectId, setEditingSubjectId] = useState<string | null>(null);
  const [confirmDeleteSubject, setConfirmDeleteSubject] = useState<CatalogSubject | null>(null);
  const [deletingSubject, setDeletingSubject] = useState(false);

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

  async function executeDeleteSubject() {
    if (!confirmDeleteSubject || deletingSubject) return;
    setDeletingSubject(true);
    setErrMsg(null);
    try {
      await manageCatalog({ op: "delete", topicId: confirmDeleteSubject.id });
      notify(`Đã xóa môn học "${confirmDeleteSubject.name}".`);
      setConfirmDeleteSubject(null);
      await refreshCatalog();
    } catch (e) {
      setErrMsg(e instanceof Error ? e.message : "Không thể xóa môn học đang được sử dụng.");
      setConfirmDeleteSubject(null);
    } finally {
      setDeletingSubject(false);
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

  const editingSubject = useMemo(
    () => (editingSubjectId ? subjects.find((s) => s.id === editingSubjectId) ?? null : null),
    [editingSubjectId, subjects]
  );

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

      <div className={cardStyles.detailTabs} role="tablist" aria-label="Chức năng quản trị ngân hàng đề">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "CATALOG"}
          onClick={() => setTab("CATALOG")}
          className={`${cardStyles.detailTab} ${tab === "CATALOG" ? cardStyles.detailTabActive : ""}`}
        >
          Danh mục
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

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {tab === "CATALOG" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <form onSubmit={handleCreateSubject} className={tStyles.formCard} style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16 }}>
            <input
              className={tStyles.input}
              style={{ flex: 1 }}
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
              <p style={{ margin: 0 }}>Đang tải danh mục...</p>
            </div>
          ) : subjects.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={64} mood="sleepy" />
              <p style={{ margin: 0 }}>Chưa có môn học nào.</p>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {subjects.map((subject) => {
                const isOpen = Boolean(expandedIds[subject.id]);
                return (
                  <section
                    key={subject.id}
                    className={tStyles.formCard}
                    style={{ padding: 18, gap: isOpen ? 14 : 0 }}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        onClick={() =>
                          setExpandedIds((prev) => ({ ...prev, [subject.id]: !prev[subject.id] }))
                        }
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 10,
                          background: "transparent",
                          border: "none",
                          padding: 0,
                          cursor: "pointer",
                          textAlign: "left",
                          flex: 1,
                          minWidth: 200,
                        }}
                      >
                        <svg
                          width="20"
                          height="20"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="#76635b"
                          strokeWidth="2.8"
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          style={{
                            transform: isOpen ? "rotate(90deg)" : "rotate(0deg)",
                            transition: "transform 0.16s ease",
                            flexShrink: 0,
                          }}
                          aria-hidden="true"
                        >
                          <polyline points="9 18 15 12 9 6" />
                        </svg>
                        <div>
                          <div style={{ fontWeight: 900, fontSize: "1.18rem", color: "var(--ink)" }}>
                            {subject.name}
                          </div>
                          <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                            {subject.chapters.length} chương · {subject.counts.visible.total} câu hiển thị · {subject.roomCount} phòng
                          </div>
                        </div>
                      </button>

                      {isOpen && (
                        <div style={{ display: "inline-flex", gap: 8 }}>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                            onClick={() => setEditingSubjectId(subject.id)}
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                            onClick={() => setConfirmDeleteSubject(subject)}
                          >
                            Xóa
                          </button>
                        </div>
                      )}
                    </div>

                    {isOpen && (
                      <div style={{ display: "flex", flexDirection: "column", gap: 10, paddingTop: 4 }}>
                        {subject.chapters.length === 0 ? (
                          <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.92rem" }}>
                            Môn học này chưa có chương nào. Nhấn <strong>Sửa</strong> để thêm chương.
                          </p>
                        ) : (
                          subject.chapters.map((ch) => (
                            <div
                              key={ch.id}
                              style={{
                                borderRadius: 14,
                                background: "#fcf8f4",
                                border: "1.5px solid #eadfd8",
                                padding: "12px 16px",
                                display: "flex",
                                flexDirection: "column",
                                gap: 8,
                              }}
                            >
                              <div style={{ fontWeight: 900, fontSize: "1rem", color: "var(--ink)" }}>
                                {ch.name}{" "}
                                <span style={{ color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.88rem" }}>
                                  ({ch.counts.visible.total} câu)
                                </span>
                              </div>
                              <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingLeft: 14 }}>
                                {ch.topics.map((tp) => (
                                  <div
                                    key={tp.id}
                                    style={{
                                      display: "flex",
                                      justifyContent: "space-between",
                                      alignItems: "center",
                                      padding: "7px 12px",
                                      borderRadius: 10,
                                      background: "#fff",
                                      border: "1px solid #ece1da",
                                      fontSize: "0.92rem",
                                      fontWeight: 700,
                                    }}
                                  >
                                    <span>{tp.name}</span>
                                    <span style={{ color: "var(--ink-muted)", fontSize: "0.86rem", whiteSpace: "nowrap" }}>
                                      {tp.counts.visible.total} câu
                                    </span>
                                  </div>
                                ))}
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    )}
                  </section>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        <div className={cardStyles.contentLayout}>
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div style={{ fontWeight: 800, color: "var(--ink)" }}>
              Tổng: {qTotal} câu hỏi ({bank === "EXAM" ? "Kho Đề thi" : "Kho Luyện tập"})
            </div>

            {qLoading ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={58} mood="study" />
                <p style={{ margin: 0 }}>Đang tải câu hỏi...</p>
              </div>
            ) : qItems.length === 0 ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={62} mood="sleepy" />
                <p style={{ margin: 0 }}>Không có câu hỏi nào khớp bộ lọc.</p>
              </div>
            ) : (
              qItems.map((q) => {
                const rightSet = new Set(q.answerKey.optionIds);
                return (
                  <article key={q.id} className={tStyles.formCard} style={{ padding: 20, gap: 12 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                        <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#125173", borderColor: "#9fd4e8" }}>
                          {q.subjectName}
                        </span>
                        <span className="cute-badge" style={{ background: "var(--bg-cream)", borderColor: "var(--border)" }}>
                          {LEVEL_LABELS[q.difficulty]}
                        </span>
                        {q.paramSpec?.enabled && (
                          <span className="cute-badge" style={{ background: "#f2ebff", color: "#5e3ca8", borderColor: "#d3befa" }}>
                            ✨ Tham số MSSV
                          </span>
                        )}
                        <span style={{ fontSize: "0.84rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                          {q.authorName}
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
              <span className={cardStyles.sidebarLabel}>Kho đề</span>
              <Dropdown value={bank} options={BANK_OPTIONS} onChange={setBank} ariaLabel="Lọc theo kho đề" />
            </div>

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
              <Dropdown value={qSubjectId} options={subjectOptions} onChange={setQSubjectId} ariaLabel="Lọc theo môn học" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Mức độ</span>
              <Dropdown value={qLevel} options={LEVEL_OPTIONS} onChange={setQLevel} ariaLabel="Lọc theo mức độ" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Tác giả</span>
              <Dropdown value={qAuthorId} options={authorOptions} onChange={setQAuthorId} ariaLabel="Lọc theo tác giả" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Trạng thái</span>
              <Dropdown value={qVisibility} options={VIS_OPTIONS} onChange={setQVisibility} ariaLabel="Lọc theo trạng thái" />
            </div>
          </aside>
        </div>
      )}

      {editingSubject && (
        <SubjectEditModal
          subject={editingSubject}
          onClose={() => setEditingSubjectId(null)}
          onChanged={refreshCatalog}
        />
      )}

      {confirmDeleteSubject && (
        <div
          role="dialog"
          aria-modal="true"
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
            if (e.target === e.currentTarget && !deletingSubject) setConfirmDeleteSubject(null);
          }}
        >
          <div className={`${tStyles.formCard} animate-pop`} style={{ maxWidth: 440, width: "100%", textAlign: "center", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <ChiiBear size={64} mood="worried" />
            </div>
            <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: "#9b3342" }}>
              Bạn có chắc muốn xóa môn học &quot;{confirmDeleteSubject.name}&quot;?
            </h2>
            <p style={{ margin: 0, fontSize: "0.92rem", fontWeight: 600, color: "var(--ink-muted)", lineHeight: 1.5 }}>
              Chỉ xóa được môn học chưa có chương, câu hỏi hoặc phòng thi liên kết.
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={deletingSubject}
                onClick={() => setConfirmDeleteSubject(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-danger"
                disabled={deletingSubject}
                onClick={() => void executeDeleteSubject()}
              >
                {deletingSubject ? "Đang xóa..." : "Xác nhận xóa"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

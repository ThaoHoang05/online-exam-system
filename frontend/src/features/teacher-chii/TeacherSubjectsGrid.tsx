"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import { listCatalog, type CatalogSubject } from "@/lib/questionBankApi";
import { type QuestionBankKind } from "./teacherData";

const ACCENTS = ["pink", "blue", "yellow", "lavender", "mint"] as const;

function SubjectMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={66} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="happy" />;
}

export function TeacherSubjectsGrid() {
  const [bank, setBank] = useState<QuestionBankKind>("EXAM");
  const [subjects, setSubjects] = useState<CatalogSubject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");

  async function refresh(selectedBank: QuestionBankKind) {
    setLoading(true);
    setError(null);
    try {
      const res = await listCatalog(selectedBank);
      setSubjects(res.subjects);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải danh sách môn học.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void refresh(bank);
  }, [bank]);

  const visibleSubjects = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return subjects;
    return subjects.filter((s) => s.name.toLowerCase().includes(q));
  }, [subjects, query]);

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Ngân hàng đề theo môn học</h1>
      </div>

      {/* 2 kho tách biệt (EXAM vs PRACTICE) */}
      <div className={cardStyles.detailTabs} role="tablist" aria-label="Chọn loại ngân hàng đề">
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

      <div className={cardStyles.contentLayout}>
        <div>
          {loading ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={64} mood="study" />
              <p style={{ margin: 0 }}>Đang tải danh mục môn học...</p>
            </div>
          ) : error ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={64} mood="worried" />
              <p style={{ margin: 0, color: "#b93b4b" }}>{error}</p>
              <button type="button" className="cute-btn cute-btn-blue" onClick={() => void refresh(bank)}>
                Thử lại
              </button>
            </div>
          ) : visibleSubjects.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy môn học nào.</p>
            </div>
          ) : (
            <div className={cardStyles.list}>
              {visibleSubjects.map((subject, idx) => {
                const accentKey = ACCENTS[idx % ACCENTS.length];
                const accent = ACCENT_STYLES[accentKey];
                const vis = subject.counts.visible;
                const topicTotal = subject.chapters.reduce((s, ch) => s + ch.topics.length, 0);

                return (
                  <Link
                    key={subject.id}
                    href={`/teacher/subjects/${subject.id}?bank=${bank}`}
                    className={`${cardStyles.rowCard} animate-pop`}
                  >
                    <div className={cardStyles.rowThumb} style={{ background: accent.bg }}>
                      <SubjectMascot accent={accentKey} />
                    </div>

                    <div className={cardStyles.rowBody}>
                      <div className={cardStyles.rowTitleLine}>
                        <h2 className={cardStyles.rowTitle}>{subject.name}</h2>
                        <span
                          className="cute-badge"
                          style={
                            bank === "EXAM"
                              ? { background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5" }
                              : { background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }
                          }
                        >
                          {bank === "EXAM" ? "Đề thi" : "Luyện tập"}
                        </span>
                      </div>

                      <p className={cardStyles.rowSubjectLine} style={{ color: accent.text }}>
                        {vis.total} câu hiển thị (Dễ {vis.EASY} · TB {vis.MEDIUM} · Khó {vis.HARD})
                      </p>

                      <p className={cardStyles.rowInfoLine}>
                        {subject.chapters.length} chương · {topicTotal} chủ đề
                        {subject.counts.hidden.total > 0 ? ` · ${subject.counts.hidden.total} câu đã ẩn` : ""}
                      </p>
                    </div>
                  </Link>
                );
              })}
            </div>
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Tìm kiếm môn học">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>
          <div className={cardStyles.sidebarField}>
            <label htmlFor="teacher-subject-search" className={cardStyles.sidebarLabel}>
              Tìm kiếm
            </label>
            <div className={cardStyles.searchWrap}>
              <span className={cardStyles.searchIcon} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="teacher-subject-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tìm môn học..."
                className={cardStyles.searchInput}
              />
              {query && (
                <button
                  type="button"
                  className={cardStyles.searchClear}
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div
            style={{
              padding: "12px 14px",
              borderRadius: 16,
              background: bank === "EXAM" ? "var(--pink-soft)" : "var(--blue-soft)",
              border: `2px solid ${bank === "EXAM" ? "#f7c7d5" : "#9fd4e8"}`,
              fontSize: "0.86rem",
              fontWeight: 700,
              color: "var(--ink)",
              lineHeight: 1.45,
            }}
          >
            {bank === "EXAM"
              ? "Câu hỏi ở kho Đề thi được giữ kín, chỉ dùng rút đề cho các phòng thi chính thức."
              : "Câu hỏi ở kho Luyện tập hiển thị công khai để sinh viên tự ôn theo chủ đề."}
          </div>
        </aside>
      </div>
    </div>
  );
}

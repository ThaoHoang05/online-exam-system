"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import {
  countSubjectQuestions,
  INITIAL_BANK_QUESTIONS,
  INITIAL_BANK_SUBJECTS,
  loadBankQuestions,
  loadBankSubjects,
  type BankQuestion,
  type BankSubject,
} from "./teacherData";

function SubjectMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={66} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="happy" />;
}

export function TeacherSubjectsGrid() {
  const [subjects, setSubjects] = useState<BankSubject[]>(INITIAL_BANK_SUBJECTS);
  const [questions, setQuestions] = useState<BankQuestion[]>(INITIAL_BANK_QUESTIONS);
  const [query, setQuery] = useState("");

  useEffect(() => {
    setSubjects(loadBankSubjects());
    setQuestions(loadBankQuestions());
  }, []);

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

      <div className={cardStyles.contentLayout}>
        <div>
          {visibleSubjects.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy môn học nào.</p>
            </div>
          ) : (
            <div className={cardStyles.list}>
              {visibleSubjects.map((subject) => {
                const accent = ACCENT_STYLES[subject.accent];
                const counts = countSubjectQuestions(subject.id, questions);
                const topicTotal = subject.chapters.reduce((s, ch) => s + ch.topics.length, 0);

                return (
                  <Link
                    key={subject.id}
                    href={`/teacher/subjects/${subject.id}`}
                    className={`${cardStyles.rowCard} animate-pop`}
                  >
                    <div className={cardStyles.rowThumb} style={{ background: accent.bg }}>
                      <SubjectMascot accent={subject.accent} />
                    </div>

                    <div className={cardStyles.rowBody}>
                      <div className={cardStyles.rowTitleLine}>
                        <h2 className={cardStyles.rowTitle}>{subject.name}</h2>
                      </div>

                      <p className={cardStyles.rowSubjectLine} style={{ color: accent.text }}>
                        {counts.total} câu (Dễ {counts.byLevel.EASY} · TB {counts.byLevel.MEDIUM} · Khó {counts.byLevel.HARD})
                      </p>

                      <p className={cardStyles.rowInfoLine}>
                        {subject.chapters.length} chương · {topicTotal} chủ đề
                      </p>

                      <p className={cardStyles.rowInfoLine}>
                        Cập nhật gần nhất: {subject.updatedAt}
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
        </aside>
      </div>
    </div>
  );
}

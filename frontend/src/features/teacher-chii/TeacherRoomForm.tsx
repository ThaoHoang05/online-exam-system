"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ChiiDropdown } from "@/features/student-chii/ChiiDropdown";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import styles from "./teacher.module.css";
import {
  INITIAL_BANK_SUBJECTS,
  loadBankSubjects,
  loadTeacherRooms,
  saveTeacherRooms,
  type BankSubject,
  type MatrixRule,
  type TeacherRoom,
} from "./teacherData";

function formatViDateTimeFromInput(isoLocal: string): { display: string; ts: number } {
  const d = new Date(isoLocal);
  if (Number.isNaN(d.getTime())) {
    return { display: "30/12/2026 · 09:00", ts: Date.now() + 86400000 };
  }
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return { display: `${dd}/${mm}/${yyyy} · ${hh}:${min}`, ts: d.getTime() };
}

export function TeacherRoomForm() {
  const router = useRouter();
  const [subjects, setSubjects] = useState<BankSubject[]>(INITIAL_BANK_SUBJECTS);
  const [name, setName] = useState("");
  const [subjectId, setSubjectId] = useState<string>(INITIAL_BANK_SUBJECTS[0].id);
  const [openIso, setOpenIso] = useState("2026-12-30T09:00");
  const [closeIso, setCloseIso] = useState("2026-12-30T10:30");
  const [durationMin, setDurationMin] = useState(45);
  const [drawLeadMin, setDrawLeadMin] = useState(10);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [allowReview, setAllowReview] = useState(true);
  const [matrixMap, setMatrixMap] = useState<Record<string, { easy: number; medium: number; hard: number }>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSubjects(loadBankSubjects());
  }, []);

  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? subjects[0],
    [subjects, subjectId]
  );

  const flatTopics = useMemo(
    () =>
      currentSubject.chapters.flatMap((ch) =>
        ch.topics.map((t) => ({ id: t.id, title: t.title, chapterTitle: ch.title }))
      ),
    [currentSubject]
  );

  // Default 2 questions on first topic when switching subject if empty
  useEffect(() => {
    if (flatTopics.length === 0) return;
    setMatrixMap((prev) => {
      const hasAny = flatTopics.some((t) => prev[t.id]);
      if (hasAny) return prev;
      return {
        ...prev,
        [flatTopics[0].id]: { easy: 2, medium: 2, hard: 1 },
      };
    });
  }, [flatTopics]);

  const totalQuestions = useMemo(() => {
    return flatTopics.reduce((sum, t) => {
      const cell = matrixMap[t.id];
      if (!cell) return sum;
      return sum + (cell.easy || 0) + (cell.medium || 0) + (cell.hard || 0);
    }, 0);
  }, [flatTopics, matrixMap]);

  function updateCell(topicId: string, field: "easy" | "medium" | "hard", raw: string) {
    const val = Math.max(0, Math.min(50, Number(raw) || 0));
    setMatrixMap((prev) => {
      const cur = prev[topicId] ?? { easy: 0, medium: 0, hard: 0 };
      return { ...prev, [topicId]: { ...cur, [field]: val } };
    });
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);

    if (!name.trim()) {
      setError("Vui lòng nhập tên phòng thi.");
      return;
    }
    if (durationMin < 5 || durationMin > 180) {
      setError("Thời lượng làm bài cần nằm trong khoảng 5 – 180 phút.");
      return;
    }
    if (totalQuestions <= 0) {
      setError("Ma trận đề cần có ít nhất 1 câu hỏi.");
      return;
    }

    const openParsed = formatViDateTimeFromInput(openIso);
    const closeParsed = formatViDateTimeFromInput(closeIso);
    if (closeParsed.ts <= openParsed.ts) {
      setError("Thời gian đóng phòng phải sau thời gian mở phòng.");
      return;
    }

    const matrix: MatrixRule[] = flatTopics
      .map((t) => {
        const c = matrixMap[t.id] ?? { easy: 0, medium: 0, hard: 0 };
        return { topicId: t.id, topicTitle: t.title, easy: c.easy, medium: c.medium, hard: c.hard };
      })
      .filter((r) => r.easy + r.medium + r.hard > 0);

    const rooms = loadTeacherRooms();
    const newId = `troom-${Date.now()}`;
    const codePrefix = currentSubject.name
      .split(" ")
      .map((w) => w[0]?.toUpperCase() ?? "")
      .join("")
      .slice(0, 4);

    const newRoom: TeacherRoom = {
      id: newId,
      code: `${codePrefix}-${String(rooms.length + 1).padStart(2, "0")}`,
      name: name.trim(),
      subjectId: currentSubject.id,
      subjectName: currentSubject.name,
      accent: currentSubject.accent,
      status: "WAITING",
      openAt: openParsed.display,
      openAtTs: openParsed.ts,
      closeAt: closeParsed.display,
      durationMin,
      drawLeadMin,
      shuffleQuestions,
      allowReview,
      maxParticipants: 50,
      numQuestions: totalQuestions,
      matrix,
      students: [],
    };

    saveTeacherRooms([...rooms, newRoom]);
    router.push(`/teacher/rooms/${newId}`);
  }

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Tạo phòng thi mới</h1>
        <Link href="/teacher/rooms" className="cute-btn cute-btn-soft">
          ← Hủy
        </Link>
      </div>

      <form onSubmit={handleSubmit} className={`${styles.formCard} animate-pop`}>
        <div className={styles.formGrid2}>
          <label className={styles.field}>
            <span className={styles.label}>Tên phòng thi</span>
            <input
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Giữa kỳ Lập trình mạng - Nhóm 1"
            />
          </label>

          <div className={styles.field}>
            <span className={styles.label}>Môn học</span>
            <ChiiDropdown
              value={subjectId}
              options={subjects.map((s) => ({ value: s.id, label: s.name }))}
              onChange={setSubjectId}
              ariaLabel="Chọn môn học"
            />
          </div>
        </div>

        <div className={styles.formGrid2}>
          <label className={styles.field}>
            <span className={styles.label}>Thời gian mở phòng</span>
            <input
              type="datetime-local"
              className={styles.input}
              value={openIso}
              onChange={(e) => setOpenIso(e.target.value)}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Thời gian đóng phòng</span>
            <input
              type="datetime-local"
              className={styles.input}
              value={closeIso}
              onChange={(e) => setCloseIso(e.target.value)}
            />
          </label>
        </div>

        <div className={styles.formGrid2}>
          <label className={styles.field}>
            <span className={styles.label}>Thời lượng làm bài (phút)</span>
            <input
              type="number"
              min={5}
              max={180}
              className={styles.input}
              value={durationMin}
              onChange={(e) => setDurationMin(Number(e.target.value) || 0)}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Thời điểm rút &amp; niêm phong đề trước giờ thi</span>
            <select
              className={styles.select}
              value={drawLeadMin}
              onChange={(e) => setDrawLeadMin(Number(e.target.value))}
            >
              <option value={5}>5 phút trước giờ mở</option>
              <option value={10}>10 phút trước giờ mở (Mặc định)</option>
              <option value={15}>15 phút trước giờ mở</option>
            </select>
          </label>
        </div>

        <div className={styles.checkRow}>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={shuffleQuestions}
              onChange={(e) => setShuffleQuestions(e.target.checked)}
            />
            <span>Đảo ngẫu nhiên thứ tự câu hỏi và đáp án cho từng thí sinh</span>
          </label>

          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              className={styles.checkbox}
              checked={allowReview}
              onChange={(e) => setAllowReview(e.target.checked)}
            />
            <span>Cho phép sinh viên xem lại chi tiết bài làm sau khi thi</span>
          </label>
        </div>

        <div className={styles.field}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <span className={styles.label} style={{ fontSize: "1.06rem" }}>
              Ma trận đề thi theo chủ đề × độ khó
            </span>
            <span className="cute-badge" style={{ background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5", fontSize: "0.92rem", padding: "5px 14px" }}>
              Tổng số câu mỗi đề: {totalQuestions} câu
            </span>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Chương / Chủ đề</th>
                  <th style={{ width: 110, textAlign: "center" }}>Dễ</th>
                  <th style={{ width: 110, textAlign: "center" }}>Trung bình</th>
                  <th style={{ width: 110, textAlign: "center" }}>Khó</th>
                </tr>
              </thead>
              <tbody>
                {flatTopics.map((topic) => {
                  const cell = matrixMap[topic.id] ?? { easy: 0, medium: 0, hard: 0 };
                  return (
                    <tr key={topic.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{topic.title}</div>
                        <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>{topic.chapterTitle}</div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          className={styles.numCellInput}
                          value={cell.easy}
                          onChange={(e) => updateCell(topic.id, "easy", e.target.value)}
                          aria-label={`${topic.title} - Dễ`}
                        />
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          className={styles.numCellInput}
                          value={cell.medium}
                          onChange={(e) => updateCell(topic.id, "medium", e.target.value)}
                          aria-label={`${topic.title} - Trung bình`}
                        />
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={50}
                          className={styles.numCellInput}
                          value={cell.hard}
                          onChange={(e) => updateCell(topic.id, "hard", e.target.value)}
                          aria-label={`${topic.title} - Khó`}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {error && (
          <div className={styles.alertWarn} role="alert">
            <span>{error}</span>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          <Link href="/teacher/rooms" className="cute-btn cute-btn-soft">
            Hủy
          </Link>
          <button type="submit" className="cute-btn cute-btn-primary">
            Tạo phòng &amp; sang thêm thí sinh →
          </button>
        </div>
      </form>
    </div>
  );
}

"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormEvent, useEffect, useMemo, useState } from "react";
import { ChiiDropdown } from "@/features/student-chii/ChiiDropdown";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import {
  checkExamMatrix,
  listCatalog,
  type CatalogSubject,
  type MatrixCheckResult,
} from "@/lib/questionBankApi";
import styles from "./teacher.module.css";
import {
  loadTeacherRooms,
  saveTeacherRooms,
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

const DIFF_LABELS = { EASY: "Dễ", MEDIUM: "Trung bình", HARD: "Khó" } as const;

export function TeacherRoomForm() {
  const router = useRouter();
  const [subjects, setSubjects] = useState<CatalogSubject[]>([]);
  const [name, setName] = useState("");
  const [subjectId, setSubjectId] = useState<string>("");
  const [openIso, setOpenIso] = useState("2026-12-30T09:00");
  const [closeIso, setCloseIso] = useState("2026-12-30T10:30");
  const [durationMin, setDurationMin] = useState(45);
  const [drawLeadMin, setDrawLeadMin] = useState(10);
  const [shuffleQuestions, setShuffleQuestions] = useState(true);
  const [allowReview, setAllowReview] = useState(true);
  const [matrixMap, setMatrixMap] = useState<Record<string, { easy: number; medium: number; hard: number }>>({});
  const [matrixResult, setMatrixResult] = useState<MatrixCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listCatalog("EXAM")
      .then((res) => {
        setSubjects(res.subjects);
        if (res.subjects[0]) setSubjectId(res.subjects[0].id);
      })
      .catch(() => {});
  }, []);

  const currentSubject = useMemo(
    () => subjects.find((s) => s.id === subjectId) ?? subjects[0] ?? null,
    [subjects, subjectId]
  );

  const flatTopics = useMemo(() => {
    if (!currentSubject) return [];
    return currentSubject.chapters.flatMap((ch) =>
      ch.topics.map((t) => ({
        id: t.id,
        title: t.name,
        chapterTitle: ch.name,
        avail: t.counts.visible,
      }))
    );
  }, [currentSubject]);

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
    setMatrixResult(null);
    setMatrixMap((prev) => {
      const cur = prev[topicId] ?? { easy: 0, medium: 0, hard: 0 };
      return { ...prev, [topicId]: { ...cur, [field]: val } };
    });
  }

  function buildMatrixPayload() {
    return flatTopics
      .map((t) => {
        const c = matrixMap[t.id] ?? { easy: 0, medium: 0, hard: 0 };
        return { topicId: t.id, easy: c.easy, medium: c.medium, hard: c.hard };
      })
      .filter((r) => r.easy + r.medium + r.hard > 0);
  }

  async function runMatrixCheck(): Promise<boolean> {
    const payload = buildMatrixPayload();
    if (payload.length === 0) {
      setError("Ma trận đề cần có ít nhất 1 câu hỏi.");
      return false;
    }
    setChecking(true);
    try {
      const res = await checkExamMatrix("EXAM", payload);
      setMatrixResult(res);
      if (!res.ok) {
        const first = res.shortages[0];
        setError(
          `Ngân hàng thiếu câu hỏi: ${first.topicName} · ${DIFF_LABELS[first.difficulty]}: cần ${first.needed}, có ${first.available} (thiếu ${first.missing}).`
        );
        return false;
      }
      return true;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể kiểm tra cơ cấu đề.");
      return false;
    } finally {
      setChecking(false);
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!currentSubject) return;

    if (!name.trim()) {
      setError("Vui lòng nhập tên phòng thi.");
      return;
    }
    if (durationMin < 5 || durationMin > 180) {
      setError("Thời lượng làm bài cần nằm trong khoảng 5 – 180 phút.");
      return;
    }
    if (totalQuestions < 5 || totalQuestions > 100) {
      setError("Tổng số câu một đề cần nằm trong khoảng 5 – 100 câu (FR-17).");
      return;
    }

    const openParsed = formatViDateTimeFromInput(openIso);
    const closeParsed = formatViDateTimeFromInput(closeIso);
    if (closeParsed.ts <= openParsed.ts) {
      setError("Thời gian đóng phòng phải sau thời gian mở phòng.");
      return;
    }

    const matrixOk = await runMatrixCheck();
    if (!matrixOk) return;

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
      accent: "pink",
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
              onChange={(val) => {
                setSubjectId(val);
                setMatrixResult(null);
              }}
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
              Ma trận đề thi theo chủ đề × độ khó (5–100 câu)
            </span>
            <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
              <button
                type="button"
                className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                disabled={checking}
                onClick={() => {
                  setError(null);
                  void runMatrixCheck();
                }}
              >
                {checking ? "Đang kiểm tra..." : "Kiểm tra đủ câu"}
              </button>
              <span className="cute-badge" style={{ background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5", fontSize: "0.92rem", padding: "5px 14px" }}>
                Tổng: {totalQuestions} câu
              </span>
            </div>
          </div>

          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Chương / Chủ đề</th>
                  <th style={{ width: 135, textAlign: "center" }}>Dễ</th>
                  <th style={{ width: 135, textAlign: "center" }}>Trung bình</th>
                  <th style={{ width: 135, textAlign: "center" }}>Khó</th>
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
                      {(["easy", "medium", "hard"] as const).map((field) => {
                        const availKey = field.toUpperCase() as "EASY" | "MEDIUM" | "HARD";
                        const avail = topic.avail[availKey];
                        const over = cell[field] > avail;
                        return (
                          <td key={field} style={{ textAlign: "center" }}>
                            <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                              <input
                                type="number"
                                min={0}
                                max={50}
                                className={styles.numCellInput}
                                style={over ? { borderColor: "#d94f62", background: "#fff0f2", color: "#b93b4b" } : undefined}
                                value={cell[field]}
                                onChange={(e) => updateCell(topic.id, field, e.target.value)}
                                aria-label={`${topic.title} - ${DIFF_LABELS[availKey]}`}
                              />
                              <span style={{ fontSize: "0.8rem", fontWeight: 700, color: over ? "#b93b4b" : "var(--ink-muted)" }}>
                                /{avail}
                              </span>
                            </div>
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {matrixResult && matrixResult.ok && (
            <div className={styles.alertSuccess}>
              ✓ Ngân hàng đủ câu cho toàn bộ {matrixResult.totalRequested} câu đã chọn.
            </div>
          )}

          {matrixResult && !matrixResult.ok && (
            <div className={styles.alertWarn} role="alert">
              <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                <strong>Thiếu câu hỏi trong ngân hàng Đề thi:</strong>
                {matrixResult.shortages.map((s) => (
                  <span key={`${s.topicId}-${s.difficulty}`}>
                    • {s.topicName} · {DIFF_LABELS[s.difficulty]}: cần {s.needed}, có {s.available} (thiếu {s.missing})
                  </span>
                ))}
              </div>
            </div>
          )}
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
          <button type="submit" className="cute-btn cute-btn-primary" disabled={checking}>
            Tạo phòng &amp; sang thêm thí sinh →
          </button>
        </div>
      </form>
    </div>
  );
}

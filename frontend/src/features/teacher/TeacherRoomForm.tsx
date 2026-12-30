"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { Dropdown } from "@/features/student/Dropdown";
import cardStyles from "@/features/student/cards.module.css";
import {
  checkExamMatrix,
  listCatalog,
  type CatalogSubject,
  type MatrixCheckResult,
} from "@/lib/questionBankApi";
import {
  createRoomBatch,
  formatViDateTime,
  previewBatchSplit,
  ROOM_LIMITS,
  toDateTimeLocalValue,
  updateRoomConfig,
  type RoomDetail,
  type RosterImportError,
} from "@/lib/roomApi";
import { downloadSampleRosterCsv, parseRosterFile, validateAndMapRows } from "./excelParser";
import { UnknownStudentsAlert } from "./UnknownStudentsAlert";
import styles from "./teacher.module.css";

export const DIFF_LABELS = { EASY: "Dễ", MEDIUM: "Trung bình", HARD: "Khó" } as const;

type StudentInputRow = {
  studentCode: string;
  fullName?: string;
  email?: string;
  row?: number;
};

function parseMssvText(raw: string): StudentInputRow[] {
  return raw
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((code, idx) => ({ studentCode: code, row: idx + 1 }));
}

function findDuplicateCodes(rows: StudentInputRow[]): string[] {
  const seen = new Set<string>();
  const dups = new Set<string>();
  for (const r of rows) {
    const key = r.studentCode.toLowerCase();
    if (!key) continue;
    if (seen.has(key)) dups.add(r.studentCode);
    seen.add(key);
  }
  return Array.from(dups);
}

export function TeacherRoomForm({
  mode = "create",
  initialRoom,
  onSaved,
  onCancel,
}: {
  mode?: "create" | "edit";
  initialRoom?: RoomDetail;
  onSaved?: (room: RoomDetail) => void;
  onCancel?: () => void;
}) {
  const router = useRouter();
  const isEdit = mode === "edit" && Boolean(initialRoom);

  const [subjects, setSubjects] = useState<CatalogSubject[]>([]);
  const [name, setName] = useState(initialRoom?.title ?? "");
  const [subjectId, setSubjectId] = useState<string>(initialRoom?.subjectId ?? "");
  const [openIso, setOpenIso] = useState(
    initialRoom?.scheduledStartAt ? toDateTimeLocalValue(initialRoom.scheduledStartAt) : ""
  );
  const [closeIso, setCloseIso] = useState(
    initialRoom?.scheduledCloseAt ? toDateTimeLocalValue(initialRoom.scheduledCloseAt) : ""
  );
  const [durationMin, setDurationMin] = useState(
    initialRoom ? Math.max(5, Math.round(initialRoom.durationSeconds / 60)) : 45
  );
  const [maxParticipants, setMaxParticipants] = useState(
    initialRoom?.maxParticipants ?? ROOM_LIMITS.MAX_STUDENTS_PER_ROOM
  );
  const [drawLeadMin, setDrawLeadMin] = useState(initialRoom?.drawLeadMinutes ?? 10);
  const [shuffleQuestions, setShuffleQuestions] = useState(initialRoom?.shuffleQuestions ?? true);
  const [allowReview, setAllowReview] = useState(initialRoom?.allowReview ?? true);

  // Matrix state
  const [matrixMap, setMatrixMap] = useState<Record<string, { easy: number; medium: number; hard: number }>>(() => {
    if (!initialRoom?.matrixConfig) return {};
    const m: Record<string, { easy: number; medium: number; hard: number }> = {};
    for (const c of initialRoom.matrixConfig) {
      m[c.topicId] = { easy: c.easy, medium: c.medium, hard: c.hard };
    }
    return m;
  });
  const [matrixResult, setMatrixResult] = useState<MatrixCheckResult | null>(null);
  const [checking, setChecking] = useState(false);

  // Create-mode student import state (manual MSSV list or Excel <= 250 students)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [studentSource, setStudentSource] = useState<"MANUAL" | "EXCEL">("MANUAL");
  const [mssvText, setMssvText] = useState("");
  const [excelRows, setExcelRows] = useState<StudentInputRow[]>([]);
  const [excelFileName, setExcelFileName] = useState<string | null>(null);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [rosterErrors, setRosterErrors] = useState<RosterImportError[]>([]);

  useEffect(() => {
    listCatalog("EXAM")
      .then((res) => {
        setSubjects(res.subjects);
        if (!initialRoom) {
          // Đặt ở đây vì lúc dựng trang tĩnh chưa có giờ hiện tại; không đè giờ người dùng đã chọn
          const inOneHour = Date.now() + 3600e3;
          setOpenIso((v) => v || toDateTimeLocalValue(new Date(inOneHour).toISOString()));
          setCloseIso((v) => v || toDateTimeLocalValue(new Date(inOneHour + 90 * 60e3).toISOString()));
        }
        if (!subjectId && res.subjects[0]) {
          setSubjectId(res.subjects[0].id);
        }
      })
      .catch((e) => {
        setError(e instanceof Error ? e.message : "Không thể tải danh mục môn học.");
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
    if (isEdit || flatTopics.length === 0) return;
    setMatrixMap((prev) => {
      if (flatTopics.some((t) => prev[t.id])) return prev;
      return { ...prev, [flatTopics[0].id]: { easy: 2, medium: 2, hard: 1 } };
    });
  }, [flatTopics, isEdit]);

  const totalQuestions = useMemo(() => {
    return flatTopics.reduce((sum, t) => {
      const cell = matrixMap[t.id];
      if (!cell) return sum;
      return sum + (cell.easy || 0) + (cell.medium || 0) + (cell.hard || 0);
    }, 0);
  }, [flatTopics, matrixMap]);

  const activeStudentsInput = useMemo(() => {
    return studentSource === "MANUAL" ? parseMssvText(mssvText) : excelRows;
  }, [studentSource, mssvText, excelRows]);

  const duplicateCodes = useMemo(() => findDuplicateCodes(activeStudentsInput), [activeStudentsInput]);
  const splitPlan = useMemo(
    () => previewBatchSplit(activeStudentsInput.length, maxParticipants),
    [activeStudentsInput.length, maxParticipants]
  );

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
        return { topicId: t.id, topicTitle: t.title, easy: c.easy, medium: c.medium, hard: c.hard };
      })
      .filter((r) => r.easy + r.medium + r.hard > 0);
  }

  async function runMatrixCheck(): Promise<boolean> {
    const payload = buildMatrixPayload().map(({ topicId: tid, easy, medium, hard }) => ({
      topicId: tid,
      easy,
      medium,
      hard,
    }));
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

  async function handleExcelFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setError(null);
    setRosterErrors([]);
    try {
      const raw = await parseRosterFile(file);
      const parsed = validateAndMapRows(raw, new Set());
      const mapped: StudentInputRow[] = parsed.map((r) => ({
        row: r.rowNumber,
        studentCode: (r.studentCode || "").trim(),
        fullName: (r.fullName || "").trim() || undefined,
        email: (r.email || "").trim() || undefined,
      }));
      const missingCode = mapped.filter((r) => !r.studentCode);
      if (missingCode.length > 0) {
        setRosterErrors(missingCode.map((r) => ({ row: r.row, studentCode: "(trống)", reason: "Thiếu MSSV bắt buộc." })));
        setError(`Có ${missingCode.length} dòng thiếu MSSV bắt buộc.`);
        return;
      }
      setExcelFileName(file.name);
      setExcelRows(mapped);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Không đọc được file Excel/CSV.");
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setRosterErrors([]);
    if (!currentSubject) return;

    if (!name.trim()) {
      setError("Vui lòng nhập tên phòng thi / ca thi.");
      return;
    }
    const openDate = new Date(openIso);
    const closeDate = new Date(closeIso);
    if (Number.isNaN(openDate.getTime()) || Number.isNaN(closeDate.getTime())) {
      setError("Vui lòng chọn thời gian mở và kết thúc hợp lệ.");
      return;
    }
    if (openDate.getTime() <= Date.now()) {
      setError(`Thời gian mở phòng đã qua: bạn đang chọn ${formatViDateTime(openDate.toISOString())}.`);
      return;
    }
    if (closeDate.getTime() <= openDate.getTime()) {
      setError("Thời gian kết thúc phòng phải lớn hơn thời gian mở phòng.");
      return;
    }
    if (durationMin < 5 || durationMin > 180) {
      setError("Thời lượng làm bài cần nằm trong khoảng 5 – 180 phút.");
      return;
    }
    if (maxParticipants < 1 || maxParticipants > ROOM_LIMITS.MAX_STUDENTS_PER_ROOM) {
      setError(`Sức chứa mỗi phòng nằm trong khoảng 1 – ${ROOM_LIMITS.MAX_STUDENTS_PER_ROOM} sinh viên.`);
      return;
    }
    if (isEdit && initialRoom && maxParticipants < initialRoom.participantCount) {
      setError(`Không thể giảm sức chứa xuống thấp hơn số sinh viên đã có (${initialRoom.participantCount}).`);
      return;
    }
    if (totalQuestions < 5 || totalQuestions > 100) {
      setError("Tổng số câu một đề cần nằm trong khoảng 5 – 100 câu.");
      return;
    }

    if (!isEdit) {
      if (activeStudentsInput.length > ROOM_LIMITS.MAX_STUDENTS_PER_BATCH) {
        setError(
          `Một đợt xếp phòng tối đa ${ROOM_LIMITS.MAX_STUDENTS_PER_BATCH} sinh viên (hiện có ${activeStudentsInput.length}).`
        );
        return;
      }
      if (duplicateCodes.length > 0) {
        setRosterErrors(duplicateCodes.map((code) => ({ studentCode: code, reason: "MSSV bị trùng trong danh sách." })));
        setError("Phát hiện MSSV trùng lặp. Toàn bộ thao tác bị chặn để đảm bảo toàn vẹn.");
        return;
      }
    }

    const matrixOk = await runMatrixCheck();
    if (!matrixOk) return;

    const matrixConfig = buildMatrixPayload();
    setSubmitting(true);
    try {
      if (isEdit && initialRoom) {
        const updated = await updateRoomConfig({
          roomId: initialRoom.id,
          title: name.trim(),
          scheduledStartAt: openDate.toISOString(),
          scheduledCloseAt: closeDate.toISOString(),
          durationSeconds: durationMin * 60,
          drawLeadMinutes: drawLeadMin,
          shuffleQuestions,
          allowReview,
          maxParticipants,
          matrixConfig,
        });
        onSaved?.(updated);
      } else {
        const res = await createRoomBatch({
          title: name.trim(),
          subjectId: currentSubject.id,
          scheduledStartAt: openDate.toISOString(),
          scheduledCloseAt: closeDate.toISOString(),
          durationSeconds: durationMin * 60,
          drawLeadMinutes: drawLeadMin,
          shuffleQuestions,
          allowReview,
          maxParticipants,
          matrixConfig,
          source: studentSource,
          students: activeStudentsInput.map(({ studentCode, fullName, email }) => ({
            studentCode,
            fullName,
            email,
          })),
        });
        if (res.errors && res.errors.length > 0) {
          setRosterErrors(res.errors);
          setError("Không thể xếp đủ toàn bộ danh sách sinh viên (đã rollback toàn bộ).");
          return;
        }
        const firstRoom = res.createdRooms?.[0] ?? res.rooms[0];
        if (firstRoom) {
          router.push(`/teacher/rooms/${firstRoom.id}`);
        } else {
          router.push("/teacher/rooms");
        }
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Thao tác không thành công.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className={isEdit ? undefined : cardStyles.page}>
      {!isEdit && (
        <div className={cardStyles.pageTitleRow}>
          <h1 className={cardStyles.pageTitle}>Tạo phòng thi mới</h1>
          <Link href="/teacher/rooms" className="cute-btn cute-btn-soft">
            ← Hủy
          </Link>
        </div>
      )}

      <form onSubmit={handleSubmit} className={`${styles.formCard} animate-pop`}>
        <div className={styles.formGrid2}>
          <label className={styles.field}>
            <span className={styles.label}>Tên phòng thi / Tên ca thi</span>
            <input
              className={styles.input}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ví dụ: Giữa kỳ Cơ sở dữ liệu - Ca 1"
            />
          </label>

          <div className={styles.field}>
            <span className={styles.label}>Môn thi</span>
            <Dropdown
              value={subjectId}
              options={subjects.map((s) => ({ value: s.id, label: s.name }))}
              onChange={(val) => {
                if (isEdit) return;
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
            <span className={styles.label}>Thời gian kết thúc phòng</span>
            <input
              type="datetime-local"
              className={styles.input}
              value={closeIso}
              onChange={(e) => setCloseIso(e.target.value)}
            />
          </label>
        </div>

        <div className={styles.formGrid3}>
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
            <span className={styles.label}>Sức chứa mỗi phòng (1–50 SV)</span>
            <input
              type="number"
              min={isEdit && initialRoom ? Math.max(1, initialRoom.participantCount) : 1}
              max={ROOM_LIMITS.MAX_STUDENTS_PER_ROOM}
              className={styles.input}
              value={maxParticipants}
              onChange={(e) => setMaxParticipants(Number(e.target.value) || 50)}
            />
          </label>

          <label className={styles.field}>
            <span className={styles.label}>Rút &amp; niêm phong đề trước giờ mở</span>
            <select
              className={styles.select}
              value={drawLeadMin}
              onChange={(e) => setDrawLeadMin(Number(e.target.value))}
            >
              <option value={5}>5 phút trước</option>
              <option value={10}>10 phút trước (Mặc định)</option>
              <option value={15}>15 phút trước</option>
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

        {/* Ma trận đề */}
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
              <span
                className="cute-badge"
                style={{ background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5", fontSize: "0.92rem", padding: "5px 14px" }}
              >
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
                {flatTopics.map((tp) => {
                  const cell = matrixMap[tp.id] ?? { easy: 0, medium: 0, hard: 0 };
                  return (
                    <tr key={tp.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{tp.title}</div>
                        <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", fontWeight: 600 }}>
                          {tp.chapterTitle}
                        </div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={tp.avail.EASY}
                          className={styles.numCellInput}
                          value={cell.easy}
                          onChange={(e) => updateCell(tp.id, "easy", e.target.value)}
                        />
                        <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>/ {tp.avail.EASY}</div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={tp.avail.MEDIUM}
                          className={styles.numCellInput}
                          value={cell.medium}
                          onChange={(e) => updateCell(tp.id, "medium", e.target.value)}
                        />
                        <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>/ {tp.avail.MEDIUM}</div>
                      </td>
                      <td style={{ textAlign: "center" }}>
                        <input
                          type="number"
                          min={0}
                          max={tp.avail.HARD}
                          className={styles.numCellInput}
                          value={cell.hard}
                          onChange={(e) => updateCell(tp.id, "hard", e.target.value)}
                        />
                        <div style={{ fontSize: "0.75rem", color: "var(--ink-muted)" }}>/ {tp.avail.HARD}</div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {matrixResult?.ok && (
            <div className={styles.alertSuccess}>
              ✓ Ngân hàng đề thi có đủ {matrixResult.totalRequested} câu hỏi theo ma trận đã chọn.
            </div>
          )}
        </div>

        {/* Create-mode: Nhập danh sách MSSV hoặc Import Excel để tự chia phòng (<= 250 SV) */}
        {!isEdit && (
          <div className={styles.excelBox} style={{ flexDirection: "column", alignItems: "stretch", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
              <div>
                <div style={{ fontWeight: 900, fontSize: "1.1rem", color: "#125173" }}>
                  Danh sách sinh viên đợt thi (Tối đa {ROOM_LIMITS.MAX_STUDENTS_PER_BATCH} SV)
                </div>
                <div style={{ fontSize: "0.9rem", fontWeight: 600, color: "var(--ink)" }}>
                  Nếu vượt quá {maxParticipants} SV/phòng, hệ thống tự động chia thành nhiều phòng cùng khung giờ trong 1 transaction nguyên tử.
                </div>
              </div>
              <div style={{ display: "inline-flex", gap: 8 }}>
                <button
                  type="button"
                  className={`${styles.smallBtn} ${studentSource === "MANUAL" ? styles.smallBtnBlue : ""}`}
                  onClick={() => setStudentSource("MANUAL")}
                >
                  Nhập MSSV
                </button>
                <button
                  type="button"
                  className={`${styles.smallBtn} ${studentSource === "EXCEL" ? styles.smallBtnBlue : ""}`}
                  onClick={() => setStudentSource("EXCEL")}
                >
                  Import Excel / CSV
                </button>
              </div>
            </div>

            {studentSource === "MANUAL" ? (
              <textarea
                className={styles.textarea}
                value={mssvText}
                onChange={(e) => {
                  setMssvText(e.target.value);
                  setRosterErrors([]);
                }}
                placeholder={"Nhập 1 hoặc nhiều MSSV (xuống dòng hoặc ngăn cách bởi dấu phẩy), ví dụ:\n20220101\n20220102, 20220103"}
              />
            ) : (
              <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".xlsx,.csv,.tsv,.txt"
                  onChange={handleExcelFile}
                  style={{ display: "none" }}
                />
                <button type="button" className="cute-btn cute-btn-blue" onClick={() => fileInputRef.current?.click()}>
                  Chọn file Excel (.xlsx / .csv)
                </button>
                <button type="button" className="cute-btn cute-btn-soft" onClick={downloadSampleRosterCsv}>
                  Tải file mẫu
                </button>
                {excelFileName && (
                  <span style={{ fontWeight: 800, color: "#1d7a52" }}>
                    Đã đọc: {excelFileName} ({excelRows.length} SV)
                  </span>
                )}
              </div>
            )}

            <UnknownStudentsAlert rows={activeStudentsInput} fromFile={studentSource === "EXCEL"} />

            {activeStudentsInput.length > 0 && (
              <div
                style={{
                  padding: "10px 14px",
                  borderRadius: 12,
                  background:
                    activeStudentsInput.length > ROOM_LIMITS.MAX_STUDENTS_PER_BATCH || duplicateCodes.length > 0
                      ? "var(--danger-soft)"
                      : "#ffffff",
                  border: "1.5px solid var(--border-strong)",
                  fontSize: "0.94rem",
                  fontWeight: 700,
                }}
              >
                {activeStudentsInput.length > ROOM_LIMITS.MAX_STUDENTS_PER_BATCH ? (
                  <span style={{ color: "#a93241" }}>
                    ⚠ Vượt giới hạn {ROOM_LIMITS.MAX_STUDENTS_PER_BATCH} SV/đợt ({activeStudentsInput.length} SV). Vui lòng chia nhỏ.
                  </span>
                ) : (
                  <span>
                    Dự kiến xếp <strong>{activeStudentsInput.length} SV</strong> →{" "}
                    <strong>{splitPlan.length} phòng</strong> ({splitPlan.join(" + ")} SV) cùng khung giờ &amp; cấu hình đề.
                  </span>
                )}
              </div>
            )}
          </div>
        )}

        {error && (
          <div className={styles.alertWarn} role="alert">
            <span>{error}</span>
          </div>
        )}

        {rosterErrors.length > 0 && (
          <div className={styles.previewBox} style={{ background: "var(--danger-soft)", borderColor: "#f2adb6" }}>
            <div style={{ fontWeight: 900, color: "#a93241" }}>
              Chi tiết lỗi danh sách sinh viên ({rosterErrors.length})
            </div>
            <ul style={{ margin: 0, paddingLeft: 20, color: "#a93241", fontWeight: 700, fontSize: "0.9rem" }}>
              {rosterErrors.slice(0, 15).map((err, i) => (
                <li key={i}>
                  {err.row ? `Dòng #${err.row}: ` : ""}
                  <strong>{err.studentCode}</strong> — {err.reason}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div style={{ display: "flex", justifyContent: "flex-end", gap: 12 }}>
          {isEdit && onCancel && (
            <button type="button" className="cute-btn cute-btn-soft" onClick={onCancel}>
              Hủy
            </button>
          )}
          <button type="submit" className="cute-btn cute-btn-primary" disabled={submitting}>
            {submitting
              ? "Đang xử lý..."
              : isEdit
                ? "Lưu thay đổi phòng thi"
                : splitPlan.length > 1
                  ? `Tạo ${splitPlan.length} phòng thi (${activeStudentsInput.length} SV)`
                  : "Tạo phòng thi"}
          </button>
        </div>
      </form>
    </div>
  );
}

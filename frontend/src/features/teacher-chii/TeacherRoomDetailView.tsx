"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, SAMPLE_EXAM_QUESTIONS } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import {
  downloadSampleRosterCsv,
  normalizeNameForCompare,
  parseDelimitedText,
  parseRosterFile,
  validateAndMapRows,
  type ParsedStudentRow,
} from "./excelParser";
import styles from "./teacher.module.css";
import {
  loadTeacherRooms,
  OTHER_LECTURERS_RUNNING_ROOMS,
  saveTeacherRooms,
  SYSTEM_MAX_RUNNING_ROOMS,
  SYSTEM_REGISTERED_STUDENTS,
  TEACHER_ROOM_STATUS_META,
  type GeneratedPaperPreview,
  type RoomRosterStudent,
  type TeacherRoom,
} from "./teacherData";

type RoomTab = "roster" | "monitor" | "results";
const TABLE_PAGE_SIZE = 10;

function TablePager({
  page,
  totalItems,
  pageSize = TABLE_PAGE_SIZE,
  onChange,
}: {
  page: number;
  totalItems: number;
  pageSize?: number;
  onChange: (next: number) => void;
}) {
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  if (totalPages <= 1) return null;
  const start = (page - 1) * pageSize + 1;
  const end = Math.min(totalItems, page * pageSize);

  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap", paddingTop: 4 }}>
      <span style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--ink-muted)" }}>
        Hiển thị {start}–{end} / {totalItems} thí sinh
      </span>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
        <button
          type="button"
          className={styles.smallBtn}
          disabled={page <= 1}
          onClick={() => onChange(page - 1)}
        >
          ← Trước
        </button>
        {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
          <button
            key={p}
            type="button"
            onClick={() => onChange(p)}
            className={`${styles.smallBtn} ${p === page ? styles.smallBtnBlue : ""}`}
            style={{ minWidth: 38 }}
          >
            {p}
          </button>
        ))}
        <button
          type="button"
          className={styles.smallBtn}
          disabled={page >= totalPages}
          onClick={() => onChange(page + 1)}
        >
          Sau →
        </button>
      </div>
    </div>
  );
}

function RoomMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={70} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={70} />;
  return <ChiiBear size={70} mood="study" />;
}

export function TeacherRoomDetailView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const [rooms, setRooms] = useState<TeacherRoom[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [activeTab, setActiveTab] = useState<RoomTab>("roster");

  // Excel / paste import states
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [importedFileName, setImportedFileName] = useState<string | null>(null);
  const [parsedRows, setParsedRows] = useState<ParsedStudentRow[] | null>(null);
  const [importErr, setImportErr] = useState<string | null>(null);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [pasteText, setPasteText] = useState("");
  const [toast, setToast] = useState<string | null>(null);

  // Import warning/error log so lecturer sees unregistered students
  const [importLogs, setImportLogs] = useState<string[]>([]);

  // Manual single student add
  const [manualName, setManualName] = useState("");
  const [manualCode, setManualCode] = useState("");
  const [manualEmail, setManualEmail] = useState("");

  // Extend time modal (> 2 min requires confirmation per BR-23)
  const [extendTarget, setExtendTarget] = useState<{ type: "room" | "student"; studentId?: string; name: string } | null>(null);
  const [extendMinutes, setExtendMinutes] = useState(5);

  // Pagination per tab (10 students/page)
  const [rosterPage, setRosterPage] = useState(1);
  const [monitorPage, setMonitorPage] = useState(1);
  const [resultsPage, setResultsPage] = useState(1);

  // View student submission detail modal
  const [inspectStudent, setInspectStudent] = useState<RoomRosterStudent | null>(null);

  useEffect(() => {
    const list = loadTeacherRooms();
    setRooms(list);
    const found = list.find((r) => r.id === roomId);
    if (found) {
      if (found.status === "RUNNING") setActiveTab("monitor");
      else if (found.status === "CLOSED") setActiveTab("results");
      else setActiveTab("roster");
    }
    setLoaded(true);
  }, [roomId]);

  const room = useMemo(() => rooms.find((r) => r.id === roomId), [rooms, roomId]);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  function updateRoom(updater: (r: TeacherRoom) => TeacherRoom) {
    setRooms((prev) => {
      const next = prev.map((r) => (r.id === roomId ? updater(r) : r));
      saveTeacherRooms(next);
      return next;
    });
  }

  if (!loaded) return null;

  if (!room) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Không tìm thấy phòng thi này</h2>
        <Link href="/teacher/rooms" className="cute-btn cute-btn-primary">
          ← Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  const accent = ACCENT_STYLES[room.accent];
  const statusMeta = TEACHER_ROOM_STATUS_META[room.status];
  const activeStudents = room.students.filter((s) => !s.kicked);
  const existingCodes = new Set(room.students.map((s) => s.studentCode.toLowerCase()));
  const resultsLocked = room.status === "WAITING";

  // Excel file upload handler
  async function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !room) return;

    setImportErr(null);
    try {
      const rawRows = await parseRosterFile(file);
      const mapped = validateAndMapRows(rawRows, existingCodes, SYSTEM_REGISTERED_STUDENTS);
      if (mapped.length === 0) {
        setImportErr("File không có dữ liệu thí sinh nào.");
        setParsedRows(null);
        return;
      }
      setImportedFileName(file.name);
      setParsedRows(mapped);
    } catch (err) {
      setImportErr(err instanceof Error ? err.message : "Không đọc được file Excel/CSV.");
      setParsedRows(null);
    }
  }

  function handleParsePaste() {
    setImportErr(null);
    const rawRows = parseDelimitedText(pasteText);
    const mapped = validateAndMapRows(rawRows, existingCodes, SYSTEM_REGISTERED_STUDENTS);
    if (mapped.length === 0) {
      setImportErr("Chưa có dòng dữ liệu nào để phân tích.");
      return;
    }
    setImportedFileName("Dữ liệu dán từ Excel");
    setParsedRows(mapped);
    setPasteOpen(false);
    setPasteText("");
  }

  function confirmImportRows() {
    if (!parsedRows || !room) return;
    const valid = parsedRows.filter((r) => !r.error);
    const rejected = parsedRows.filter((r) => Boolean(r.error));
    const remainingSlots = Math.max(0, room.maxParticipants - activeStudents.length);
    const toAdd = valid.slice(0, remainingSlots);

    const newLogEntries = rejected.map(
      (r) => `Dòng #${r.rowNumber}: ${r.fullName || "(trống)"} (${r.studentCode || "không có MSSV"}) — ${r.error}`
    );
    if (newLogEntries.length > 0) {
      setImportLogs((prev) => [...newLogEntries, ...prev]);
    }

    if (toAdd.length === 0) {
      setImportErr("Không có dòng hợp lệ nào để thêm (xem Log lỗi bên dưới).");
      return;
    }

    const newEntries: RoomRosterStudent[] = toAdd.map((r, idx) => ({
      id: `st-${Date.now()}-${idx}`,
      fullName: r.fullName,
      studentCode: r.studentCode,
      email: r.email,
      online: false,
      savedAnswers: 0,
      extraMinutes: 0,
    }));

    updateRoom((r) => ({ ...r, students: [...r.students, ...newEntries] }));
    setParsedRows(null);
    setImportedFileName(null);
    notify(
      rejected.length > 0
        ? `Đã thêm ${newEntries.length} thí sinh · bỏ qua ${rejected.length} dòng lỗi (xem Log bên dưới).`
        : `Đã thêm thành công ${newEntries.length} thí sinh vào phòng!`
    );
  }

  function handleAddManualStudent(e: FormEvent) {
    e.preventDefault();
    if (!room) return;
    const name = manualName.trim();
    const code = manualCode.trim();
    const rawEmail = manualEmail.trim().toLowerCase();

    if (!name || !code) {
      setImportErr("Vui lòng nhập đủ Tên và MSSV (Email có thể để trống hoặc khác).");
      return;
    }
    if (existingCodes.has(code.toLowerCase())) {
      const msg = `${name} (${code}) — MSSV đã có trong phòng.`;
      setImportErr(msg);
      setImportLogs((prev) => [`Thêm tay: ${msg}`, ...prev]);
      return;
    }

    const sysUser = SYSTEM_REGISTERED_STUDENTS.find(
      (s) => s.studentCode.toLowerCase() === code.toLowerCase()
    );
    if (!sysUser) {
      const msg = `${name} (${code}) — Chưa có tài khoản trong hệ thống!`;
      setImportErr(msg);
      setImportLogs((prev) => [`Thêm tay: ${msg}`, ...prev]);
      return;
    }
    if (normalizeNameForCompare(name) !== normalizeNameForCompare(sysUser.fullName)) {
      const msg = `${name} (${code}) — Sai tên so với hệ thống (${sysUser.fullName}).`;
      setImportErr(msg);
      setImportLogs((prev) => [`Thêm tay: ${msg}`, ...prev]);
      return;
    }
    if (activeStudents.length >= room.maxParticipants) {
      setImportErr("Phòng đã đạt giới hạn tối đa 50 thí sinh.");
      return;
    }

    setImportErr(null);
    updateRoom((r) => ({
      ...r,
      students: [
        ...r.students,
        {
          id: `st-${Date.now()}`,
          fullName: sysUser.fullName,
          studentCode: sysUser.studentCode,
          email: rawEmail || sysUser.email,
          online: false,
          savedAnswers: 0,
          extraMinutes: 0,
        },
      ],
    }));
    setManualName("");
    setManualCode("");
    setManualEmail("");
    notify(
      rawEmail && rawEmail !== sysUser.email.toLowerCase()
        ? `Đã thêm ${sysUser.fullName} (lưu ý: email nhập khác hệ thống nhưng vẫn chấp nhận).`
        : `Đã thêm thí sinh ${sysUser.fullName} (${sysUser.studentCode}).`
    );
  }

  function handleGeneratePapers() {
    if (!room) return;
    if (activeStudents.length === 0) {
      notify("Cần có ít nhất 1 thí sinh trong phòng để rút đề.");
      return;
    }

    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const baseLabels = ["A", "B", "C", "D", "E", "F"];

    const papers: GeneratedPaperPreview[] = activeStudents.map((st, idx) => {
      // Deterministic-feeling unique option shuffle per student
      const copy = [...baseLabels.slice(0, 4 + (idx % 2))];
      for (let i = copy.length - 1; i > 0; i--) {
        const j = (idx * 7 + i * 3 + Math.floor(Math.random() * (i + 1))) % (i + 1);
        const tmp = copy[i];
        copy[i] = copy[j];
        copy[j] = tmp;
      }
      const fp = Math.floor((idx + 1) * 99173 + Math.random() * 0xffffff)
        .toString(16)
        .padStart(8, "0")
        .slice(0, 8);
      return {
        studentCode: st.studentCode,
        fullName: st.fullName,
        questionCount: room.numQuestions,
        shuffledOrderLabel: copy.join(" → "),
        fingerprint: `sha256:${fp}...`,
        generatedAt: stamp,
      };
    });

    updateRoom((r) => ({ ...r, generatedPapers: papers }));
    notify(`Đã rút đề từ kho Đề thi và tráo thứ tự câu/đáp án riêng cho ${papers.length} thí sinh!`);
  }

  function handleRemoveStudent(studentId: string) {
    updateRoom((r) => ({
      ...r,
      students: r.students.filter((s) => s.id !== studentId),
    }));
  }

  function handleStartRoom() {
    if (!room) return;
    const myRunning = rooms.filter((r) => r.status === "RUNNING").length;
    const serverRunning = myRunning + OTHER_LECTURERS_RUNNING_ROOMS;
    if (serverRunning >= SYSTEM_MAX_RUNNING_ROOMS) {
      notify(`Toàn hệ thống đã đạt giới hạn ${SYSTEM_MAX_RUNNING_ROOMS} phòng đang thi cùng lúc (ROOM_LIMIT).`);
      return;
    }
    if (activeStudents.length === 0) {
      notify("Cần thêm ít nhất 1 thí sinh trước khi bắt đầu phòng thi.");
      return;
    }
    updateRoom((r) => ({
      ...r,
      status: "RUNNING",
      students: r.students.map((s, i) => ({ ...s, online: i % 4 !== 3 })),
    }));
    setActiveTab("monitor");
    notify("Phòng thi đã chuyển sang trạng thái ĐANG THI và phát đề!");
  }

  function handleCloseRoomEarly() {
    if (!room) return;
    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    updateRoom((r) => ({
      ...r,
      status: "CLOSED",
      students: r.students.map((s) => {
        if (s.submission || s.kicked) return { ...s, online: false };
        const answered = Math.min(r.numQuestions, Math.max(1, s.savedAnswers || Math.floor(r.numQuestions * 0.8)));
        const correct = Math.max(0, answered - 1);
        const score = Math.round((correct / r.numQuestions) * 1000) / 100;
        return {
          ...s,
          online: false,
          submission: {
            startedAt: r.openAt,
            submittedAt: stamp,
            durationMin: Math.min(r.durationMin, 25),
            answeredCount: answered,
            correctCount: correct,
            score,
            passed: score >= 5.0,
            answers: { "q-1": "o1a", "q-2": "o2b", "q-3": "62", "q-4": "o4b", "q-5": "o5a", "q-6": "o6b" },
            changeCount: 2,
          },
        };
      }),
    }));
    setActiveTab("results");
    notify("Đã kết thúc phòng thi và chốt điểm toàn phòng!");
  }

  function handleDeleteRoom() {
    if (!room || room.status !== "WAITING") return;
    const next = rooms.filter((r) => r.id !== room.id);
    saveTeacherRooms(next);
    router.push("/teacher/rooms");
  }

  function handleKickStudent(studentId: string) {
    updateRoom((r) => ({
      ...r,
      students: r.students.map((s) =>
        s.id === studentId ? { ...s, kicked: true, online: false } : s
      ),
    }));
    notify("Đã mời thí sinh ra khỏi phòng (gửi sự kiện KICKED).");
  }

  function applyExtendTime() {
    if (!extendTarget || extendMinutes <= 0) return;
    if (extendTarget.type === "room") {
      updateRoom((r) => ({
        ...r,
        durationMin: r.durationMin + extendMinutes,
        students: r.students.map((s) => ({ ...s, extraMinutes: s.extraMinutes + extendMinutes })),
      }));
      notify(`Đã cộng thêm +${extendMinutes} phút cho toàn phòng.`);
    } else if (extendTarget.studentId) {
      updateRoom((r) => ({
        ...r,
        students: r.students.map((s) =>
          s.id === extendTarget.studentId ? { ...s, extraMinutes: s.extraMinutes + extendMinutes } : s
        ),
      }));
      notify(`Đã cộng +${extendMinutes} phút cho ${extendTarget.name}.`);
    }
    setExtendTarget(null);
  }

  function handleExportCsv() {
    if (!room) return;
    const header = "MSSV,Họ và tên,Email,Bắt đầu,Nộp bài,Thời gian (phút),Số câu đã điền,Số câu đúng,Điểm (/10),Kết quả\n";
    const lines = room.students
      .filter((s) => !s.kicked)
      .map((s) => {
        const sub = s.submission;
        if (!sub) {
          return `"${s.studentCode}","${s.fullName}","${s.email}",--,--,0,0/${room.numQuestions},0/${room.numQuestions},0.00,Chưa nộp`;
        }
        return `"${s.studentCode}","${s.fullName}","${s.email}","${sub.startedAt}","${sub.submittedAt}",${sub.durationMin},${sub.answeredCount}/${room.numQuestions},${sub.correctCount}/${room.numQuestions},${sub.score.toFixed(2)},${sub.passed ? "Đạt" : "Không đạt"}`;
      })
      .join("\n");

    const blob = new Blob(["\uFEFF" + header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ket_qua_${room.code}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Monitoring & Results aggregates
  const onlineCount = activeStudents.filter((s) => s.online).length;
  const offlineCount = activeStudents.length - onlineCount;
  const offlineRatio = activeStudents.length > 0 ? offlineCount / activeStudents.length : 0;

  const submissions = activeStudents
    .map((s) => ({ student: s, sub: s.submission }))
    .filter((x): x is { student: RoomRosterStudent; sub: NonNullable<RoomRosterStudent["submission"]> } => Boolean(x.sub));

  const avgScore =
    submissions.length > 0
      ? submissions.reduce((sum, x) => sum + x.sub.score, 0) / submissions.length
      : 0;
  const passCount = submissions.filter((x) => x.sub.passed).length;
  const maxScore = submissions.length > 0 ? Math.max(...submissions.map((x) => x.sub.score)) : 0;

  const scoreBuckets = [
    { label: "< 5.0", count: submissions.filter((x) => x.sub.score < 5).length, color: "#e05666" },
    { label: "5.0 – 6.4", count: submissions.filter((x) => x.sub.score >= 5 && x.sub.score < 6.5).length, color: "#f0be38" },
    { label: "6.5 – 7.9", count: submissions.filter((x) => x.sub.score >= 6.5 && x.sub.score < 8).length, color: "#2f96cc" },
    { label: "8.0 – 10", count: submissions.filter((x) => x.sub.score >= 8).length, color: "#2f9e71" },
  ];

  const validPreviewCount = parsedRows ? parsedRows.filter((r) => !r.error).length : 0;
  const errorPreviewCount = parsedRows ? parsedRows.filter((r) => Boolean(r.error)).length : 0;

  return (
    <div className={cardStyles.detailWrap}>
      {/* Classic underline tabs matching Student Room Detail */}
      <div className={cardStyles.detailTabs} role="tablist" aria-label="Quản lý phòng thi">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "roster"}
          onClick={() => setActiveTab("roster")}
          className={`${cardStyles.detailTab} ${activeTab === "roster" ? cardStyles.detailTabActive : ""}`}
        >
          Thí sinh ({activeStudents.length}/{room.maxParticipants})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "monitor"}
          onClick={() => setActiveTab("monitor")}
          className={`${cardStyles.detailTab} ${activeTab === "monitor" ? cardStyles.detailTabActive : ""}`}
        >
          Giám sát &amp; Điều hành
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "results"}
          disabled={resultsLocked}
          onClick={() => !resultsLocked && setActiveTab("results")}
          className={`${cardStyles.detailTab} ${activeTab === "results" ? cardStyles.detailTabActive : ""} ${resultsLocked ? cardStyles.detailTabLocked : ""}`}
          title={resultsLocked ? "Phòng thi cần bắt đầu hoặc kết thúc để xem kết quả" : undefined}
        >
          {resultsLocked && <span aria-hidden="true">🔒</span>}
          <span>Kết quả &amp; Thống kê</span>
        </button>
      </div>

      {toast && <div className={styles.alertSuccess}>{toast}</div>}

      <article className={`${cardStyles.detailCard} animate-pop`}>
        <div className={cardStyles.detailHeader}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
              <span
                className="cute-badge"
                style={{ background: statusMeta.bg, color: statusMeta.color, borderColor: statusMeta.border, fontSize: "0.88rem" }}
              >
                {statusMeta.label}
              </span>
              <span className="cute-badge" style={{ background: accent.bg, color: accent.text, borderColor: accent.border, fontSize: "0.88rem" }}>
                Mã: {room.code}
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 2.7vw, 2.05rem)", fontWeight: 900, lineHeight: 1.25 }}>
              {room.name}
            </h1>
            <p style={{ margin: "12px 0 0", color: "var(--ink)", fontWeight: 700, fontSize: "1.04rem", lineHeight: 1.5 }}>
              <strong style={{ color: accent.text }}>{room.subjectName}</strong> · {room.numQuestions} câu · {room.durationMin} phút · Mở: {room.openAt}
            </p>
          </div>
          <RoomMascot accent={room.accent} />
        </div>

        {/* TAB 1: THÍ SINH & IMPORT EXCEL */}
        {activeTab === "roster" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {room.status === "WAITING" ? (
              <>
                <div className={styles.excelBox}>
                  <div style={{ maxWidth: 560 }}>
                    <div style={{ fontWeight: 900, fontSize: "1.12rem", color: "#125173", marginBottom: 4 }}>
                      Thêm thí sinh bằng file Excel / CSV (Tên · MSSV · Email)
                    </div>
                    <div style={{ fontSize: "0.95rem", fontWeight: 600, color: "var(--ink)" }}>
                      Đối chiếu <strong>Tên + MSSV</strong> với tài khoản trong hệ thống (Email có thể trống hoặc khác). Sinh viên chưa có tài khoản sẽ được ghi vào <strong>Log lỗi</strong>.
                    </div>
                  </div>

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.csv,.tsv,.txt"
                      onChange={handleFileChange}
                      style={{ display: "none" }}
                    />
                    <button
                      type="button"
                      className="cute-btn cute-btn-blue"
                      onClick={() => fileInputRef.current?.click()}
                    >
                      Chọn file Excel (.xlsx / .csv)
                    </button>
                    <button
                      type="button"
                      className="cute-btn cute-btn-soft"
                      onClick={() => setPasteOpen((v) => !v)}
                    >
                      Dán từ Excel
                    </button>
                    <button
                      type="button"
                      className="cute-btn cute-btn-soft"
                      onClick={downloadSampleRosterCsv}
                    >
                      Tải file mẫu
                    </button>
                  </div>
                </div>

                {pasteOpen && (
                  <div className={styles.previewBox}>
                    <div style={{ fontWeight: 800, fontSize: "1rem" }}>
                      Copy 3 cột <code>Tên | MSSV | Email</code> từ Excel rồi dán vào ô dưới đây:
                    </div>
                    <textarea
                      className={styles.textarea}
                      value={pasteText}
                      onChange={(e) => setPasteText(e.target.value)}
                      placeholder={"Nguyễn Minh Anh\t20235101\tanh.nm235101@sis.hust.edu.vn\nTrần Quốc Huy\t20235102\thuy.tq235102@sis.hust.edu.vn"}
                    />
                    <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
                      <button type="button" className="cute-btn cute-btn-soft" onClick={() => setPasteOpen(false)}>
                        Đóng
                      </button>
                      <button type="button" className="cute-btn cute-btn-blue" onClick={handleParsePaste}>
                        Kiểm tra dữ liệu
                      </button>
                    </div>
                  </div>
                )}

                {parsedRows && (
                  <div className={styles.previewBox}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div>
                        <div style={{ fontWeight: 900, fontSize: "1.06rem" }}>
                          Xem trước: {importedFileName}
                        </div>
                        <div style={{ fontSize: "0.92rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                          Hợp lệ: <strong style={{ color: "#1d7a52" }}>{validPreviewCount} dòng</strong>
                          {errorPreviewCount > 0 && (
                            <>
                              {" "}· Bỏ qua lỗi/trùng: <strong style={{ color: "#b93b4b" }}>{errorPreviewCount} dòng</strong>
                            </>
                          )}
                        </div>
                      </div>

                      <div style={{ display: "flex", gap: 10 }}>
                        <button
                          type="button"
                          className="cute-btn cute-btn-soft"
                          onClick={() => {
                            setParsedRows(null);
                            setImportedFileName(null);
                          }}
                        >
                          Hủy
                        </button>
                        <button
                          type="button"
                          className="cute-btn cute-btn-primary"
                          disabled={validPreviewCount === 0}
                          onClick={confirmImportRows}
                        >
                          Xác nhận thêm {validPreviewCount} thí sinh
                        </button>
                      </div>
                    </div>

                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th style={{ width: 70 }}>Dòng</th>
                            <th>Tên</th>
                            <th>MSSV</th>
                            <th>Email</th>
                            <th>Kiểm tra</th>
                          </tr>
                        </thead>
                        <tbody>
                          {parsedRows.map((r) => (
                            <tr key={r.rowNumber}>
                              <td>#{r.rowNumber}</td>
                              <td style={{ fontWeight: 700 }}>{r.fullName || "—"}</td>
                              <td>{r.studentCode || "—"}</td>
                              <td>{r.email || "—"}</td>
                              <td>
                                {r.error ? (
                                  <span className={styles.statusOffline}>{r.error}</span>
                                ) : (
                                  <span className={styles.statusOnline}>✓ Hợp lệ</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}

                {/* Quick single student add */}
                <form onSubmit={handleAddManualStudent} className={styles.formGrid3} style={{ alignItems: "end" }}>
                  <label className={styles.field}>
                    <span className={styles.label}>Thêm lẻ: Họ và tên</span>
                    <input
                      className={styles.input}
                      value={manualName}
                      onChange={(e) => setManualName(e.target.value)}
                      placeholder="Nguyễn Văn A"
                    />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>MSSV</span>
                    <input
                      className={styles.input}
                      value={manualCode}
                      onChange={(e) => setManualCode(e.target.value)}
                      placeholder="20235899"
                    />
                  </label>
                  <div style={{ display: "flex", gap: 10, alignItems: "flex-end" }}>
                    <label className={styles.field} style={{ flex: 1 }}>
                      <span className={styles.label}>Email</span>
                      <input
                        className={styles.input}
                        type="email"
                        value={manualEmail}
                        onChange={(e) => setManualEmail(e.target.value)}
                        placeholder="sv@sis.hust.edu.vn"
                      />
                    </label>
                    <button type="submit" className="cute-btn cute-btn-soft" style={{ height: 48 }}>
                      + Thêm
                    </button>
                  </div>
                </form>
              </>
            ) : (
              <div className={cardStyles.sectionBox}>
                <div style={{ fontWeight: 800, fontSize: "1rem" }}>
                  Danh sách thí sinh đã được chốt khi phòng thi bắt đầu ({activeStudents.length} thí sinh).
                </div>
              </div>
            )}

            {importErr && (
              <div className={styles.alertWarn} role="alert">
                <span>{importErr}</span>
              </div>
            )}

            {importLogs.length > 0 && (
              <div className={styles.previewBox} style={{ background: "var(--danger-soft)", borderColor: "#f2adb6" }}>
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                  <div style={{ fontWeight: 900, color: "#a93241" }}>
                    Log cảnh báo / thí sinh không thêm được ({importLogs.length})
                  </div>
                  <button
                    type="button"
                    className={styles.smallBtn}
                    onClick={() => setImportLogs([])}
                  >
                    Xóa log
                  </button>
                </div>
                <ul style={{ margin: 0, paddingLeft: 20, fontSize: "0.92rem", fontWeight: 700, color: "#a93241", display: "flex", flexDirection: "column", gap: 4 }}>
                  {importLogs.slice(0, 8).map((line, i) => (
                    <li key={i}>{line}</li>
                  ))}
                </ul>
              </div>
            )}

            {/* Current Roster Table */}
            {activeStudents.length === 0 ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={64} mood="sleepy" />
                <p style={{ margin: 0 }}>Phòng thi chưa có thí sinh nào. Hãy tải file Excel ở trên nhé!</p>
              </div>
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th style={{ width: 64 }}>STT</th>
                        <th>Tên</th>
                        <th>MSSV</th>
                        <th>Email</th>
                        {room.status === "WAITING" && <th style={{ width: 110, textAlign: "right" }}>Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {activeStudents
                        .slice((rosterPage - 1) * TABLE_PAGE_SIZE, rosterPage * TABLE_PAGE_SIZE)
                        .map((st, idx) => (
                          <tr key={st.id}>
                            <td>{(rosterPage - 1) * TABLE_PAGE_SIZE + idx + 1}</td>
                            <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                            <td>{st.studentCode}</td>
                            <td>{st.email}</td>
                            {room.status === "WAITING" && (
                              <td style={{ textAlign: "right" }}>
                                <button
                                  type="button"
                                  className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                  onClick={() => handleRemoveStudent(st.id)}
                                >
                                  Xóa
                                </button>
                              </td>
                            )}
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
                <TablePager page={rosterPage} totalItems={activeStudents.length} onChange={setRosterPage} />
              </>
            )}

            {/* Room configuration controls before start */}
            <div className={cardStyles.joinBox} style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)" }}>
              <label className={styles.checkLabel}>
                <input
                  type="checkbox"
                  className={styles.checkbox}
                  checked={room.allowReview}
                  onChange={(e) => updateRoom((r) => ({ ...r, allowReview: e.target.checked }))}
                />
                <span>Cho phép sinh viên xem lại chi tiết bài làm và lời giải</span>
              </label>

              {room.status === "WAITING" && (
                <button
                  type="button"
                  className="cute-btn cute-btn-danger"
                  onClick={handleDeleteRoom}
                >
                  Xóa phòng thi
                </button>
              )}
            </div>
          </div>
        )}

        {/* TAB 2: GIÁM SÁT & ĐIỀU HÀNH */}
        {activeTab === "monitor" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {room.status === "WAITING" && (
              <>
                <div className={cardStyles.joinBox}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "1.14rem", marginBottom: 4 }}>
                      Phòng đang ở trạng thái Chờ mở
                    </div>
                    <div style={{ fontSize: "0.98rem", fontWeight: 600 }}>
                      Có thể tạo &amp; tráo đề trước giờ thi từ kho Đề thi (hoặc để hệ thống tự rút trước giờ mở {room.drawLeadMin} phút).
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button type="button" className="cute-btn cute-btn-blue" onClick={handleGeneratePapers}>
                      {room.generatedPapers?.length ? "Tráo lại đề" : "Tạo đề trước giờ thi"}
                    </button>
                    <button type="button" className="cute-btn cute-btn-primary" onClick={handleStartRoom}>
                      Bắt đầu phòng thi ngay →
                    </button>
                  </div>
                </div>

                {room.generatedPapers && room.generatedPapers.length > 0 && (
                  <div className={styles.previewBox}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
                      <div style={{ fontWeight: 900, fontSize: "1.06rem" }}>
                        Đã rút &amp; niêm phong {room.generatedPapers.length} bộ đề riêng (không lộ đáp án đúng)
                      </div>
                      <span className={styles.statusOnline}>
                        ✓ Rút lúc {room.generatedPapers[0].generatedAt}
                      </span>
                    </div>

                    <div className={styles.tableWrap}>
                      <table className={styles.table}>
                        <thead>
                          <tr>
                            <th>MSSV</th>
                            <th>Thí sinh</th>
                            <th>Số câu</th>
                            <th>Hoán vị đáp án mẫu</th>
                            <th>Dấu vân tay đề</th>
                          </tr>
                        </thead>
                        <tbody>
                          {room.generatedPapers.slice(0, 6).map((p) => (
                            <tr key={p.studentCode}>
                              <td style={{ fontWeight: 700 }}>{p.studentCode}</td>
                              <td style={{ fontWeight: 800 }}>{p.fullName}</td>
                              <td>{p.questionCount} câu</td>
                              <td style={{ fontWeight: 700, color: "#165d84" }}>{p.shuffledOrderLabel}</td>
                              <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: "0.86rem" }}>{p.fingerprint}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {room.generatedPapers.length > 6 && (
                      <div style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                        … và {room.generatedPapers.length - 6} bộ đề khác đã sẵn sàng phát khi bắt đầu thi.
                      </div>
                    )}
                  </div>
                )}
              </>
            )}

            {room.status === "RUNNING" && (
              <>
                {offlineRatio >= 0.3 && (
                  <div className={styles.alertWarn} role="alert">
                    <span>
                      ⚠ Cảnh báo sự cố mạng: {offlineCount}/{activeStudents.length} thí sinh ({Math.round(offlineRatio * 100)}%) đang mất kết nối!
                    </span>
                    <button
                      type="button"
                      className="cute-btn cute-btn-soft"
                      onClick={() => {
                        setExtendTarget({ type: "room", name: room.name });
                        setExtendMinutes(5);
                      }}
                    >
                      + Cộng bù giờ cả phòng
                    </button>
                  </div>
                )}

                <div className={styles.kpiGrid}>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Đang kết nối (Online)</p>
                    <p className={styles.kpiValue} style={{ color: "#1d7a52" }}>
                      {onlineCount} / {activeStudents.length}
                    </p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Mất kết nối (Offline)</p>
                    <p className={styles.kpiValue} style={{ color: offlineCount > 0 ? "#b93b4b" : "var(--ink)" }}>
                      {offlineCount}
                    </p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Thời lượng hiện tại</p>
                    <p className={styles.kpiValue}>{room.durationMin} phút</p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Số câu mỗi đề</p>
                    <p className={styles.kpiValue}>{room.numQuestions} câu</p>
                  </div>
                </div>

                <div className={cardStyles.joinBox} style={{ background: "var(--blue-soft)", borderColor: "#9fd4e8" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "1.1rem", color: "#125173" }}>
                      Điều hành phòng đang thi
                    </div>
                    <div style={{ fontSize: "0.95rem", fontWeight: 600 }}>
                      Cộng giờ quá 2 phút sẽ yêu cầu giảng viên xác nhận theo quy tắc chống gian lận thời gian.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className="cute-btn cute-btn-blue"
                      onClick={() => {
                        setExtendTarget({ type: "room", name: room.name });
                        setExtendMinutes(5);
                      }}
                    >
                      + Cộng giờ cả phòng
                    </button>
                    <button
                      type="button"
                      className="cute-btn cute-btn-danger"
                      onClick={handleCloseRoomEarly}
                    >
                      Kết thúc phòng sớm
                    </button>
                  </div>
                </div>
              </>
            )}

            {room.status === "CLOSED" && (
              <div className={cardStyles.sectionBox}>
                <div style={{ fontWeight: 800, fontSize: "1.02rem" }}>
                  Phòng thi đã kết thúc. Chuyển sang tab <strong>Kết quả &amp; Thống kê</strong> để xem điểm và xuất CSV.
                </div>
              </div>
            )}

            {/* Realtime Student Presence & Progress Table */}
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Thí sinh</th>
                    <th>Trạng thái</th>
                    <th>Tiến độ lưu câu</th>
                    <th>Giờ cộng thêm</th>
                    {room.status === "RUNNING" && <th style={{ textAlign: "right" }}>Điều hành</th>}
                  </tr>
                </thead>
                <tbody>
                  {room.students
                    .slice((monitorPage - 1) * TABLE_PAGE_SIZE, monitorPage * TABLE_PAGE_SIZE)
                    .map((st) => (
                    <tr key={st.id} style={st.kicked ? { opacity: 0.5 } : undefined}>
                      <td style={{ fontWeight: 700 }}>{st.studentCode}</td>
                      <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                      <td>
                        {st.kicked ? (
                          <span className={styles.statusOffline}>Đã mời ra</span>
                        ) : st.online ? (
                          <span className={styles.statusOnline}>
                            <span className={styles.dot} /> Online
                          </span>
                        ) : (
                          <span className={styles.statusOffline}>
                            <span className={styles.dot} /> Offline
                          </span>
                        )}
                      </td>
                      <td>
                        <strong>
                          {st.savedAnswers} / {room.numQuestions}
                        </strong>{" "}
                        câu
                      </td>
                      <td>{st.extraMinutes > 0 ? `+${st.extraMinutes} phút` : "—"}</td>
                      {room.status === "RUNNING" && (
                        <td style={{ textAlign: "right" }}>
                          {!st.kicked && (
                            <div style={{ display: "inline-flex", gap: 8 }}>
                              <button
                                type="button"
                                className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                                onClick={() => {
                                  setExtendTarget({ type: "student", studentId: st.id, name: st.fullName });
                                  setExtendMinutes(3);
                                }}
                              >
                                + Cộng giờ
                              </button>
                              <button
                                type="button"
                                className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                onClick={() => handleKickStudent(st.id)}
                              >
                                Mời ra
                              </button>
                            </div>
                          )}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <TablePager page={monitorPage} totalItems={room.students.length} onChange={setMonitorPage} />
          </div>
        )}

        {/* TAB 3: KẾT QUẢ & THỐNG KÊ */}
        {activeTab === "results" && !resultsLocked && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ fontWeight: 800, fontSize: "1.08rem" }}>
                Tổng hợp kết quả ({submissions.length}/{activeStudents.length} bài đã nộp)
              </div>
              <button type="button" className="cute-btn cute-btn-blue" onClick={handleExportCsv}>
                Xuất file CSV kết quả
              </button>
            </div>

            <div className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Điểm trung bình</p>
                <p className={styles.kpiValue}>{submissions.length ? avgScore.toFixed(2) : "--"} / 10</p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Điểm cao nhất</p>
                <p className={styles.kpiValue}>{submissions.length ? maxScore.toFixed(2) : "--"}</p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Số bài Đạt (≥ 5.0)</p>
                <p className={styles.kpiValue} style={{ color: "#1d7a52" }}>
                  {passCount} / {submissions.length}
                </p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Chính sách xem bài</p>
                <p className={styles.kpiValue} style={{ fontSize: "1.1rem", paddingTop: 4 }}>
                  {room.allowReview ? "Cho xem đáp án" : "Đang khóa đáp án"}
                </p>
              </div>
            </div>

            {/* Histogram & Question accuracy */}
            <div className={styles.histGrid}>
              <div className={styles.histCard}>
                <div style={{ fontWeight: 900, fontSize: "1.02rem" }}>Phân bố điểm</div>
                {scoreBuckets.map((b) => {
                  const pct = submissions.length > 0 ? Math.round((b.count / submissions.length) * 100) : 0;
                  return (
                    <div key={b.label} className={styles.barRow}>
                      <span>{b.label}</span>
                      <div className={styles.barTrack}>
                        <div className={styles.barFill} style={{ width: `${pct}%`, background: b.color }} />
                      </div>
                      <span style={{ textAlign: "right" }}>{b.count} SV</span>
                    </div>
                  );
                })}
              </div>

              <div className={styles.histCard}>
                <div style={{ fontWeight: 900, fontSize: "1.02rem" }}>Tỷ lệ làm đúng từng câu</div>
                {SAMPLE_EXAM_QUESTIONS.slice(0, Math.min(6, room.numQuestions)).map((q, idx) => {
                  const right = submissions.filter((x) => {
                    const ans = (x.sub.answers[q.id] ?? "").trim();
                    return q.kind === "choice" ? ans === q.correctOptionId : ans !== "" && Number(ans) === q.correctNumber;
                  }).length;
                  const pct = submissions.length > 0 ? Math.round((right / submissions.length) * 100) : 0;
                  return (
                    <div key={q.id} className={styles.barRow}>
                      <span>Câu {idx + 1}</span>
                      <div className={styles.barTrack}>
                        <div className={styles.barFill} style={{ width: `${pct}%`, background: "#2f96cc" }} />
                      </div>
                      <span style={{ textAlign: "right" }}>{pct}%</span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Họ và tên</th>
                    <th>Nộp bài</th>
                    <th>Đã điền</th>
                    <th>Số câu đúng</th>
                    <th>Điểm (/10)</th>
                    <th style={{ textAlign: "right" }}>Chi tiết</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStudents
                    .slice((resultsPage - 1) * TABLE_PAGE_SIZE, resultsPage * TABLE_PAGE_SIZE)
                    .map((st) => {
                    const sub = st.submission;
                    return (
                      <tr key={st.id}>
                        <td style={{ fontWeight: 700 }}>{st.studentCode}</td>
                        <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                        <td>{sub ? sub.submittedAt : "Chưa nộp"}</td>
                        <td>{sub ? `${sub.answeredCount}/${room.numQuestions}` : "—"}</td>
                        <td>{sub ? `${sub.correctCount}/${room.numQuestions}` : "—"}</td>
                        <td style={{ fontWeight: 900, color: sub?.passed ? "#1d7a52" : "#b93b4b" }}>
                          {sub ? sub.score.toFixed(2) : "--"}
                        </td>
                        <td style={{ textAlign: "right" }}>
                          {sub && (
                            <button
                              type="button"
                              className={`${styles.smallBtn} ${styles.smallBtnBlue}`}
                              onClick={() => setInspectStudent(st)}
                            >
                              Xem bài làm
                            </button>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <TablePager page={resultsPage} totalItems={activeStudents.length} onChange={setResultsPage} />
          </div>
        )}
      </article>

      {/* Modal: Extend time confirmation */}
      {extendTarget && (
        <div
          className={cardStyles.backdrop}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setExtendTarget(null);
          }}
        >
          <div className={`${cardStyles.modal} animate-pop`} style={{ maxWidth: 460 }}>
            <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 900 }}>
              Cộng thêm thời gian làm bài
            </h2>
            <p style={{ margin: 0, fontWeight: 600 }}>
              Đối tượng: <strong>{extendTarget.type === "room" ? `Toàn phòng (${extendTarget.name})` : extendTarget.name}</strong>
            </p>
            <label className={styles.field}>
              <span className={styles.label}>Số phút cộng thêm</span>
              <input
                type="number"
                min={1}
                max={60}
                className={styles.input}
                value={extendMinutes}
                onChange={(e) => setExtendMinutes(Number(e.target.value) || 0)}
              />
            </label>
            {extendMinutes > 2 && (
              <div className={styles.alertWarn}>
                <span>Cộng bù trên 2 phút: thao tác này sẽ được ghi vào audit log của phòng thi.</span>
              </div>
            )}
            <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setExtendTarget(null)}>
                Hủy
              </button>
              <button type="button" className="cute-btn cute-btn-blue" onClick={applyExtendTime}>
                Xác nhận cộng +{extendMinutes} phút
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Inspect a student's paper & answer changes */}
      {inspectStudent && inspectStudent.submission && (
        <div
          className={cardStyles.backdrop}
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setInspectStudent(null);
          }}
        >
          <div className={`${cardStyles.modal} animate-pop`}>
            <div className={cardStyles.modalHead}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.35rem", fontWeight: 900 }}>
                  Bài làm: {inspectStudent.fullName} ({inspectStudent.studentCode})
                </h2>
                <p style={{ margin: "4px 0 0", fontWeight: 700, color: "var(--ink-muted)" }}>
                  Điểm: <strong>{inspectStudent.submission.score.toFixed(2)} / 10</strong> · Đúng {inspectStudent.submission.correctCount}/{room.numQuestions} câu · Số lần đổi đáp án: {inspectStudent.submission.changeCount} lần
                </p>
              </div>
              <button type="button" className={cardStyles.closeBtn} onClick={() => setInspectStudent(null)}>
                ✕
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {SAMPLE_EXAM_QUESTIONS.slice(0, Math.min(6, room.numQuestions)).map((q, idx) => {
                const ans = (inspectStudent.submission?.answers[q.id] ?? "").trim();
                const isRight =
                  q.kind === "choice"
                    ? ans !== "" && ans === q.correctOptionId
                    : ans !== "" && Number(ans) === q.correctNumber;
                const chosen = q.options?.find((o) => o.id === ans);
                const rightOpt = q.options?.find((o) => o.id === q.correctOptionId);

                return (
                  <div key={q.id} className={cardStyles.sectionBox} style={{ gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontWeight: 800 }}>
                      <span>Câu {idx + 1}</span>
                      <span style={{ color: isRight ? "#1d7a52" : "#b93b4b" }}>
                        {isRight ? "✓ Đúng" : "✕ Sai"}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700 }}>
                      {q.content.map((b) => (b.type === "image" ? b.alt : b.value)).join(" ")}
                    </div>
                    <div style={{ fontSize: "0.94rem", fontWeight: 600 }}>
                      Thí sinh chọn:{" "}
                      <strong>
                        {q.kind === "choice"
                          ? chosen
                            ? `${chosen.label}`
                            : "Bỏ trống"
                          : ans || "Bỏ trống"}
                      </strong>
                      {!isRight && (
                        <>
                          {" "}· Đáp án đúng:{" "}
                          <strong style={{ color: "#1d7a52" }}>
                            {q.kind === "choice" ? rightOpt?.label : q.correctNumber}
                          </strong>
                        </>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

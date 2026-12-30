"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ChangeEvent, FormEvent, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/Mascots";
import cardStyles from "@/features/student/cards.module.css";
import {
  addRosterToRoom,
  changeRoomStatus,
  deleteWaitingRoom,
  formatRoomDurationMin,
  formatViDateTime,
  getRoomDetail,
  previewOverflowSplit,
  removeRosterStudent,
  ROOM_STATUS_META,
  useRoomsRealtime,
  type RoomDetail,
  type RosterImportError,
} from "@/lib/roomApi";
import { getRoomStats, type RoomStatsResponse } from "@/lib/statsApi";
import { downloadSampleRosterCsv, parseRosterFile, validateAndMapRows } from "./excelParser";
import { DIFF_LABELS, TeacherRoomForm } from "./TeacherRoomForm";
import { UnknownStudentsAlert } from "./UnknownStudentsAlert";
import styles from "./teacher.module.css";

type RoomTab = "roster" | "monitor" | "results";
const TABLE_PAGE_SIZE = 10;

type StudentAddRow = { studentCode: string; fullName?: string; email?: string; row?: number };

function parseMssvText(raw: string): StudentAddRow[] {
  return raw
    .split(/[\r\n,;]+/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((studentCode, i) => ({ studentCode, row: i + 1 }));
}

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
        <button type="button" className={styles.smallBtn} disabled={page <= 1} onClick={() => onChange(page - 1)}>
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
        <button type="button" className={styles.smallBtn} disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Sau →
        </button>
      </div>
    </div>
  );
}

export function TeacherRoomDetailView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const pathname = usePathname();
  const roomsBasePath = pathname.startsWith("/admin") ? "/admin/rooms" : "/teacher/rooms";
  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RoomTab>("roster");
  const [editing, setEditing] = useState(false);

  // Atomic roster add (MANUAL MSSV list or EXCEL)
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [addSource, setAddSource] = useState<"MANUAL" | "EXCEL">("MANUAL");
  const [mssvInput, setMssvInput] = useState("");
  const [excelRows, setExcelRows] = useState<StudentAddRow[]>([]);
  const [excelFileName, setExcelFileName] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [rosterErrors, setRosterErrors] = useState<RosterImportError[]>([]);

  // Lifecycle modals
  const [pauseModalOpen, setPauseModalOpen] = useState(false);
  const [pauseReason, setPauseReason] = useState("");
  const [closeModalOpen, setCloseModalOpen] = useState(false);
  const [closeReason, setCloseReason] = useState("");
  const [actionBusy, setActionBusy] = useState(false);

  // Pagination
  const [rosterPage, setRosterPage] = useState(1);
  const [monitorPage, setMonitorPage] = useState(1);
  const [resultsPage, setResultsPage] = useState(1);
  const [roomStats, setRoomStats] = useState<RoomStatsResponse | null>(null);
  const [statsLoading, setStatsLoading] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    window.setTimeout(() => setToast(null), 4000);
  };

  const fetchDetail = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const detail = await getRoomDetail(roomId);
        setRoom(detail);
        setError(null);
        if (!silent) {
          if (detail.status === "RUNNING" || detail.status === "PAUSED") setActiveTab("monitor");
          else if (detail.status === "FINISHED" || detail.status === "CLOSED") setActiveTab("results");
          else setActiveTab("roster");
        }
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không thể tải thông tin phòng thi.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    void fetchDetail(false);
  }, [fetchDetail]);

  useEffect(() => {
    if (activeTab !== "results" || !room || room.status === "WAITING") return;
    let alive = true;
    setStatsLoading(true);
    getRoomStats(room.id)
      .then((res) => {
        if (alive) setRoomStats(res);
      })
      .catch(() => {
        if (alive) setRoomStats(null);
      })
      .finally(() => {
        if (alive) setStatsLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [activeTab, room]);

  useRoomsRealtime(() => {
    if (!editing) void fetchDetail(true);
  }, true, roomId);

  const pendingAddRows = useMemo(
    () => (addSource === "MANUAL" ? parseMssvText(mssvInput) : excelRows),
    [addSource, mssvInput, excelRows]
  );

  if (loading) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={68} mood="study" />
        <p style={{ margin: 0 }}>Đang tải chi tiết phòng thi...</p>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className={cardStyles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>{error || "Không tìm thấy phòng thi này"}</h2>
        <Link href="/teacher/rooms" className="cute-btn cute-btn-primary">
          ← Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  if (editing && room.status === "WAITING") {
    return (
      <div className={cardStyles.detailWrap}>
        <div className={cardStyles.pageTitleRow}>
          <h1 className={cardStyles.pageTitle}>Sửa phòng thi: {room.roomCode}</h1>
        </div>
        <TeacherRoomForm
          mode="edit"
          initialRoom={room}
          onCancel={() => setEditing(false)}
          onSaved={(updated) => {
            setRoom(updated);
            setEditing(false);
            notify("Đã cập nhật cấu hình và lịch phòng thi.");
          }}
        />
      </div>
    );
  }

  const statusMeta = ROOM_STATUS_META[room.status];
  const durationMin = formatRoomDurationMin(room.durationSeconds);
  const activeStudents = room.participants.filter((p) => p.status !== "KICKED");
  const isWaiting = room.status === "WAITING";
  const resultsLocked = room.status === "WAITING";
  const overflowPreview = previewOverflowSplit(activeStudents.length, pendingAddRows.length, room.maxParticipants);

  async function handleExcelUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setRosterErrors([]);
    try {
      const raw = await parseRosterFile(file);
      const parsed = validateAndMapRows(raw, new Set());
      const mapped: StudentAddRow[] = parsed.map((r) => ({
        row: r.rowNumber,
        studentCode: (r.studentCode || "").trim(),
        fullName: (r.fullName || "").trim() || undefined,
        email: (r.email || "").trim() || undefined,
      }));
      const missing = mapped.filter((r) => !r.studentCode);
      if (missing.length > 0) {
        setRosterErrors(missing.map((r) => ({ row: r.row, studentCode: "(trống)", reason: "Thiếu MSSV bắt buộc." })));
        return;
      }
      setExcelFileName(file.name);
      setExcelRows(mapped);
    } catch (err) {
      setRosterErrors([{ studentCode: "FILE", reason: err instanceof Error ? err.message : "Không đọc được file." }]);
    }
  }

  async function handleAddStudents(e?: FormEvent) {
    e?.preventDefault();
    if (!room || pendingAddRows.length === 0) return;
    setAdding(true);
    setRosterErrors([]);
    try {
      const res = await addRosterToRoom({
        roomId: room.id,
        source: addSource,
        students: pendingAddRows.map(({ studentCode, fullName, email }) => ({ studentCode, fullName, email })),
      });
      if (res.errors && res.errors.length > 0) {
        setRosterErrors(res.errors);
        return;
      }
      setMssvInput("");
      setExcelRows([]);
      setExcelFileName(null);
      await fetchDetail(true);
      const extraCount = res.createdRooms?.length ?? 0;
      notify(
        extraCount > 0
          ? `Đã thêm ${pendingAddRows.length} SV và tự tách ${extraCount} phòng mới cùng khung giờ!`
          : `Đã thêm thành công ${pendingAddRows.length} thí sinh vào phòng!`
      );
    } catch (err) {
      setRosterErrors([{ studentCode: "IMPORT", reason: err instanceof Error ? err.message : "Thêm thất bại (đã rollback)." }]);
    } finally {
      setAdding(false);
    }
  }

  async function handleRemoveStudent(userId: string) {
    if (!room || !isWaiting) return;
    if (!window.confirm("Xóa thí sinh khỏi phòng? Nếu phòng đã sinh đề, bài thi của họ sẽ bị hủy và không thể thêm lại vào phòng này.")) return;
    try {
      await removeRosterStudent(room.id, userId);
      await fetchDetail(true);
      notify("Đã xóa thí sinh khỏi phòng chờ.");
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thể xóa thí sinh.");
    }
  }

  async function handleDeleteRoom() {
    if (!room || !isWaiting) return;
    const target = (room.batchTotal ?? 1) > 1 ? `cả đợt gồm ${room.batchTotal} phòng` : `phòng "${room.title}"`;
    if (!window.confirm(`Xóa ${target}? Danh sách thí sinh cũng bị xóa và không khôi phục được.`)) return;
    try {
      await deleteWaitingRoom(room.id);
      router.push(roomsBasePath);
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thể xóa phòng thi.");
    }
  }

  async function runStatusAction(action: "START" | "PAUSE" | "RESUME" | "FINISH" | "CLOSE", reason?: string) {
    if (!room) return;
    if (action === "CLOSE" && !reason?.trim()) {
      notify("Bắt buộc nhập lý do khi chủ động đóng phòng (CV-22).");
      return;
    }
    if (action === "FINISH" && !window.confirm("Kết thúc ca thi ngay? Mọi bài chưa nộp sẽ được nộp với các đáp án đã lưu và không thể mở lại.")) return;
    setActionBusy(true);
    try {
      const updated = await changeRoomStatus({ roomId: room.id, action, reason: reason?.trim() || undefined });
      setRoom(updated);
      setPauseModalOpen(false);
      setPauseReason("");
      setCloseModalOpen(false);
      setCloseReason("");
      if (action === "START" || action === "RESUME" || action === "PAUSE") setActiveTab("monitor");
      else setActiveTab("results");
      notify(
        action === "START"
          ? "Phòng thi đã bắt đầu (ĐANG THI)."
          : action === "PAUSE"
            ? "Đã tạm dừng phòng thi — đồng hồ thí sinh đã dừng, vẫn chiếm 1/5 suất."
            : action === "RESUME"
              ? "Đã tiếp tục phòng thi từ thời gian còn lại."
              : action === "FINISH"
                ? "Đã hoàn thành ca thi và giải phóng suất phòng."
                : "Đã lưu bài làm, chốt điểm và chủ động đóng phòng."
      );
    } catch (err) {
      notify(err instanceof Error ? err.message : "Không thể đổi trạng thái phòng.");
    } finally {
      setActionBusy(false);
    }
  }

  function handleExportCsv() {
    if (!room) return;
    const header = "MSSV,Họ và tên,Email,Trạng thái bài,Bắt đầu,Nộp bài,Đã trả lời,Đúng,Điểm (/10),Kết quả\n";
    const lines = activeStudents
      .map((s) => {
        const sub = s.submission;
        if (!sub) {
          return `"${s.studentCode}","${s.fullName}","${s.email}",Chưa nộp,--,--,0/${room.questionCount},0/${room.questionCount},0.00,Chưa nộp`;
        }
        return `"${s.studentCode}","${s.fullName}","${s.email}",${sub.status},"${formatViDateTime(sub.startedAt)}","${formatViDateTime(sub.submittedAt)}",${sub.answeredCount}/${sub.totalCount},${sub.correctCount}/${sub.totalCount},${sub.score.toFixed(2)},${sub.passed ? "Đạt" : "Không đạt"}`;
      })
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `ket_qua_${room.roomCode}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const onlineCount = activeStudents.filter((s) => s.online).length;
  const offlineCount = activeStudents.length - onlineCount;
  const submissions = activeStudents
    .map((s) => ({ student: s, sub: s.submission }))
    .filter((x): x is { student: typeof activeStudents[number]; sub: NonNullable<typeof activeStudents[number]["submission"]> } => Boolean(x.sub));
  const avgScore = submissions.length > 0 ? submissions.reduce((sum, x) => sum + x.sub.score, 0) / submissions.length : 0;
  const passCount = submissions.filter((x) => x.sub.passed).length;

  return (
    <div className={cardStyles.detailWrap}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
        <Link href={roomsBasePath} className="cute-btn cute-btn-soft">
          ← Quay lại danh sách phòng
        </Link>
      </div>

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
        >
          {resultsLocked && <span aria-hidden="true">🔒</span>}
          <span>Kết quả &amp; Thống kê</span>
        </button>
      </div>

      {toast && <div className={styles.alertSuccess}>{toast}</div>}

      <article className={`${cardStyles.detailCard} animate-pop`}>
        <div className={cardStyles.detailHeader}>
          <div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8, flexWrap: "wrap" }}>
              <span className="cute-badge" style={{ background: statusMeta.bg, color: statusMeta.color, borderColor: statusMeta.border }}>
                {statusMeta.label}
              </span>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#125173", borderColor: "#9fd4e8" }}>
                Mã: {room.roomCode}
              </span>
              {room.batchId && (
                <span className="cute-badge" style={{ background: "#f2f0ff", color: "#533d9e", borderColor: "#cfc6f7" }}>
                  Đợt xếp phòng {room.batchIndex ? `· Phòng ${room.batchIndex}` : ""}
                </span>
              )}
            </div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.5rem, 2.5vw, 1.95rem)", fontWeight: 900 }}>
              {room.title}
            </h1>
            <p style={{ margin: "10px 0 0", fontWeight: 700, fontSize: "1rem", color: "var(--ink)" }}>
              {room.subjectName} · GV: {room.ownerName} · {room.questionCount} câu · {durationMin} phút
            </p>
            <p style={{ margin: "4px 0 0", fontWeight: 600, fontSize: "0.94rem", color: "var(--ink-muted)" }}>
              Mở: {formatViDateTime(room.scheduledStartAt)} → Kết thúc: {formatViDateTime(room.scheduledCloseAt)}
            </p>
          </div>
          {room.status === "PAUSED" ? <UsaBunny size={70} /> : <HachiCat size={70} />}
        </div>

        {room.status === "CLOSED" && room.closedReason && (
          <div className={styles.alertWarn}>
            <span>
              <strong>Lý do đóng phòng chủ động:</strong> {room.closedReason}
              {room.closedByName ? ` (${room.closedByName})` : ""}
            </span>
          </div>
        )}

        {room.prepareError && (
          <div className={styles.alertWarn} role="alert">
            <div>
              <strong>Chưa sinh được đề vì ngân hàng thiếu câu hỏi. Phòng sẽ không mở cho tới khi đủ câu.</strong>
              <ul style={{ margin: "6px 0 0", paddingLeft: 20 }}>
                {room.prepareError.shortages.map((s) => (
                  <li key={`${s.topicName}-${s.difficulty}`}>
                    {s.topicName} · {DIFF_LABELS[s.difficulty]}: cần {s.needed}, có {s.available}
                  </li>
                ))}
              </ul>
              Hãy thêm câu hoặc hiện lại câu đang ẩn trong ngân hàng đề thi; hệ thống tự thử lại.
            </div>
          </div>
        )}

        {/* TAB 1: THÍ SINH */}
        {activeTab === "roster" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {isWaiting ? (
              <div className={styles.excelBox} style={{ flexDirection: "column", alignItems: "stretch", gap: 12 }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                  <div>
                    <div style={{ fontWeight: 900, fontSize: "1.08rem", color: "#125173" }}>
                      Thêm thí sinh nguyên tử (MSSV hoặc Excel)
                    </div>
                    <div style={{ fontSize: "0.9rem", fontWeight: 600 }}>
                      Nếu vượt chỗ trống của phòng này, phần dư tự tách sang phòng mới cùng khung giờ/đợt. Không đủ suất → từ chối toàn bộ.
                    </div>
                  </div>
                  <div style={{ display: "inline-flex", gap: 8 }}>
                    <button
                      type="button"
                      className={`${styles.smallBtn} ${addSource === "MANUAL" ? styles.smallBtnBlue : ""}`}
                      onClick={() => setAddSource("MANUAL")}
                    >
                      Nhập MSSV
                    </button>
                    <button
                      type="button"
                      className={`${styles.smallBtn} ${addSource === "EXCEL" ? styles.smallBtnBlue : ""}`}
                      onClick={() => setAddSource("EXCEL")}
                    >
                      Import Excel
                    </button>
                  </div>
                </div>

                {addSource === "MANUAL" ? (
                  <textarea
                    className={styles.textarea}
                    value={mssvInput}
                    onChange={(e) => {
                      setMssvInput(e.target.value);
                      setRosterErrors([]);
                    }}
                    placeholder={"Nhập 1 hoặc nhiều MSSV (xuống dòng hoặc dấu phẩy)..."}
                  />
                ) : (
                  <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center" }}>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".xlsx,.csv,.tsv,.txt"
                      onChange={handleExcelUpload}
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
                        {excelFileName} ({excelRows.length} SV)
                      </span>
                    )}
                  </div>
                )}

                <UnknownStudentsAlert rows={pendingAddRows} fromFile={addSource === "EXCEL"} />

                {pendingAddRows.length > 0 && (
                  <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
                    <div style={{ fontSize: "0.94rem", fontWeight: 700 }}>
                      {overflowPreview.overflowRooms.length > 0 ? (
                        <>
                          Sẽ xếp <strong>{overflowPreview.intoCurrentRoom} SV</strong> vào phòng này +{" "}
                          <strong>{overflowPreview.overflowRooms.reduce((a, b) => a + b, 0)} SV</strong> tách sang{" "}
                          <strong>{overflowPreview.overflowRooms.length} phòng mới</strong> ({overflowPreview.overflowRooms.join(" + ")} SV).
                        </>
                      ) : (
                        <>Sẽ thêm cả <strong>{pendingAddRows.length} SV</strong> vào phòng này.</>
                      )}
                    </div>
                    <button
                      type="button"
                      className="cute-btn cute-btn-primary"
                      disabled={adding}
                      onClick={() => void handleAddStudents()}
                    >
                      {adding ? "Đang thêm..." : `Xác nhận thêm ${pendingAddRows.length} SV`}
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className={cardStyles.sectionBox}>
                <div style={{ fontWeight: 800 }}>
                  Danh sách thí sinh đã khóa vì phòng không còn ở trạng thái Chờ thi ({activeStudents.length} SV).
                </div>
              </div>
            )}

            {rosterErrors.length > 0 && (
              <div className={styles.previewBox} style={{ background: "var(--danger-soft)", borderColor: "#f2adb6" }}>
                <div style={{ fontWeight: 900, color: "#a93241" }}>
                  Không thể thêm — Chi tiết lỗi ({rosterErrors.length})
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

            {activeStudents.length === 0 ? (
              <div className={cardStyles.emptyState}>
                <ChiiBear size={64} mood="sleepy" />
                <p style={{ margin: 0 }}>Phòng thi chưa có thí sinh nào.</p>
              </div>
            ) : (
              <>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th style={{ width: 64 }}>STT</th>
                        <th>Họ và tên</th>
                        <th>MSSV</th>
                        <th>Email</th>
                        {isWaiting && <th style={{ width: 100, textAlign: "right" }}>Thao tác</th>}
                      </tr>
                    </thead>
                    <tbody>
                      {activeStudents
                        .slice((rosterPage - 1) * TABLE_PAGE_SIZE, rosterPage * TABLE_PAGE_SIZE)
                        .map((st, idx) => (
                          <tr key={st.userId}>
                            <td>{(rosterPage - 1) * TABLE_PAGE_SIZE + idx + 1}</td>
                            <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                            <td>{st.studentCode}</td>
                            <td>{st.email}</td>
                            {isWaiting && (
                              <td style={{ textAlign: "right" }}>
                                <button
                                  type="button"
                                  className={`${styles.smallBtn} ${styles.smallBtnDanger}`}
                                  onClick={() => void handleRemoveStudent(st.userId)}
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

            {isWaiting && (
              <div className={cardStyles.joinBox} style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)" }}>
                <button type="button" className="cute-btn cute-btn-blue" onClick={() => setEditing(true)}>
                  Sửa cấu hình / lịch phòng
                </button>
                <button type="button" className="cute-btn cute-btn-danger" onClick={() => void handleDeleteRoom()}>
                  Xóa phòng chờ
                </button>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: GIÁM SÁT & ĐIỀU HÀNH */}
        {activeTab === "monitor" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {room.status === "WAITING" && (
              <div className={cardStyles.joinBox}>
                <div>
                  <div style={{ fontWeight: 800, fontSize: "1.1rem", marginBottom: 4 }}>Phòng đang Chờ thi</div>
                  <div style={{ fontSize: "0.95rem", fontWeight: 600 }}>
                    Phòng sẽ <strong>tự động rút đề trước {room.drawLeadMinutes} phút</strong> và tự mở đúng lịch{" "}
                    <strong>{formatViDateTime(room.scheduledStartAt)}</strong>.
                  </div>
                </div>
                <span
                  className="cute-badge"
                  style={{ background: "#fff8de", color: "#8f6706", borderColor: "#f3d473", padding: "8px 14px", fontSize: "0.92rem" }}
                >
                  Tự mở theo lịch
                </span>
              </div>
            )}

            {room.status === "PAUSED" && (
              <div className={styles.alertWarn}>
                <span>
                  ⏸ Phòng thi đang <strong>TẠM DỪNG</strong> từ {formatViDateTime(room.pausedAt)}. Đồng hồ của thí sinh đã dừng và phòng <strong>vẫn chiếm 1/5 suất thi</strong>.
                </span>
              </div>
            )}

            {(room.status === "RUNNING" || room.status === "PAUSED") && (
              <>
                <div className={styles.kpiGrid}>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Đang kết nối</p>
                    <p className={styles.kpiValue} style={{ color: "#1d7a52" }}>
                      {onlineCount} / {activeStudents.length}
                    </p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Mất kết nối</p>
                    <p className={styles.kpiValue} style={{ color: offlineCount > 0 ? "#b93b4b" : "var(--ink)" }}>
                      {offlineCount}
                    </p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Thời lượng làm bài</p>
                    <p className={styles.kpiValue}>{durationMin} phút</p>
                  </div>
                  <div className={styles.kpiCard}>
                    <p className={styles.kpiLabel}>Lần tạm dừng</p>
                    <p className={styles.kpiValue}>{room.pauseHistory.length}</p>
                  </div>
                </div>

                <div className={cardStyles.joinBox} style={{ background: "var(--blue-soft)", borderColor: "#9fd4e8" }}>
                  <div>
                    <div style={{ fontWeight: 800, fontSize: "1.08rem", color: "#125173" }}>
                      Điều hành vòng đời phòng thi
                    </div>
                    <div style={{ fontSize: "0.92rem", fontWeight: 600 }}>
                      Đóng khẩn cấp sẽ lưu &amp; nộp bài hiện tại, bắt buộc ghi rõ lý do và không thể mở lại.
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                    {room.status === "RUNNING" ? (
                      <button type="button" className="cute-btn cute-btn-soft" disabled={actionBusy} onClick={() => setPauseModalOpen(true)}>
                        ⏸ Tạm dừng phòng
                      </button>
                    ) : (
                      <button type="button" className="cute-btn cute-btn-blue" disabled={actionBusy} onClick={() => void runStatusAction("RESUME")}>
                        ▶ Tiếp tục phòng
                      </button>
                    )}
                    <button type="button" className="cute-btn cute-btn-primary" disabled={actionBusy} onClick={() => void runStatusAction("FINISH")}>
                      Kết thúc bình thường
                    </button>
                    <button type="button" className="cute-btn cute-btn-danger" disabled={actionBusy} onClick={() => setCloseModalOpen(true)}>
                      Đóng khẩn cấp
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Lịch sử tạm dừng / tiếp tục */}
            {room.pauseHistory.length > 0 && (
              <div className={styles.previewBox}>
                <div style={{ fontWeight: 900, fontSize: "1.02rem" }}>Lịch sử tạm dừng &amp; tiếp tục</div>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Tạm dừng lúc</th>
                        <th>Người tạm dừng</th>
                        <th>Tiếp tục lúc</th>
                        <th>Người tiếp tục</th>
                        <th>Lý do</th>
                      </tr>
                    </thead>
                    <tbody>
                      {room.pauseHistory.map((h) => (
                        <tr key={h.id}>
                          <td>{formatViDateTime(h.pausedAt)}</td>
                          <td>{h.pausedByName}</td>
                          <td>{h.resumedAt ? formatViDateTime(h.resumedAt) : <strong style={{ color: "#a85200" }}>Đang dừng</strong>}</td>
                          <td>{h.resumedByName || "—"}</td>
                          <td>{h.reason || "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Thí sinh</th>
                    <th>Kết nối</th>
                    <th>Số câu đã lưu</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStudents
                    .slice((monitorPage - 1) * TABLE_PAGE_SIZE, monitorPage * TABLE_PAGE_SIZE)
                    .map((st) => (
                      <tr key={st.userId}>
                        <td style={{ fontWeight: 700 }}>{st.studentCode}</td>
                        <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                        <td>
                          {st.online ? (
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
                            {st.savedAnswers} / {room.questionCount}
                          </strong>{" "}
                          câu
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
            <TablePager page={monitorPage} totalItems={activeStudents.length} onChange={setMonitorPage} />
          </div>
        )}

        {/* TAB 3: KẾT QUẢ & THỐNG KÊ (FR-36 / FR-38) */}
        {activeTab === "results" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <div className={styles.kpiGrid}>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Đã nộp bài</p>
                <p className={styles.kpiValue}>
                  {roomStats?.kpi.submittedCount ?? submissions.length} / {activeStudents.length}
                </p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Điểm trung bình</p>
                <p className={styles.kpiValue} style={{ color: "#1e78a8" }}>
                  {(roomStats?.kpi.avgScore ?? avgScore).toFixed(2)}
                </p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Cao nhất / Thấp nhất</p>
                <p className={styles.kpiValue}>
                  {roomStats ? `${roomStats.kpi.maxScore.toFixed(2)} / ${roomStats.kpi.minScore.toFixed(2)}` : "—"}
                </p>
              </div>
              <div className={styles.kpiCard}>
                <p className={styles.kpiLabel}>Tỷ lệ Đạt</p>
                <p className={styles.kpiValue} style={{ color: "#1d7a52" }}>
                  {roomStats ? `${roomStats.kpi.passRatePct}% (${roomStats.kpi.passCount})` : `${passCount}`}
                </p>
              </div>
            </div>

            {roomStats && roomStats.scoreDistribution.length > 0 && (
              <div className={styles.previewBox}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                  <div style={{ fontWeight: 900, fontSize: "1.05rem" }}>Phân bố điểm của phòng (FR-38)</div>
                  {statsLoading && <span style={{ fontSize: "0.84rem", color: "var(--ink-muted)", fontWeight: 700 }}>Đang cập nhật…</span>}
                </div>
                <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                  {roomStats.scoreDistribution.map((b) => {
                    const total = Math.max(1, roomStats.kpi.submittedCount);
                    const pct = Math.round((b.count / total) * 100);
                    return (
                      <div key={b.label} style={{ display: "flex", flexDirection: "column", gap: 4 }}>
                        <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.9rem", fontWeight: 800 }}>
                          <span>{b.label}</span>
                          <span>{b.count} bài ({pct}%)</span>
                        </div>
                        <div className={styles.barTrack} style={{ height: 14 }}>
                          <div className={styles.barFill} style={{ width: `${pct}%`, background: b.color }} />
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {roomStats && roomStats.questionStats.length > 0 && (
              <div className={styles.previewBox}>
                <div style={{ fontWeight: 900, fontSize: "1.05rem" }}>
                  Tỷ lệ trả lời đúng từng câu (xếp từ câu khó nhất)
                </div>
                <div className={styles.tableWrap}>
                  <table className={styles.table}>
                    <thead>
                      <tr>
                        <th>Nội dung câu hỏi</th>
                        <th>Chủ đề</th>
                        <th>Độ khó</th>
                        <th style={{ textAlign: "center" }}>Số SV gặp</th>
                        <th style={{ textAlign: "right" }}>Tỷ lệ đúng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {roomStats.questionStats.map((q) => (
                        <tr key={q.questionId}>
                          <td style={{ maxWidth: 340, fontWeight: 700 }}>{q.preview || "(Câu hỏi)"}</td>
                          <td>{q.topicName}</td>
                          <td>{q.difficulty}</td>
                          <td style={{ textAlign: "center" }}>{q.assignedCount}</td>
                          <td style={{ textAlign: "right", fontWeight: 900, color: q.correctPct < 50 ? "#b93b4b" : q.correctPct >= 80 ? "#1d7a52" : "#1e78a8" }}>
                            {q.correctCount}/{q.assignedCount} ({q.correctPct}%)
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button type="button" className="cute-btn cute-btn-blue" onClick={handleExportCsv}>
                Xuất bảng điểm CSV
              </button>
            </div>

            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>MSSV</th>
                    <th>Thí sinh</th>
                    <th>Trạng thái bài</th>
                    <th>Đã trả lời</th>
                    <th>Số câu đúng</th>
                    <th>Điểm (/10)</th>
                  </tr>
                </thead>
                <tbody>
                  {activeStudents
                    .slice((resultsPage - 1) * TABLE_PAGE_SIZE, resultsPage * TABLE_PAGE_SIZE)
                    .map((st) => {
                      const sub = st.submission;
                      return (
                        <tr key={st.userId}>
                          <td style={{ fontWeight: 700 }}>{st.studentCode}</td>
                          <td style={{ fontWeight: 800 }}>{st.fullName}</td>
                          <td>{sub ? (sub.status === "AUTO_SUBMITTED" ? "Tự động nộp" : "Đã nộp") : "Chưa nộp"}</td>
                          <td>{sub ? `${sub.answeredCount}/${sub.totalCount}` : "—"}</td>
                          <td>{sub ? `${sub.correctCount}/${sub.totalCount}` : "—"}</td>
                          <td style={{ fontWeight: 900 }}>{sub ? sub.score.toFixed(2) : "—"}</td>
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

      {/* Modal: Tạm dừng phòng */}
      {pauseModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.45)",
            display: "grid",
            placeItems: "center",
            zIndex: 80,
            padding: 16,
          }}
        >
          <div className={styles.formCard} style={{ maxWidth: 460, width: "100%" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900 }}>Tạm dừng phòng thi</h2>
            <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 600 }}>
              Đồng hồ của tất cả thí sinh sẽ dừng lại. Phòng <strong>vẫn chiếm 1/5 suất thi</strong>.
            </p>
            <label className={styles.field}>
              <span className={styles.label}>Lý do tạm dừng (tùy chọn)</span>
              <input
                className={styles.input}
                value={pauseReason}
                onChange={(e) => setPauseReason(e.target.value)}
                placeholder="Ví dụ: Kiểm tra sự cố mạng phòng máy..."
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setPauseModalOpen(false)}>
                Hủy
              </button>
              <button type="button" className="cute-btn cute-btn-primary" disabled={actionBusy} onClick={() => void runStatusAction("PAUSE", pauseReason)}>
                Xác nhận tạm dừng
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal: Đóng phòng khẩn cấp (bắt buộc nhập lý do) */}
      {closeModalOpen && (
        <div
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.45)",
            display: "grid",
            placeItems: "center",
            zIndex: 80,
            padding: 16,
          }}
        >
          <div className={styles.formCard} style={{ maxWidth: 480, width: "100%" }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: "#9b3342" }}>
              Đóng phòng thi khẩn cấp
            </h2>
            <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 600 }}>
              Hệ thống sẽ lưu toàn bộ đáp án hiện tại, nộp và chấm bài rồi mới chuyển phòng sang <strong>Đã đóng</strong> (không thể mở lại).
            </p>
            <label className={styles.field}>
              <span className={styles.label}>Lý do đóng phòng (bắt buộc) *</span>
              <textarea
                className={styles.textarea}
                value={closeReason}
                onChange={(e) => setCloseReason(e.target.value)}
                placeholder="Nhập rõ lý do đóng phòng (ví dụ: sai dữ kiện câu 7, sự cố phòng thi)..."
              />
            </label>
            <div style={{ display: "flex", justifyContent: "flex-end", gap: 10 }}>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => setCloseModalOpen(false)}>
                Hủy
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-danger"
                disabled={actionBusy || !closeReason.trim()}
                onClick={() => void runStatusAction("CLOSE", closeReason)}
              >
                Xác nhận đóng phòng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

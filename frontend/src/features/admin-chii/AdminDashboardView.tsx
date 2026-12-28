"use client";

import { FormEvent, useState } from "react";
import { UsaBunny } from "@/components/mascot/ChiikawaMascots";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import tStyles from "@/features/teacher-chii/teacher.module.css";
import {
  INITIAL_ADMIN_ROOMS,
  INITIAL_ADMIN_SUBJECTS,
  INITIAL_IP_STATS,
  TRAFFIC_SERIES,
  type AdminRoomSummary,
  type AdminSubjectItem,
  type GatewayIpStat,
} from "./adminData";

export function AdminDashboardView() {
  const [ipStats, setIpStats] = useState<GatewayIpStat[]>(INITIAL_IP_STATS);
  const [rooms, setRooms] = useState<AdminRoomSummary[]>(INITIAL_ADMIN_ROOMS);
  const [subjects, setSubjects] = useState<AdminSubjectItem[]>(INITIAL_ADMIN_SUBJECTS);
  const [newSubjectName, setNewSubjectName] = useState("");

  // System config states
  const [practiceEnabled, setPracticeEnabled] = useState(true);
  const [incidentThreshold, setIncidentThreshold] = useState(30);
  const [sessionTimeoutMin, setSessionTimeoutMin] = useState(30);
  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  function handleDisconnectIp(ip: string) {
    setIpStats((prev) =>
      prev.map((row) =>
        row.ip === ip ? { ...row, connections: 0, disconnected: true, lastAction: "Admin ngắt kết nối" } : row
      )
    );
    notify(`Đã gửi lệnh ngắt toàn bộ kết nối từ IP ${ip}.`);
  }

  function handleCloseRoom(roomId: string) {
    setRooms((prev) => prev.map((r) => (r.id === roomId ? { ...r, status: "CLOSED" } : r)));
    notify("Đã đóng khẩn cấp phòng thi (phát ROOM_CLOSED).");
  }

  function handleRegradeRoom(roomName: string) {
    notify(`Đã đưa phòng "${roomName}" vào hàng đợi chấm lại.`);
  }

  function handleAddSubject(e: FormEvent) {
    e.preventDefault();
    const name = newSubjectName.trim();
    if (!name) return;
    setSubjects((prev) => [
      ...prev,
      { id: `subj-${Date.now()}`, name, questionCount: 0, roomCount: 0 },
    ]);
    setNewSubjectName("");
    notify(`Đã thêm môn học "${name}".`);
  }

  function handleDeleteSubject(subj: AdminSubjectItem) {
    if (subj.questionCount > 0 || subj.roomCount > 0) {
      notify(`Không thể xóa "${subj.name}" vì đang có ${subj.questionCount} câu hỏi / ${subj.roomCount} phòng thi tham chiếu.`);
      return;
    }
    setSubjects((prev) => prev.filter((s) => s.id !== subj.id));
    notify(`Đã xóa môn học "${subj.name}".`);
  }

  const totalConns = ipStats.reduce((sum, r) => sum + r.connections, 0);
  const totalBlocked = ipStats.reduce((sum, r) => sum + r.blockedRequests, 0);
  const runningRooms = rooms.filter((r) => r.status === "RUNNING").length;
  const maxConnSeries = Math.max(...TRAFFIC_SERIES.map((d) => d.conns), 1);

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <h1 className={cardStyles.pageTitle}>Hệ thống &amp; Mạng</h1>
        </div>
        <UsaBunny size={52} />
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}

      {/* Top Gateway KPIs */}
      <div className={tStyles.kpiGrid}>
        <div className={tStyles.kpiCard}>
          <p className={tStyles.kpiLabel}>Kết nối socket hiện tại</p>
          <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>
            {totalConns} / 300
          </p>
        </div>
        <div className={tStyles.kpiCard}>
          <p className={tStyles.kpiLabel}>Phòng thi đang chạy</p>
          <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>
            {runningRooms} / 5
          </p>
        </div>
        <div className={tStyles.kpiCard}>
          <p className={tStyles.kpiLabel}>Request bị chặn (429/403)</p>
          <p className={tStyles.kpiValue} style={{ color: totalBlocked > 0 ? "#b93b4b" : "var(--ink)" }}>
            {totalBlocked}
          </p>
        </div>
        <div className={tStyles.kpiCard}>
          <p className={tStyles.kpiLabel}>Gateway Event Loop</p>
          <p className={tStyles.kpiValue} style={{ color: "#1d7a52", fontSize: "1.15rem", paddingTop: 6 }}>
            ● Hoạt động (TLS 1.3)
          </p>
        </div>
      </div>

      <div className={cardStyles.contentLayout}>
        {/* Left main column: Traffic chart + IP table + Active rooms */}
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          {/* Concurrent Connections Bar Chart */}
          <section className={tStyles.formCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
                Kết nối đồng thời &amp; Lưu lượng mạng (12 phút gần nhất)
              </h2>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                C Gateway · /admin/net
              </span>
            </div>

            <div style={{ display: "grid", gridTemplateColumns: "repeat(7, minmax(0, 1fr))", gap: 10, alignItems: "end", height: 180, paddingTop: 18 }}>
              {TRAFFIC_SERIES.map((pt) => {
                const heightPct = Math.round((pt.conns / maxConnSeries) * 100);
                return (
                  <div key={pt.label} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, height: "100%", justifyContent: "flex-end" }}>
                    <span style={{ fontSize: "0.86rem", fontWeight: 800, color: "#165d84" }}>{pt.conns}</span>
                    <div
                      style={{
                        width: "100%",
                        maxWidth: 46,
                        height: `${Math.max(14, heightPct)}%`,
                        borderRadius: "12px 12px 6px 6px",
                        background: "linear-gradient(180deg, #2f96cc 0%, #79c7e6 100%)",
                        border: "2px solid #1e78a8",
                      }}
                      title={`${pt.conns} kết nối · ${pt.kbps} KB/s`}
                    />
                    <span style={{ fontSize: "0.82rem", fontWeight: 700, color: "var(--ink-muted)" }}>{pt.label}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Gateway IP Connections Table */}
          <section className={tStyles.formCard}>
            <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>Kết nối theo IP</h2>
            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Địa chỉ IP</th>
                    <th>Kết nối</th>
                    <th>Vào / Ra</th>
                    <th>Bị chặn</th>
                    <th>Gần nhất</th>
                    <th style={{ textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {ipStats.map((row) => (
                    <tr key={row.ip} style={row.disconnected ? { opacity: 0.52 } : undefined}>
                      <td style={{ fontWeight: 800 }}>{row.ip}</td>
                      <td>{row.connections}</td>
                      <td>
                        {row.bytesInKb} / {row.bytesOutKb} KB
                      </td>
                      <td style={{ color: row.blockedRequests > 0 ? "#b93b4b" : "var(--ink)", fontWeight: 800 }}>
                        {row.blockedRequests}
                      </td>
                      <td>{row.lastAction}</td>
                      <td style={{ textAlign: "right" }}>
                        {!row.disconnected ? (
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                            onClick={() => handleDisconnectIp(row.ip)}
                          >
                            Ngắt IP
                          </button>
                        ) : (
                          <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>Đã ngắt</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* All Exam Rooms Supervision */}
          <section className={tStyles.formCard}>
            <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>Giám sát toàn bộ phòng thi</h2>
            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Phòng thi</th>
                    <th>Giảng viên</th>
                    <th>Trạng thái</th>
                    <th>Sĩ số</th>
                    <th style={{ textAlign: "right" }}>Điều hành</th>
                  </tr>
                </thead>
                <tbody>
                  {rooms.map((r) => (
                    <tr key={r.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{r.name}</div>
                        <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                          {r.code} · {r.openAt}
                        </div>
                      </td>
                      <td>{r.teacher}</td>
                      <td>
                        <span
                          className={
                            r.status === "RUNNING"
                              ? tStyles.statusOnline
                              : r.status === "CLOSED"
                                ? "cute-badge"
                                : "cute-badge"
                          }
                          style={
                            r.status === "WAITING"
                              ? { background: "#fff8de", color: "#8f6706", borderColor: "#f3d473" }
                              : r.status === "CLOSED"
                                ? { background: "#e9f7fd", color: "#1e6f91", borderColor: "#9fd6ee" }
                                : undefined
                          }
                        >
                          {r.status === "RUNNING" ? "Đang thi" : r.status === "WAITING" ? "Chờ mở" : "Đã đóng"}
                        </span>
                      </td>
                      <td>
                        {r.participants}/{r.maxParticipants}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        {r.status === "RUNNING" ? (
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                            onClick={() => handleCloseRoom(r.id)}
                          >
                            Đóng khẩn cấp
                          </button>
                        ) : r.status === "CLOSED" ? (
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                            onClick={() => handleRegradeRoom(r.name)}
                          >
                            Chấm lại
                          </button>
                        ) : (
                          <span style={{ fontSize: "0.88rem", color: "var(--ink-muted)", fontWeight: 700 }}>—</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>

        {/* Right sticky panel: Quick Config + Subject Catalog */}
        <aside style={{ display: "flex", flexDirection: "column", gap: 18, position: "sticky", top: 90 }}>
          <section className={tStyles.formCard} style={{ padding: 20, gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 900 }}>Cấu hình hệ thống</h2>

            <label className={tStyles.checkLabel} style={{ fontSize: "0.94rem" }}>
              <input
                type="checkbox"
                className={tStyles.checkbox}
                checked={practiceEnabled}
                onChange={(e) => setPracticeEnabled(e.target.checked)}
              />
              <span>Bật chế độ Luyện tập</span>
            </label>

            <label className={tStyles.field}>
              <span className={tStyles.label} style={{ fontSize: "0.88rem" }}>Ngưỡng sự cố mạng (% offline)</span>
              <input
                type="number"
                min={10}
                max={90}
                className={tStyles.input}
                value={incidentThreshold}
                onChange={(e) => setIncidentThreshold(Number(e.target.value) || 30)}
              />
            </label>

            <label className={tStyles.field}>
              <span className={tStyles.label} style={{ fontSize: "0.88rem" }}>Hết hạn phiên rảnh (phút)</span>
              <input
                type="number"
                min={5}
                max={120}
                className={tStyles.input}
                value={sessionTimeoutMin}
                onChange={(e) => setSessionTimeoutMin(Number(e.target.value) || 30)}
              />
            </label>

            <button
              type="button"
              className="cute-btn cute-btn-primary"
              onClick={() => notify("Đã lưu cấu hình hệ thống!")}
            >
              Lưu cấu hình
            </button>
          </section>

          <section className={tStyles.formCard} style={{ padding: 20, gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 900 }}>Danh mục môn học</h2>
            <form onSubmit={handleAddSubject} style={{ display: "flex", gap: 8 }}>
              <input
                className={tStyles.input}
                style={{ padding: "8px 12px", fontSize: "0.92rem" }}
                value={newSubjectName}
                onChange={(e) => setNewSubjectName(e.target.value)}
                placeholder="Tên môn mới..."
              />
              <button type="submit" className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}>
                + Thêm
              </button>
            </form>

            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {subjects.map((s) => (
                <div
                  key={s.id}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 8,
                    padding: "8px 12px",
                    borderRadius: 12,
                    background: "var(--bg-cream)",
                    border: "1.5px solid var(--border)",
                    fontSize: "0.9rem",
                    fontWeight: 700,
                  }}
                >
                  <div>
                    <div>{s.name}</div>
                    <div style={{ fontSize: "0.78rem", color: "var(--ink-muted)" }}>
                      {s.questionCount} câu · {s.roomCount} phòng
                    </div>
                  </div>
                  <button
                    type="button"
                    className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                    style={{ padding: "4px 10px", fontSize: "0.78rem" }}
                    onClick={() => handleDeleteSubject(s)}
                  >
                    Xóa
                  </button>
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}

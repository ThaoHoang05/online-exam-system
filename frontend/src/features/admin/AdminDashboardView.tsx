"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { UsaBunny } from "@/components/mascot/Mascots";
import cardStyles from "@/features/student/cards.module.css";
import tStyles from "@/features/teacher/teacher.module.css";
import { formatExamError, MSG, sendExamRequest } from "@/lib/examClient";
import { getSystemOverviewStats, type SystemOverviewStats } from "@/lib/statsApi";

type SettingEntry = {
  value: number | boolean;
  min?: number;
  max?: number;
  updatedBy: string | null;
  updatedAt: string | null;
};

type SettingsMap = Record<string, SettingEntry>;

const SETTING_LABELS: Record<string, string> = {
  max_running_rooms: "Số phòng thi đồng thời tối đa (RUNNING + PAUSED)",
  max_students_per_room: "Số thí sinh tối đa mỗi phòng",
  max_students_per_batch: "Số sinh viên tối đa mỗi đợt xếp phòng",
  min_room_gap_minutes: "Khoảng nghỉ tối thiểu giữa hai ca thi (phút)",
  default_pass_score: "Điểm đạt mặc định (thang 10)",
  practice_enabled: "Bật chế độ Luyện tập cho sinh viên",
  network_incident_pct: "Ngưỡng % mất kết nối để tự tạm dừng phòng",
  session_idle_minutes: "Thời hạn phiên rảnh (phút)",
  max_failed_logins: "Số lần đăng nhập sai tối đa trước khi khóa tạm",
};

export function AdminDashboardView() {
  const [settings, setSettings] = useState<SettingsMap>({});
  const [draft, setDraft] = useState<Record<string, number | boolean>>({});
  const [editing, setEditing] = useState(false);
  const [savingAll, setSavingAll] = useState(false);
  const [overview, setOverview] = useState<SystemOverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setErrMsg(null);
    try {
      const res = await sendExamRequest<{ settings: SettingsMap }>(MSG.CONFIG_GET, {});
      if (!res.ok || !res.data) {
        setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      setSettings(res.data.settings);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadSettings();
    getSystemOverviewStats()
      .then(setOverview)
      .catch(() => setOverview(null));
  }, [loadSettings]);

  function startEdit() {
    const nextDraft: Record<string, number | boolean> = {};
    for (const [k, item] of Object.entries(settings)) {
      nextDraft[k] = item.value;
    }
    setDraft(nextDraft);
    setErrMsg(null);
    setToast(null);
    setEditing(true);
  }

  function cancelEdit() {
    setEditing(false);
    setErrMsg(null);
  }

  async function saveAllChanges() {
    const changed = Object.entries(draft).filter(([k, val]) => settings[k] && settings[k].value !== val);
    if (changed.length === 0) {
      setEditing(false);
      return;
    }

    setSavingAll(true);
    setErrMsg(null);
    setToast(null);
    try {
      const updatedMap: SettingsMap = { ...settings };
      for (const [key, value] of changed) {
        const res = await sendExamRequest<{ setting: { key: string } & SettingEntry }>(MSG.CONFIG_SET, {
          key,
          value,
        });
        if (!res.ok || !res.data) {
          setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
          setSettings(updatedMap);
          return;
        }
        const { key: k, ...entry } = res.data.setting;
        updatedMap[k] = entry;
      }
      setSettings(updatedMap);
      setEditing(false);
      setToast(`Đã lưu ${changed.length} thay đổi cấu hình hệ thống.`);
    } finally {
      setSavingAll(false);
    }
  }

  const kpiCards = overview
    ? [
        {
          label: "Người dùng (SV / GV / Admin)",
          value: `${overview.usersByRole.STUDENT} / ${overview.usersByRole.TEACHER} / ${overview.usersByRole.ADMIN}`,
          bg: "#fff2f6",
          border: "#f5c7d5",
          color: "#b83c63",
        },
        {
          label: "Câu hỏi hiển thị (Thi / LT)",
          value: `${overview.questionsByBank.EXAM} / ${overview.questionsByBank.PRACTICE}`,
          bg: "#edf7fd",
          border: "#b8dff2",
          color: "#15618a",
        },
        {
          label: "Phòng chiếm suất (Đang / Dừng)",
          value: `${overview.roomsByStatus.RUNNING + overview.roomsByStatus.PAUSED} / 5`,
          bg: "#eaf9f2",
          border: "#aee3cb",
          color: "#1b7850",
        },
        {
          label: "Bài thi đã nộp (TB toàn hệ)",
          value: `${overview.totalSubmittedExamAttempts} (${overview.avgExamScore.toFixed(2)})`,
          bg: "#fff8e1",
          border: "#f3d986",
          color: "#966804",
        },
      ]
    : [];

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Cấu hình &amp; Tổng quan hệ thống</h1>
        <UsaBunny size={54} />
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {kpiCards.length > 0 && (
        <div className={tStyles.kpiGrid}>
          {kpiCards.map((c) => (
            <div
              key={c.label}
              className={tStyles.kpiCard}
              style={{
                background: c.bg,
                borderColor: c.border,
                borderWidth: 2,
                boxShadow: "0 4px 0 rgba(70, 50, 44, 0.05)",
              }}
            >
              <p className={tStyles.kpiLabel} style={{ color: "#5c4a43" }}>
                {c.label}
              </p>
              <p className={tStyles.kpiValue} style={{ color: c.color, fontSize: "1.42rem" }}>
                {c.value}
              </p>
            </div>
          ))}
        </div>
      )}

      <div className={cardStyles.contentLayout}>
        <section className={tStyles.formCard} style={{ gap: 16 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <div>
              <h2 style={{ margin: 0, fontSize: "1.22rem", fontWeight: 900 }}>
                Cấu hình giới hạn hệ thống
              </h2>
              <p style={{ margin: "2px 0 0", fontSize: "0.86rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                {editing
                  ? "Đang ở chế độ chỉnh sửa — nhấn Lưu để áp dụng tất cả thay đổi."
                  : "Nhấn Sửa ở góc phải để thay đổi các giới hạn hệ thống."}
              </p>
            </div>

            {!loading && Object.keys(settings).length > 0 && (
              <div style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
                {editing ? (
                  <>
                    <button
                      type="button"
                      className="cute-btn cute-btn-soft"
                      disabled={savingAll}
                      onClick={cancelEdit}
                      style={{ padding: "8px 16px", fontSize: "0.92rem" }}
                    >
                      Hủy
                    </button>
                    <button
                      type="button"
                      className="cute-btn cute-btn-primary"
                      disabled={savingAll}
                      onClick={() => void saveAllChanges()}
                      style={{ padding: "8px 20px", fontSize: "0.92rem" }}
                    >
                      {savingAll ? "Đang lưu..." : "Lưu"}
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="cute-btn cute-btn-blue"
                    onClick={startEdit}
                    style={{ padding: "8px 18px", fontSize: "0.92rem" }}
                  >
                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      <path d="M12 20h9" />
                      <path d="M16.5 3.5a2.121 2.121 0 1 1 3 3L7 19l-4 1 1-4Z" />
                    </svg>
                    Sửa
                  </button>
                )}
              </div>
            )}
          </div>

          {loading ? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 700 }}>Đang tải cấu hình từ máy chủ...</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              {Object.entries(settings).map(([key, item]) => {
                const currentVal = editing && Object.hasOwn(draft, key) ? draft[key] : item.value;
                return (
                  <div
                    key={key}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 12,
                      flexWrap: "wrap",
                      padding: "13px 16px",
                      borderRadius: 14,
                      background: editing ? "#fffaf3" : "#fcf8f4",
                      border: `1.5px solid ${editing ? "#b8dff2" : "#ebe0d8"}`,
                      transition: "background 0.15s ease, border-color 0.15s ease",
                    }}
                  >
                    <div>
                      <div style={{ fontWeight: 800, color: "var(--ink)", fontSize: "0.98rem" }}>
                        {SETTING_LABELS[key] ?? key}
                      </div>
                      <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", fontWeight: 600 }}>
                        {typeof item.min === "number" ? `Giới hạn: ${item.min} – ${item.max}` : "Bật / Tắt"}
                        {item.updatedBy ? ` · Cập nhật bởi ${item.updatedBy}` : ""}
                      </div>
                    </div>

                    {editing ? (
                      typeof currentVal === "boolean" ? (
                        <button
                          type="button"
                          onClick={() => setDraft((prev) => ({ ...prev, [key]: !currentVal }))}
                          className="cute-badge"
                          style={{
                            cursor: "pointer",
                            padding: "7px 14px",
                            fontSize: "0.88rem",
                            fontWeight: 800,
                            background: currentVal ? "#e9faf2" : "#f6ecee",
                            color: currentVal ? "#1b7850" : "#9b3342",
                            borderColor: currentVal ? "#8cd9b7" : "#e5aeb7",
                          }}
                        >
                          {currentVal ? "● Đang bật (Bấm để tắt)" : "○ Đang tắt (Bấm để bật)"}
                        </button>
                      ) : (
                        <input
                          type="number"
                          className={tStyles.numCellInput}
                          style={{ width: 96, borderColor: "#79c7e6", background: "#fff" }}
                          min={item.min}
                          max={item.max}
                          step={key === "default_pass_score" ? 0.5 : 1}
                          value={currentVal}
                          onChange={(e) => {
                            const num = Number(e.target.value);
                            setDraft((prev) => ({ ...prev, [key]: num }));
                          }}
                        />
                      )
                    ) : typeof item.value === "boolean" ? (
                      <span
                        className="cute-badge"
                        style={{
                          padding: "5px 14px",
                          fontSize: "0.88rem",
                          fontWeight: 800,
                          background: item.value ? "#e9faf2" : "#f6ecee",
                          color: item.value ? "#1b7850" : "#9b3342",
                          borderColor: item.value ? "#9ee2c2" : "#e7b4bc",
                        }}
                      >
                        {item.value ? "Đang bật" : "Đang tắt"}
                      </span>
                    ) : (
                      <span
                        style={{
                          minWidth: 68,
                          textAlign: "center",
                          padding: "5px 14px",
                          borderRadius: 12,
                          background: "#fff",
                          border: "1.5px solid #e6d8cf",
                          fontWeight: 900,
                          fontSize: "1rem",
                          color: "#15618a",
                        }}
                      >
                        {item.value}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <aside style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <section className={tStyles.formCard} style={{ padding: 20, gap: 12 }}>
            <h2 style={{ margin: 0, fontSize: "1.06rem", fontWeight: 900 }}>Lối tắt quản trị</h2>
            <Link href="/admin/rooms" className="cute-btn cute-btn-primary">
              Quản lý phòng thi →
            </Link>
            <Link href="/admin/users" className="cute-btn cute-btn-soft">
              Quản lý tài khoản →
            </Link>
            <Link href="/admin/catalog" className="cute-btn cute-btn-blue">
              Danh mục &amp; Kiểm duyệt đề →
            </Link>
            <Link href="/admin/logs" className="cute-btn cute-btn-soft">
              Xem Audit Log →
            </Link>
          </section>

          <section className={tStyles.formCard} style={{ padding: 20, gap: 8, background: "#fffaf3" }}>
            <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 900 }}>Trạng thái mở rộng</h2>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-muted)", fontWeight: 600, lineHeight: 1.5 }}>
              Giám sát Server Console (CV-41) sẽ được tích hợp khi nhóm hoàn tất kiểm thử tải 250 bot (H15).
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

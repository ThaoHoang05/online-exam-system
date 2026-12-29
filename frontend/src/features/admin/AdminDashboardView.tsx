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
  const [overview, setOverview] = useState<SystemOverviewStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingKey, setSavingKey] = useState<string | null>(null);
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

  async function handleSaveSetting(key: string, value: number | boolean) {
    setSavingKey(key);
    setErrMsg(null);
    setToast(null);
    try {
      const res = await sendExamRequest<{ setting: { key: string } & SettingEntry }>(MSG.CONFIG_SET, {
        key,
        value,
      });
      if (!res.ok || !res.data) {
        setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      const { key: k, ...entry } = res.data.setting;
      setSettings((prev) => ({ ...prev, [k]: entry }));
      setToast(`Đã lưu cấu hình "${SETTING_LABELS[k] ?? k}".`);
    } finally {
      setSavingKey(null);
    }
  }

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Cấu hình &amp; Tổng quan hệ thống</h1>
        <UsaBunny size={52} />
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {overview && (
        <div className={tStyles.kpiGrid}>
          <div className={tStyles.kpiCard}>
            <p className={tStyles.kpiLabel}>Người dùng (SV / GV / Admin)</p>
            <p className={tStyles.kpiValue} style={{ fontSize: "1.32rem" }}>
              {overview.usersByRole.STUDENT} / {overview.usersByRole.TEACHER} / {overview.usersByRole.ADMIN}
            </p>
          </div>
          <div className={tStyles.kpiCard}>
            <p className={tStyles.kpiLabel}>Câu hỏi hiển thị (Thi / LT)</p>
            <p className={tStyles.kpiValue} style={{ fontSize: "1.32rem" }}>
              {overview.questionsByBank.EXAM} / {overview.questionsByBank.PRACTICE}
            </p>
          </div>
          <div className={tStyles.kpiCard}>
            <p className={tStyles.kpiLabel}>Phòng chiếm suất (Đang / Dừng)</p>
            <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>
              {overview.roomsByStatus.RUNNING + overview.roomsByStatus.PAUSED} / 5
            </p>
          </div>
          <div className={tStyles.kpiCard}>
            <p className={tStyles.kpiLabel}>Bài thi đã nộp (TB toàn hệ)</p>
            <p className={tStyles.kpiValue} style={{ color: "#1e78a8", fontSize: "1.32rem" }}>
              {overview.totalSubmittedExamAttempts} ({overview.avgExamScore.toFixed(2)})
            </p>
          </div>
        </div>
      )}

      <div className={cardStyles.contentLayout}>
        <section className={tStyles.formCard}>
          <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
            Cấu hình giới hạn hệ thống (FR-42)
          </h2>

          {loading ? (
            <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 700 }}>Đang tải cấu hình từ máy chủ...</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
              {Object.entries(settings).map(([key, item]) => (
                <div
                  key={key}
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 12,
                    flexWrap: "wrap",
                    padding: "12px 14px",
                    borderRadius: 14,
                    background: "var(--bg-cream)",
                    border: "1.5px solid var(--border)",
                  }}
                >
                  <div>
                    <div style={{ fontWeight: 800 }}>{SETTING_LABELS[key] ?? key}</div>
                    <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)", fontWeight: 600 }}>
                      {typeof item.min === "number" ? `Giới hạn: ${item.min} – ${item.max}` : "Bật / Tắt"}
                      {item.updatedBy ? ` · Cập nhật bởi ${item.updatedBy}` : ""}
                    </div>
                  </div>

                  {typeof item.value === "boolean" ? (
                    <button
                      type="button"
                      className={`${tStyles.smallBtn} ${item.value ? tStyles.smallBtnBlue : ""}`}
                      disabled={savingKey === key}
                      onClick={() => void handleSaveSetting(key, !item.value)}
                    >
                      {item.value ? "Đang bật (Bấm để tắt)" : "Đang tắt (Bấm để bật)"}
                    </button>
                  ) : (
                    <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                      <input
                        type="number"
                        className={tStyles.numCellInput}
                        min={item.min}
                        max={item.max}
                        step={key === "default_pass_score" ? 0.5 : 1}
                        value={item.value}
                        onChange={(e) => {
                          const num = Number(e.target.value);
                          setSettings((prev) => ({ ...prev, [key]: { ...prev[key], value: num } }));
                        }}
                      />
                      <button
                        type="button"
                        className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                        disabled={savingKey === key}
                        onClick={() => void handleSaveSetting(key, item.value)}
                      >
                        {savingKey === key ? "..." : "Lưu"}
                      </button>
                    </div>
                  )}
                </div>
              ))}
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

          <section className={tStyles.formCard} style={{ padding: 20, gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: "1.02rem", fontWeight: 900 }}>Trạng thái mở rộng</h2>
            <p style={{ margin: 0, fontSize: "0.88rem", color: "var(--ink-muted)", fontWeight: 600, lineHeight: 1.5 }}>
              Giám sát phòng đang thi và Server Console (CV-32, CV-41) sẽ hiển thị dữ liệu thời gian thực sau khi module Phòng thi (`0x40–0x4F`) hoàn thành.
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}

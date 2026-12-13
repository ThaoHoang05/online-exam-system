"use client";

import { useMemo, useState } from "react";
import { ChiiDropdown, type DropdownOption } from "@/features/student-chii/ChiiDropdown";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import tStyles from "@/features/teacher-chii/teacher.module.css";
import {
  INITIAL_AUDIT_LOGS,
  INITIAL_CRYPTO_KEY,
  type AuditLogEntry,
  type CryptoKeyInfo,
} from "./adminData";

type LogTab = "audit" | "crypto";

const LEVEL_OPTIONS: DropdownOption<"ALL" | "INFO" | "WARN">[] = [
  { value: "ALL", label: "Mọi mức độ", dotColor: "#c9b5ae" },
  { value: "INFO", label: "INFO (Bình thường)", dotColor: "#6fd3a6" },
  { value: "WARN", label: "WARN (Cảnh báo)", dotColor: "#f06e7d" },
];

export function AdminLogsView() {
  const [activeTab, setActiveTab] = useState<LogTab>("audit");
  const [logs] = useState<AuditLogEntry[]>(INITIAL_AUDIT_LOGS);
  const [query, setQuery] = useState("");
  const [levelFilter, setLevelFilter] = useState<"ALL" | "INFO" | "WARN">("ALL");
  const [hmacResult, setHmacResult] = useState<"IDLE" | "OK">("IDLE");

  // AES-256-GCM key management & integrity demo
  const [keyInfo, setKeyInfo] = useState<CryptoKeyInfo>(INITIAL_CRYPTO_KEY);
  const [tamperSimulated, setTamperSimulated] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  const filteredLogs = useMemo(() => {
    const q = query.trim().toLowerCase();
    return logs.filter((l) => {
      if (levelFilter !== "ALL" && l.level !== levelFilter) return false;
      if (
        q &&
        !l.user.toLowerCase().includes(q) &&
        !l.ip.toLowerCase().includes(q) &&
        !l.action.toLowerCase().includes(q) &&
        !l.target.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [logs, query, levelFilter]);

  function handleVerifyHmac() {
    setHmacResult("OK");
    notify(`Đã xác minh chuỗi HMAC trên ${logs.length}/${logs.length} dòng log — toàn vẹn, không bị sửa đổi.`);
  }

  function handleExportLogs() {
    const header = "Thời gian,Người dùng,IP,Hành động,Đối tượng,Kết quả,Mức độ,HMAC\n";
    const lines = filteredLogs
      .map((l) => `"${l.ts}","${l.user}","${l.ip}","${l.action}","${l.target}","${l.result}","${l.level}","${l.hmacShort}"`)
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audit_logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleIntegrityCheck() {
    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;

    if (tamperSimulated) {
      setKeyInfo((k) => ({ ...k, lastCheckAt: stamp, integrityStatus: "TAMPERED" }));
      notify("⚠ Phát hiện thẻ xác thực GCM sai ở 1 bản ghi result_enc! Dữ liệu điểm có thể đã bị sửa trái phép.");
    } else {
      setKeyInfo((k) => ({ ...k, lastCheckAt: stamp, integrityStatus: "OK" }));
      notify(`✓ INTEGRITY_CHECK hoàn tất: ${keyInfo.sealedRecords}/${keyInfo.sealedRecords} bản ghi toàn vẹn.`);
    }
  }

  function handleRotateKey() {
    const now = new Date();
    const stamp = `${String(now.getDate()).padStart(2, "0")}/${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()} · ${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
    const randHex = Math.floor(Math.random() * 0xffffff).toString(16).padStart(6, "0");

    setKeyInfo((k) => ({
      ...k,
      version: k.version + 1,
      createdAt: stamp,
      fingerprint: `SHA256:${randHex}...${randHex.split("").reverse().join("")}`,
      lastCheckAt: stamp,
    }));
    notify(`Đã xoay khóa AES-256-GCM sang phiên bản v${keyInfo.version + 1} và mã hóa lại theo lô.`);
  }

  return (
    <div className={cardStyles.detailWrap}>
      <div className={cardStyles.detailTabs} role="tablist" aria-label="Nhật ký và bảo mật">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "audit"}
          onClick={() => setActiveTab("audit")}
          className={`${cardStyles.detailTab} ${activeTab === "audit" ? cardStyles.detailTabActive : ""}`}
        >
          Audit Log ({logs.length})
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "crypto"}
          onClick={() => setActiveTab("crypto")}
          className={`${cardStyles.detailTab} ${activeTab === "crypto" ? cardStyles.detailTabActive : ""}`}
        >
          Mã hóa AES-GCM
        </button>
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}

      {activeTab === "audit" && (
        <div className={cardStyles.contentLayout}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <button type="button" className="cute-btn cute-btn-blue" onClick={handleVerifyHmac}>
                  Kiểm tra chuỗi HMAC
                </button>
                {hmacResult === "OK" && (
                  <span className={tStyles.statusOnline}>✓ Chuỗi HMAC toàn vẹn</span>
                )}
              </div>

              <button type="button" className="cute-btn cute-btn-soft" onClick={handleExportLogs}>
                Xuất file CSV
              </button>
            </div>

            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người dùng</th>
                    <th>IP</th>
                    <th>Hành động</th>
                    <th>Kết quả</th>
                    <th>HMAC</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredLogs.map((l) => (
                    <tr key={l.id}>
                      <td style={{ whiteSpace: "nowrap" }}>{l.ts}</td>
                      <td style={{ fontWeight: 800 }}>{l.user}</td>
                      <td>{l.ip}</td>
                      <td>
                        <div style={{ fontWeight: 700 }}>{l.action}</div>
                        <div style={{ fontSize: "0.82rem", color: "var(--ink-muted)" }}>{l.target}</div>
                      </td>
                      <td>
                        {l.level === "WARN" || l.result !== "OK" ? (
                          <span className={tStyles.statusOffline}>{l.result}</span>
                        ) : (
                          <span className={tStyles.statusOnline}>OK</span>
                        )}
                      </td>
                      <td style={{ fontFamily: "ui-monospace, Consolas, monospace", fontSize: "0.86rem" }}>
                        {l.hmacShort}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc Audit Log">
            <h2 className={cardStyles.sidebarHeading}>Bộ lọc Log</h2>

            <div className={cardStyles.sidebarField}>
              <label htmlFor="admin-log-search" className={cardStyles.sidebarLabel}>
                Tìm theo user / IP / hành động
              </label>
              <div className={cardStyles.searchWrap}>
                <span className={cardStyles.searchIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </span>
                <input
                  id="admin-log-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="IP, username..."
                  className={cardStyles.searchInput}
                />
                {query && (
                  <button type="button" className={cardStyles.searchClear} onClick={() => setQuery("")} aria-label="Xóa">
                    ✕
                  </button>
                )}
              </div>
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Mức độ</span>
              <ChiiDropdown value={levelFilter} options={LEVEL_OPTIONS} onChange={setLevelFilter} ariaLabel="Lọc theo mức độ log" />
            </div>
          </aside>
        </div>
      )}

      {activeTab === "crypto" && (
        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          {keyInfo.integrityStatus === "TAMPERED" && (
            <div className={tStyles.alertWarn} role="alert">
              <span>
                ⚠ <strong>INTEGRITY_ERROR:</strong> Phát hiện 1 bản ghi <code>result_enc</code> bị thay đổi ngoài hệ thống (sai thẻ xác thực AES-256-GCM)!
              </span>
            </div>
          )}

          <div className={tStyles.kpiGrid}>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Phiên bản khóa hiện tại</p>
              <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>
                Key v{keyInfo.version}
              </p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Bản ghi đã niêm phong</p>
              <p className={tStyles.kpiValue}>{keyInfo.sealedRecords}</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Trạng thái toàn vẹn</p>
              <p
                className={tStyles.kpiValue}
                style={{ color: keyInfo.integrityStatus === "OK" ? "#1d7a52" : "#b93b4b", fontSize: "1.18rem", paddingTop: 5 }}
              >
                {keyInfo.integrityStatus === "OK" ? "✓ Toàn vẹn" : "✕ Lỗi thẻ GCM"}
              </p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Lần kiểm tra gần nhất</p>
              <p className={tStyles.kpiValue} style={{ fontSize: "1rem", paddingTop: 8 }}>
                {keyInfo.lastCheckAt}
              </p>
            </div>
          </div>

          <section className={tStyles.formCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
              <div>
                <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900 }}>
                  Quản lý khóa AES-256-GCM (chỉ lưu trong RAM của Gateway)
                </h2>
                <p style={{ margin: "6px 0 0", fontSize: "0.95rem", fontWeight: 600, color: "var(--ink-muted)" }}>
                  Dấu vân tay khóa: <code style={{ fontWeight: 800, color: "var(--ink)" }}>{keyInfo.fingerprint}</code> · Tạo lúc {keyInfo.createdAt}
                </p>
              </div>
            </div>

            <div className={cardStyles.joinBox} style={{ background: "var(--bg-cream)", borderColor: "var(--border-strong)" }}>
              <label className={tStyles.checkLabel}>
                <input
                  type="checkbox"
                  className={tStyles.checkbox}
                  checked={tamperSimulated}
                  onChange={(e) => setTamperSimulated(e.target.checked)}
                />
                <span>Giả lập 1 dòng <code>result_enc</code> bị sửa trong CSDL (để demo báo động đỏ)</span>
              </label>

              <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
                <button type="button" className="cute-btn cute-btn-blue" onClick={handleIntegrityCheck}>
                  Chạy INTEGRITY_CHECK
                </button>
                <button type="button" className="cute-btn cute-btn-primary" onClick={handleRotateKey}>
                  Đổi khóa mới (Rotate Key)
                </button>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}

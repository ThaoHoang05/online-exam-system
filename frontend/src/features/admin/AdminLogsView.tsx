"use client";

import { useCallback, useEffect, useState } from "react";
import { ChiiBear } from "@/components/mascot/Mascots";
import { Dropdown, type DropdownOption } from "@/features/student/Dropdown";
import cardStyles from "@/features/student/cards.module.css";
import tStyles from "@/features/teacher/teacher.module.css";
import { formatExamError, MSG, sendExamRequest } from "@/lib/examClient";

type AuditLogRow = {
  id: string;
  at: string;
  user: { id: string; loginName: string } | null;
  ip: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  entityName: string | null;
  result: "SUCCESS" | "DENIED" | "FAILURE";
  details: Record<string, unknown> | null;
};

const RESULT_OPTIONS: DropdownOption<"ALL" | "SUCCESS" | "DENIED" | "FAILURE">[] = [
  { value: "ALL", label: "Mọi kết quả", dotColor: "#c9b5ae" },
  { value: "SUCCESS", label: "Thành công (SUCCESS)", dotColor: "#6fd3a6" },
  { value: "DENIED", label: "Bị từ chối (DENIED)", dotColor: "#ffd966" },
  { value: "FAILURE", label: "Thất bại (FAILURE)", dotColor: "#f06e7d" },
];

export function AdminLogsView() {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const [resultFilter, setResultFilter] = useState<"ALL" | "SUCCESS" | "DENIED" | "FAILURE">("ALL");
  const [userFilter, setUserFilter] = useState("ALL");
  const [userOptions, setUserOptions] = useState<DropdownOption<string>[]>([
    { value: "ALL", label: "Tất cả người dùng", dotColor: "#c9b5ae" },
  ]);
  const [actionFilter, setActionFilter] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");

  useEffect(() => {
    void sendExamRequest<{ items: Array<{ id: string; loginName: string; displayName: string }> }>(MSG.ACCOUNT_LIST, {
      q: "",
      role: null,
      status: null,
      page: 1,
    }).then((res) => {
      if (!res.ok || !res.data?.items) return;
      setUserOptions([
        { value: "ALL", label: "Tất cả người dùng", dotColor: "#c9b5ae" },
        ...res.data.items.map((u) => ({
          value: u.id,
          label: `${u.loginName} (${u.displayName})`,
        })),
      ]);
    });
  }, []);

  const fetchLogs = useCallback(
    async (cursor?: string | null) => {
      setLoading(true);
      setErrMsg(null);
      try {
        const res = await sendExamRequest<{ items: AuditLogRow[]; nextCursor: string | null }>(MSG.LOG_QUERY, {
          userId: userFilter === "ALL" ? undefined : userFilter,
          result: resultFilter === "ALL" ? undefined : resultFilter,
          action: actionFilter.trim() || undefined,
          from: fromDate || undefined,
          to: toDate || undefined,
          cursor: cursor || undefined,
        });
        if (!res.ok || !res.data) {
          setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
          return;
        }
        if (cursor) {
          setLogs((prev) => [...prev, ...res.data!.items]);
        } else {
          setLogs(res.data.items);
        }
        setNextCursor(res.data.nextCursor);
      } finally {
        setLoading(false);
      }
    },
    [userFilter, resultFilter, actionFilter, fromDate, toDate]
  );

  useEffect(() => {
    void fetchLogs(null);
  }, [fetchLogs]);

  function handleExportLogs() {
    const header = "Thời gian,Người dùng,IP,Hành động,Đối tượng,Kết quả,Chi tiết\n";
    const lines = logs
      .map((l) =>
        [
          new Date(l.at).toLocaleString("vi-VN"),
          l.user?.loginName ?? "system",
          l.ip ?? "",
          l.action,
          l.entityName ?? l.entityId ?? "",
          l.result,
          JSON.stringify(l.details ?? {}),
        ]
          .map((v) => `"${String(v).replaceAll('"', '""')}"`)
          .join(",")
      )
      .join("\n");
    const blob = new Blob(["\uFEFF" + header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "audit_logs.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className={cardStyles.detailWrap}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Nhật ký hoạt động hệ thống (Audit Log)</h1>
        <button type="button" className="cute-btn cute-btn-soft" onClick={handleExportLogs} disabled={logs.length === 0}>
          Xuất CSV
        </button>
      </div>

      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      <div className={cardStyles.contentLayout}>
        <div className={tStyles.formCard} style={{ gap: 14 }}>
          {loading && logs.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={58} mood="study" />
              <p style={{ margin: 0 }}>Đang tải nhật ký...</p>
            </div>
          ) : logs.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={62} mood="sleepy" />
              <p style={{ margin: 0 }}>Không có dòng log nào khớp bộ lọc.</p>
            </div>
          ) : (
            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Thời gian</th>
                    <th>Người dùng / IP</th>
                    <th>Hành động</th>
                    <th>Đối tượng</th>
                    <th>Kết quả</th>
                  </tr>
                </thead>
                <tbody>
                  {logs.map((l) => (
                    <tr key={l.id}>
                      <td style={{ whiteSpace: "nowrap", fontSize: "0.86rem" }}>
                        {new Date(l.at).toLocaleString("vi-VN")}
                      </td>
                      <td>
                        <div style={{ fontWeight: 800 }}>{l.user?.loginName ?? "—"}</div>
                        <div style={{ fontSize: "0.8rem", color: "var(--ink-muted)" }}>{l.ip ?? "—"}</div>
                      </td>
                      <td>
                        <code>{l.action}</code>
                      </td>
                      <td style={{ fontSize: "0.86rem" }}>
                        {l.entityName ?? l.entityId ?? l.entityType ?? "—"}
                      </td>
                      <td>
                        <span
                          className="cute-badge"
                          style={
                            l.result === "SUCCESS"
                              ? { background: "var(--mint-soft)", color: "#1d7a52", borderColor: "#9ee2c2" }
                              : l.result === "DENIED"
                                ? { background: "#fff8de", color: "#8f6706", borderColor: "#f3d473" }
                                : { background: "var(--danger-soft)", color: "#b93b4b", borderColor: "#f4b6be" }
                          }
                        >
                          {l.result}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {nextCursor && (
            <div style={{ display: "flex", justifyContent: "center" }}>
              <button type="button" className="cute-btn cute-btn-soft" disabled={loading} onClick={() => void fetchLogs(nextCursor)}>
                {loading ? "Đang tải..." : "Tải thêm 50 dòng cũ hơn"}
              </button>
            </div>
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc log">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Người dùng</span>
            <Dropdown value={userFilter} options={userOptions} onChange={setUserFilter} ariaLabel="Lọc theo người dùng" />
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Kết quả</span>
            <Dropdown value={resultFilter} options={RESULT_OPTIONS} onChange={setResultFilter} ariaLabel="Lọc theo kết quả" />
          </div>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="log-action" className={cardStyles.sidebarLabel}>Mã hành động</label>
            <input
              id="log-action"
              className={cardStyles.searchInput}
              value={actionFilter}
              onChange={(e) => setActionFilter(e.target.value)}
              placeholder="vd: auth.login, question.edit..."
            />
          </div>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="log-from" className={cardStyles.sidebarLabel}>Từ ngày</label>
            <input id="log-from" type="date" className={tStyles.input} value={fromDate} onChange={(e) => setFromDate(e.target.value)} />
          </div>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="log-to" className={cardStyles.sidebarLabel}>Đến ngày</label>
            <input id="log-to" type="date" className={tStyles.input} value={toDate} onChange={(e) => setToDate(e.target.value)} />
          </div>
        </aside>
      </div>
    </div>
  );
}

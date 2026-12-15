"use client";

import { useMemo, useState } from "react";
import { ChiiDropdown, type DropdownOption } from "@/features/student-chii/ChiiDropdown";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import tStyles from "@/features/teacher-chii/teacher.module.css";
import {
  INITIAL_ADMIN_USERS,
  INITIAL_SESSIONS,
  type ActiveSession,
  type AdminUser,
  type AdminUserRole,
  type AdminUserStatus,
} from "./adminData";

type UsersTab = "accounts" | "sessions";

const ROLE_FILTER_OPTIONS: DropdownOption<"ALL" | AdminUserRole>[] = [
  { value: "ALL", label: "Tất cả vai trò", dotColor: "#c9b5ae" },
  { value: "STUDENT", label: "Sinh viên", dotColor: "#ff8fae" },
  { value: "TEACHER", label: "Giảng viên", dotColor: "#2f96cc" },
  { value: "ADMIN", label: "Admin", dotColor: "#8663cc" },
];

const STATUS_FILTER_OPTIONS: DropdownOption<"ALL" | AdminUserStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "PENDING", label: "Chờ duyệt", dotColor: "#ffd966" },
  { value: "ACTIVE", label: "Hoạt động", dotColor: "#6fd3a6" },
  { value: "LOCKED", label: "Bị khóa", dotColor: "#f06e7d" },
];

const ROLE_LABEL: Record<AdminUserRole, string> = {
  STUDENT: "Sinh viên",
  TEACHER: "Giảng viên",
  ADMIN: "Admin",
};

export function AdminUsersView() {
  const [activeTab, setActiveTab] = useState<UsersTab>("accounts");
  const [users, setUsers] = useState<AdminUser[]>(INITIAL_ADMIN_USERS);
  const [sessions, setSessions] = useState<ActiveSession[]>(INITIAL_SESSIONS);

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | AdminUserRole>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | AdminUserStatus>("ALL");
  const [toast, setToast] = useState<string | null>(null);

  function notify(msg: string) {
    setToast(msg);
    window.setTimeout(() => setToast(null), 3500);
  }

  const pendingCount = useMemo(() => users.filter((u) => u.status === "PENDING").length, [users]);

  const filteredUsers = useMemo(() => {
    const q = query.trim().toLowerCase();
    return users
      .filter((u) => {
        if (roleFilter !== "ALL" && u.role !== roleFilter) return false;
        if (statusFilter !== "ALL" && u.status !== statusFilter) return false;
        if (
          q &&
          !u.fullName.toLowerCase().includes(q) &&
          !u.username.toLowerCase().includes(q) &&
          !u.email.toLowerCase().includes(q) &&
          !(u.studentCode ?? "").toLowerCase().includes(q)
        ) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        // Pending teacher approvals always float to the top
        if (a.status === "PENDING" && b.status !== "PENDING") return -1;
        if (b.status === "PENDING" && a.status !== "PENDING") return 1;
        return 0;
      });
  }, [users, query, roleFilter, statusFilter]);

  function handleApprove(id: string, name: string) {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, status: "ACTIVE" } : u)));
    notify(`Đã duyệt tài khoản giảng viên "${name}".`);
  }

  function handleToggleLock(user: AdminUser) {
    const nextStatus: AdminUserStatus = user.status === "LOCKED" ? "ACTIVE" : "LOCKED";
    setUsers((prev) =>
      prev.map((u) =>
        u.id === user.id ? { ...u, status: nextStatus, failedLogins: nextStatus === "ACTIVE" ? 0 : u.failedLogins } : u
      )
    );
    if (nextStatus === "LOCKED") {
      setSessions((prev) => prev.filter((s) => s.userId !== user.id));
    }
    notify(
      nextStatus === "LOCKED"
        ? `Đã khóa tài khoản "${user.username}" và thu hồi phiên đang mở.`
        : `Đã mở khóa tài khoản "${user.username}".`
    );
  }

  function handleResetPassword(user: AdminUser) {
    notify(`Đã đặt lại mật khẩu tạm thời cho "${user.username}" và thu hồi các phiên cũ.`);
  }

  function handleChangeRole(id: string, nextRole: AdminUserRole) {
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, role: nextRole } : u)));
    notify(`Đã cập nhật vai trò thành ${ROLE_LABEL[nextRole]}.`);
  }

  function handleRevokeSession(ses: ActiveSession) {
    setSessions((prev) => prev.filter((s) => s.id !== ses.id));
    notify(`Đã thu hồi phiên của "${ses.username}" (${ses.ip}) — gửi SESSION_REVOKED.`);
  }

  return (
    <div className={cardStyles.detailWrap}>
      <div className={cardStyles.detailTabs} role="tablist" aria-label="Quản lý người dùng và phiên">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "accounts"}
          onClick={() => setActiveTab("accounts")}
          className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${activeTab === "accounts" ? cardStyles.detailTabActiveBlue : ""}`}
        >
          Tài khoản ({users.length}){pendingCount > 0 ? ` · ${pendingCount} chờ duyệt` : ""}
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "sessions"}
          onClick={() => setActiveTab("sessions")}
          className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${activeTab === "sessions" ? cardStyles.detailTabActiveBlue : ""}`}
        >
          Phiên hoạt động ({sessions.length})
        </button>
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}

      {activeTab === "accounts" && (
        <div className={cardStyles.contentLayout}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {pendingCount > 0 && (
              <div className={tStyles.alertWarn} style={{ background: "var(--yellow-soft)", borderColor: "#f0be38", color: "#7c5905" }}>
                <span>
                  Có <strong>{pendingCount} tài khoản Giảng viên</strong> đang chờ Admin duyệt quyền (chưa duyệt chỉ có quyền như Sinh viên).
                </span>
              </div>
            )}

            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Người dùng</th>
                    <th>Vai trò</th>
                    <th>Trạng thái</th>
                    <th style={{ textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUsers.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>
                          {u.fullName}{" "}
                          {u.studentCode && (
                            <span style={{ color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.88rem" }}>
                              ({u.studentCode})
                            </span>
                          )}
                        </div>
                        <div style={{ fontSize: "0.86rem", color: "var(--ink-muted)" }}>
                          @{u.username} · {u.email}
                        </div>
                      </td>
                      <td>
                        <select
                          className={tStyles.select}
                          style={{ width: "auto", padding: "6px 10px", fontSize: "0.9rem" }}
                          value={u.role}
                          disabled={u.username === "admin"}
                          onChange={(e) => handleChangeRole(u.id, e.target.value as AdminUserRole)}
                          aria-label={`Vai trò của ${u.fullName}`}
                        >
                          <option value="STUDENT">Sinh viên</option>
                          <option value="TEACHER">Giảng viên</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                      </td>
                      <td>
                        {u.status === "PENDING" ? (
                          <span className="cute-badge" style={{ background: "#fff8de", color: "#8f6706", borderColor: "#f3d473" }}>
                            Chờ duyệt
                          </span>
                        ) : u.status === "LOCKED" ? (
                          <span className={tStyles.statusOffline}>
                            Bị khóa{u.failedLogins >= 5 ? " (sai 5 lần)" : ""}
                          </span>
                        ) : (
                          <span className={tStyles.statusOnline}>Hoạt động</span>
                        )}
                      </td>
                      <td style={{ textAlign: "right" }}>
                        <div style={{ display: "inline-flex", gap: 8, flexWrap: "wrap", justifyContent: "flex-end" }}>
                          {u.status === "PENDING" && (
                            <button
                              type="button"
                              className="cute-btn cute-btn-blue"
                              style={{ padding: "6px 14px", fontSize: "0.86rem" }}
                              onClick={() => handleApprove(u.id, u.fullName)}
                            >
                              Duyệt
                            </button>
                          )}
                          {u.username !== "admin" && (
                            <>
                              <button
                                type="button"
                                className={tStyles.smallBtn}
                                onClick={() => handleResetPassword(u)}
                              >
                                Reset MK
                              </button>
                              <button
                                type="button"
                                className={`${tStyles.smallBtn} ${u.status === "LOCKED" ? tStyles.smallBtnBlue : tStyles.smallBtnDanger}`}
                                onClick={() => handleToggleLock(u)}
                              >
                                {u.status === "LOCKED" ? "Mở khóa" : "Khóa"}
                              </button>
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc tài khoản">
            <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

            <div className={cardStyles.sidebarField}>
              <label htmlFor="admin-user-search" className={cardStyles.sidebarLabel}>
                Tìm kiếm
              </label>
              <div className={cardStyles.searchWrap}>
                <span className={cardStyles.searchIcon} aria-hidden="true">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="11" cy="11" r="8" />
                    <line x1="21" y1="21" x2="16.65" y2="16.65" />
                  </svg>
                </span>
                <input
                  id="admin-user-search"
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Tên, MSSV, email..."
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
              <span className={cardStyles.sidebarLabel}>Vai trò</span>
              <ChiiDropdown value={roleFilter} options={ROLE_FILTER_OPTIONS} onChange={setRoleFilter} ariaLabel="Lọc theo vai trò" />
            </div>

            <div className={cardStyles.sidebarField}>
              <span className={cardStyles.sidebarLabel}>Trạng thái</span>
              <ChiiDropdown value={statusFilter} options={STATUS_FILTER_OPTIONS} onChange={setStatusFilter} ariaLabel="Lọc theo trạng thái" />
            </div>
          </aside>
        </div>
      )}

      {activeTab === "sessions" && (
        <section className={tStyles.formCard}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12, flexWrap: "wrap" }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
              Các phiên đang hoạt động ({sessions.length})
            </h2>
            <span style={{ fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Mỗi tài khoản chỉ giữ 1 phiên duy nhất (BR-12)
            </span>
          </div>

          {sessions.length === 0 ? (
            <div className={cardStyles.emptyState}>Không còn phiên đăng nhập nào đang hoạt động.</div>
          ) : (
            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th>Vai trò</th>
                    <th>Địa chỉ IP</th>
                    <th>Bắt đầu</th>
                    <th>Hoạt động cuối</th>
                    <th style={{ textAlign: "right" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((ses) => (
                    <tr key={ses.id}>
                      <td>
                        <div style={{ fontWeight: 800 }}>{ses.fullName}</div>
                        <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                          @{ses.username}
                          {ses.roomName ? ` · ${ses.roomName}` : ""}
                        </div>
                      </td>
                      <td>{ROLE_LABEL[ses.role]}</td>
                      <td style={{ fontWeight: 700 }}>{ses.ip}</td>
                      <td>{ses.createdAt}</td>
                      <td>{ses.lastSeen}</td>
                      <td style={{ textAlign: "right" }}>
                        <button
                          type="button"
                          className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                          onClick={() => handleRevokeSession(ses)}
                        >
                          Thu hồi phiên
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
    </div>
  );
}

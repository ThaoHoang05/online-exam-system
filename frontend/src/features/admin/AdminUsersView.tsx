"use client";

import { ChangeEvent, FormEvent, useCallback, useEffect, useRef, useState } from "react";
import { ChiiBear } from "@/components/mascot/Mascots";
import { Dropdown, type DropdownOption } from "@/features/student/Dropdown";
import cardStyles from "@/features/student/cards.module.css";
import tStyles from "@/features/teacher/teacher.module.css";
import { formatExamError, MSG, sendExamRequest, type UserRole } from "@/lib/examClient";

type AccountStatus = "ACTIVE" | "PENDING" | "LOCKED" | "DISABLED";

type AccountItem = {
  id: string;
  loginName: string;
  displayName: string;
  studentNo: string | null;
  email: string | null;
  role: UserRole;
  status: AccountStatus;
  lockedUntil: string | null;
  mustChangePassword: boolean;
  createdAt: string;
};

const PAGE_SIZE = 20;

const ROLE_FILTER_OPTIONS: DropdownOption<"ALL" | UserRole>[] = [
  { value: "ALL", label: "Tất cả vai trò", dotColor: "#c9b5ae" },
  { value: "STUDENT", label: "Sinh viên", dotColor: "#ff8fae" },
  { value: "TEACHER", label: "Giảng viên", dotColor: "#2f96cc" },
  { value: "ADMIN", label: "Admin", dotColor: "#8663cc" },
];

const STATUS_FILTER_OPTIONS: DropdownOption<"ALL" | AccountStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "ACTIVE", label: "Hoạt động", dotColor: "#6fd3a6" },
  { value: "PENDING", label: "Chờ duyệt", dotColor: "#ffd966" },
  { value: "LOCKED", label: "Bị khóa", dotColor: "#f06e7d" },
  { value: "DISABLED", label: "Ngừng dùng", dotColor: "#a3938d" },
];

const ROLE_LABEL: Record<UserRole, string> = {
  STUDENT: "Sinh viên",
  TEACHER: "Giảng viên",
  ADMIN: "Admin",
};

const STATUS_LABEL: Record<AccountStatus, string> = {
  ACTIVE: "Hoạt động",
  PENDING: "Chờ duyệt",
  LOCKED: "Bị khóa",
  DISABLED: "Ngừng dùng",
};

export function AdminUsersView() {
  const [items, setItems] = useState<AccountItem[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [errMsg, setErrMsg] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [roleFilter, setRoleFilter] = useState<"ALL" | UserRole>("ALL");
  const [statusFilter, setStatusFilter] = useState<"ALL" | AccountStatus>("ALL");

  // Tạo tài khoản giảng viên
  const [showCreateTeacher, setShowCreateTeacher] = useState(false);
  const [tLogin, setTLogin] = useState("");
  const [tName, setTName] = useState("");
  const [tEmail, setTEmail] = useState("");
  const [creating, setCreating] = useState(false);

  // Nhập CSV sinh viên (H9)
  const csvFileInputRef = useRef<HTMLInputElement>(null);
  const [showImport, setShowImport] = useState(false);
  const [csvText, setCsvText] = useState("login_name,display_name,student_no,email\n");
  const [csvFileName, setCsvFileName] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    dryRun: boolean;
    created: Array<{ loginName: string; displayName: string; studentNo: string; tempPassword?: string }>;
    skippedCount: number;
    errorCount: number;
  } | null>(null);

  // Pop-up xác nhận Khóa / Mở khóa / Duyệt / Đặt lại MK
  const [confirmUserAction, setConfirmUserAction] = useState<{
    type: "lock" | "unlock" | "approve" | "resetPw";
    user: AccountItem;
  } | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [resetResult, setResetResult] = useState<{ loginName: string; displayName: string; tempPassword: string } | null>(null);

  function csvEscape(v: string | null | undefined): string {
    return `"${String(v ?? "").replaceAll('"', '""')}"`;
  }

  function handlePickCsvFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? "").replace(/^\uFEFF/, "");
      setCsvText(content);
      setCsvFileName(file.name);
      setImportResult(null);
    };
    reader.readAsText(file, "utf-8");
  }

  function handleDownloadSampleCsv() {
    const sample =
      "login_name,display_name,student_no,email\n" +
      "sv201,Nguyễn Văn An,20225201,an.nv225201@sis.hust.edu.vn\n" +
      "sv202,Trần Thị Bình,20225202,binh.tt225202@sis.hust.edu.vn\n";
    const blob = new Blob(["\uFEFF" + sample], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "mau_nhap_tai_khoan_sv.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleExportPasswordsCsv() {
    if (!importResult || importResult.dryRun || importResult.created.length === 0) return;
    const header = "STT,Tên đăng nhập,Họ và tên,MSSV,Mật khẩu tạm\n";
    const lines = importResult.created
      .map((c, idx) =>
        [idx + 1, c.loginName, c.displayName, c.studentNo, c.tempPassword ?? ""]
          .map((v) => csvEscape(String(v)))
          .join(",")
      )
      .join("\n");
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, "0");
    const stamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(now.getHours())}${pad(now.getMinutes())}`;
    const blob = new Blob(["\uFEFF" + header + lines], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `mat_khau_sinh_vien_${stamp}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    notify(`Đã xuất file mật khẩu tạm cho ${importResult.created.length} sinh viên.`);
  }

  function notify(msg: string) {
    setErrMsg(null);
    setToast(msg);
  }

  const loadAccounts = useCallback(async () => {
    setLoading(true);
    setErrMsg(null);
    try {
      const res = await sendExamRequest<{ items: AccountItem[]; total: number }>(MSG.ACCOUNT_LIST, {
        q: query.trim(),
        role: roleFilter === "ALL" ? null : roleFilter,
        status: statusFilter === "ALL" ? null : statusFilter,
        page,
      });
      if (!res.ok || !res.data) {
        setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      setItems(res.data.items);
      setTotal(res.data.total);
    } finally {
      setLoading(false);
    }
  }, [query, roleFilter, statusFilter, page]);

  useEffect(() => {
    void loadAccounts();
  }, [loadAccounts]);

  useEffect(() => {
    setPage(1);
  }, [query, roleFilter, statusFilter]);

  async function handleCreateTeacher(e: FormEvent) {
    e.preventDefault();
    if (creating) return;
    setErrMsg(null);
    setCreating(true);
    try {
      const res = await sendExamRequest<{ user: AccountItem; tempPassword: string }>(
        MSG.ACCOUNT_CREATE_TEACHER,
        { loginName: tLogin.trim(), displayName: tName.trim(), email: tEmail.trim() || undefined }
      );
      if (!res.ok || !res.data) {
        setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      notify(
        `Đã tạo giảng viên "${res.data.user.loginName}". Mật khẩu tạm (chỉ hiện 1 lần): ${res.data.tempPassword}`
      );
      setTLogin("");
      setTName("");
      setTEmail("");
      setShowCreateTeacher(false);
      await loadAccounts();
    } finally {
      setCreating(false);
    }
  }

  async function handleAccountOp(user: AccountItem, op: "lock" | "unlock" | "setRole", role?: UserRole) {
    setErrMsg(null);
    const res = await sendExamRequest<{ user: AccountItem }>(MSG.ACCOUNT_UPDATE, {
      userId: user.id,
      op,
      role,
    });
    if (!res.ok) {
      setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
      return;
    }
    if (op === "lock") notify(`Đã khóa tài khoản "${user.loginName}" và thu hồi phiên.`);
    else if (op === "unlock") notify(`Đã mở khóa / kích hoạt tài khoản "${user.loginName}".`);
    else if (op === "setRole" && role) notify(`Đã đổi vai trò "${user.loginName}" sang ${ROLE_LABEL[role]}.`);
    await loadAccounts();
  }

  async function executeUserConfirm() {
    if (!confirmUserAction || confirmBusy) return;
    const { type, user } = confirmUserAction;
    setConfirmBusy(true);
    setErrMsg(null);
    try {
      if (type === "resetPw") {
        const res = await sendExamRequest<{ tempPassword: string }>(MSG.ACCOUNT_RESET_PW, { userId: user.id });
        if (!res.ok || !res.data) {
          setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
          return;
        }
        setConfirmUserAction(null);
        setResetResult({ loginName: user.loginName, displayName: user.displayName, tempPassword: res.data.tempPassword });
      } else {
        const op = type === "lock" ? "lock" : "unlock";
        await handleAccountOp(user, op);
        setConfirmUserAction(null);
      }
    } finally {
      setConfirmBusy(false);
    }
  }

  async function handleImportCsv(dryRun: boolean) {
    if (importing) return;
    setErrMsg(null);
    setImporting(true);
    try {
      const res = await sendExamRequest<{
        created: Array<{ loginName: string; displayName: string; studentNo: string; tempPassword?: string }>;
        skipped: unknown[];
        errors: unknown[];
      }>(MSG.ACCOUNT_IMPORT_STUDENTS, { csv: csvText, dryRun });
      if (!res.ok || !res.data) {
        setErrMsg(formatExamError(res.error, res.data as Record<string, unknown> | undefined));
        return;
      }
      setImportResult({
        dryRun,
        created: res.data.created,
        skippedCount: res.data.skipped.length,
        errorCount: res.data.errors.length,
      });
      if (!dryRun) {
        notify(`Đã nhập ${res.data.created.length} thí sinh mới (bỏ qua ${res.data.skipped.length}, lỗi ${res.data.errors.length}).`);
        await loadAccounts();
      }
    } finally {
      setImporting(false);
    }
  }

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div className={cardStyles.detailWrap}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>Quản lý tài khoản</h1>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <button type="button" className="cute-btn cute-btn-soft" onClick={() => setShowImport((v) => !v)}>
            {showImport ? "Đóng nhập CSV" : "Nhập SV từ CSV"}
          </button>
          <button type="button" className="cute-btn cute-btn-primary" onClick={() => setShowCreateTeacher((v) => !v)}>
            + Tạo tài khoản giảng viên
          </button>
        </div>
      </div>

      {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
      {errMsg && (
        <div className={tStyles.alertWarn} role="alert">
          <span>{errMsg}</span>
        </div>
      )}

      {showCreateTeacher && (
        <form onSubmit={handleCreateTeacher} className={`${tStyles.formCard} animate-pop`}>
          <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 900 }}>Tạo tài khoản Giảng viên</h2>
          <div className={tStyles.formGrid3}>
            <label className={tStyles.field}>
              <span className={tStyles.label}>Tên đăng nhập</span>
              <input className={tStyles.input} value={tLogin} onChange={(e) => setTLogin(e.target.value)} placeholder="gv11" required />
            </label>
            <label className={tStyles.field}>
              <span className={tStyles.label}>Họ và tên</span>
              <input className={tStyles.input} value={tName} onChange={(e) => setTName(e.target.value)} placeholder="TS. Nguyễn Văn A" required />
            </label>
            <label className={tStyles.field}>
              <span className={tStyles.label}>Email (tùy chọn)</span>
              <input className={tStyles.input} type="email" value={tEmail} onChange={(e) => setTEmail(e.target.value)} placeholder="gv@hust.edu.vn" />
            </label>
          </div>
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end" }}>
            <button type="button" className="cute-btn cute-btn-soft" onClick={() => setShowCreateTeacher(false)}>Hủy</button>
            <button type="submit" className="cute-btn cute-btn-primary" disabled={creating}>
              {creating ? "Đang tạo..." : "Tạo & sinh mật khẩu tạm"}
            </button>
          </div>
        </form>
      )}

      {showImport && (
        <div className={`${tStyles.formCard} animate-pop`}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 10 }}>
            <h2 style={{ margin: 0, fontSize: "1.12rem", fontWeight: 900 }}>Nhập danh sách sinh viên (CSV)</h2>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
              <input
                ref={csvFileInputRef}
                type="file"
                accept=".csv,.txt"
                onChange={handlePickCsvFile}
                style={{ display: "none" }}
              />
              <button
                type="button"
                className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                onClick={() => csvFileInputRef.current?.click()}
              >
                Chọn file .csv
              </button>
              <button type="button" className={tStyles.smallBtn} onClick={handleDownloadSampleCsv}>
                Tải file mẫu
              </button>
            </div>
          </div>
          {csvFileName && (
            <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "#1d7a52" }}>
              Đã nạp file: {csvFileName}
            </div>
          )}
          <textarea
            className={tStyles.textarea}
            style={{ fontFamily: "ui-monospace, Consolas, monospace", minHeight: 110 }}
            value={csvText}
            onChange={(e) => setCsvText(e.target.value)}
          />
          <div style={{ display: "flex", gap: 10, justifyContent: "flex-end", flexWrap: "wrap" }}>
            <button type="button" className="cute-btn cute-btn-soft" disabled={importing} onClick={() => void handleImportCsv(true)}>
              Kiểm tra trước (Dry run)
            </button>
            <button type="button" className="cute-btn cute-btn-primary" disabled={importing} onClick={() => void handleImportCsv(false)}>
              {importing ? "Đang nhập..." : "Nhập chính thức"}
            </button>
          </div>
          {importResult && (
            <div style={{ fontSize: "0.9rem", fontWeight: 700, display: "flex", flexDirection: "column", gap: 10 }}>
              <p style={{ margin: "4px 0" }}>
                {importResult.dryRun ? "[Kiểm tra thử] " : ""}
                Sẽ tạo / Đã tạo: <strong>{importResult.created.length}</strong> · Bỏ qua (đã có): <strong>{importResult.skippedCount}</strong> · Lỗi: <strong>{importResult.errorCount}</strong>
              </p>
              {!importResult.dryRun && importResult.created.length > 0 && (
                <>
                  <div
                    className={tStyles.alertWarn}
                    style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 10 }}
                  >
                    <span>
                      ⚠ Mật khẩu tạm chỉ hiển thị <strong>duy nhất 1 lần</strong>. Hãy lưu file CSV ngay trước khi đóng!
                    </span>
                    <button
                      type="button"
                      className="cute-btn cute-btn-primary"
                      onClick={handleExportPasswordsCsv}
                    >
                      ⬇ Lưu danh sách mật khẩu ra CSV
                    </button>
                  </div>
                  <div style={{ maxHeight: 160, overflowY: "auto", background: "var(--bg-cream)", padding: 10, borderRadius: 10 }}>
                    {importResult.created.map((c) => (
                      <div key={c.loginName}>
                        {c.loginName} ({c.studentNo}) — Mật khẩu tạm: <code>{c.tempPassword}</code>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      )}

      <div className={cardStyles.contentLayout}>
        <div className={tStyles.formCard} style={{ gap: 14 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
            <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
              Danh sách tài khoản ({total})
            </h2>
            {totalPages > 1 && (
              <span style={{ fontSize: "0.88rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                Trang {page} / {totalPages}
              </span>
            )}
          </div>

          {loading ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={58} mood="study" />
              <p style={{ margin: 0 }}>Đang tải danh sách tài khoản...</p>
            </div>
          ) : (
            <div className={tStyles.tableWrap}>
              <table className={tStyles.table}>
                <thead>
                  <tr>
                    <th>Tài khoản</th>
                    <th style={{ whiteSpace: "nowrap" }}>Vai trò</th>
                    <th style={{ whiteSpace: "nowrap" }}>Trạng thái</th>
                    <th style={{ textAlign: "right", whiteSpace: "nowrap" }}>Thao tác</th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((u) => (
                    <tr key={u.id}>
                      <td style={{ minWidth: 220, overflowWrap: "anywhere" }}>
                        <div style={{ fontWeight: 800 }}>{u.displayName}</div>
                        <div style={{ fontSize: "0.84rem", color: "var(--ink-muted)" }}>
                          {u.loginName}
                          {u.studentNo ? ` · MSSV ${u.studentNo}` : ""}
                          {u.email ? ` · ${u.email}` : ""}
                        </div>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <select
                          className={tStyles.select}
                          style={{ padding: "5px 10px", fontSize: "0.86rem", minWidth: 116 }}
                          value={u.role}
                          onChange={(e) => void handleAccountOp(u, "setRole", e.target.value as UserRole)}
                          aria-label={`Vai trò của ${u.loginName}`}
                        >
                          <option value="STUDENT">Sinh viên</option>
                          <option value="TEACHER">Giảng viên</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                      </td>
                      <td style={{ whiteSpace: "nowrap" }}>
                        <span
                          className="cute-badge"
                          style={
                            u.status === "ACTIVE"
                              ? { background: "var(--mint-soft)", color: "#1d7a52", borderColor: "#9ee2c2", whiteSpace: "nowrap" }
                              : u.status === "PENDING"
                                ? { background: "#fff8de", color: "#8f6706", borderColor: "#f3d473", whiteSpace: "nowrap" }
                                : { background: "var(--danger-soft)", color: "#b93b4b", borderColor: "#f4b6be", whiteSpace: "nowrap" }
                          }
                        >
                          {STATUS_LABEL[u.status]}
                        </span>
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <div style={{ display: "inline-flex", gap: 6, flexWrap: "nowrap", alignItems: "center", justifyContent: "flex-end" }}>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                            style={{ whiteSpace: "nowrap" }}
                            onClick={() => setConfirmUserAction({ type: "resetPw", user: u })}
                          >
                            Đặt lại MK
                          </button>
                          <button
                            type="button"
                            className={`${tStyles.smallBtn} ${u.status === "LOCKED" ? tStyles.smallBtnBlue : tStyles.smallBtnDanger}`}
                            style={{ whiteSpace: "nowrap" }}
                            onClick={() =>
                              setConfirmUserAction({
                                type: u.status === "LOCKED" ? "unlock" : u.status === "PENDING" ? "approve" : "lock",
                                user: u,
                              })
                            }
                          >
                            {u.status === "LOCKED" ? "Mở khóa" : u.status === "PENDING" ? "Duyệt" : "Khóa"}
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {totalPages > 1 && (
            <div style={{ display: "flex", justifyContent: "center", gap: 10 }}>
              <button type="button" className="cute-btn cute-btn-soft" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                ← Trước
              </button>
              <button type="button" className="cute-btn cute-btn-soft" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                Sau →
              </button>
            </div>
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Bộ lọc tài khoản">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="admin-user-q" className={cardStyles.sidebarLabel}>Tìm kiếm</label>
            <input
              id="admin-user-q"
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tên, username, MSSV..."
              className={cardStyles.searchInput}
            />
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Vai trò</span>
            <Dropdown value={roleFilter} options={ROLE_FILTER_OPTIONS} onChange={setRoleFilter} ariaLabel="Lọc theo vai trò" />
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Trạng thái</span>
            <Dropdown value={statusFilter} options={STATUS_FILTER_OPTIONS} onChange={setStatusFilter} ariaLabel="Lọc theo trạng thái" />
          </div>
        </aside>
      </div>

      {/* Pop-up xác nhận Khóa / Mở khóa / Duyệt / Đặt lại MK */}
      {confirmUserAction && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.5)",
            display: "grid",
            placeItems: "center",
            zIndex: 95,
            padding: 16,
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !confirmBusy) setConfirmUserAction(null);
          }}
        >
          <div className={`${tStyles.formCard} animate-pop`} style={{ maxWidth: 440, width: "100%", textAlign: "center", gap: 14 }}>
            <div style={{ display: "flex", justifyContent: "center" }}>
              <ChiiBear size={64} mood={confirmUserAction.type === "lock" || confirmUserAction.type === "resetPw" ? "worried" : "cheer"} />
            </div>
            <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900, color: confirmUserAction.type === "lock" ? "#9b3342" : "var(--ink)" }}>
              {confirmUserAction.type === "lock"
                ? `Bạn có chắc muốn khóa "${confirmUserAction.user.loginName}"?`
                : confirmUserAction.type === "unlock"
                  ? `Bạn có chắc muốn mở khóa "${confirmUserAction.user.loginName}"?`
                  : confirmUserAction.type === "approve"
                    ? `Duyệt tài khoản "${confirmUserAction.user.loginName}"?`
                    : `Đặt lại mật khẩu cho "${confirmUserAction.user.loginName}"?`}
            </h2>
            <p style={{ margin: 0, fontSize: "0.94rem", fontWeight: 600, color: "var(--ink-muted)", lineHeight: 1.5 }}>
              {confirmUserAction.type === "lock"
                ? `Tài khoản ${confirmUserAction.user.displayName} sẽ bị đăng xuất ngay và không thể đăng nhập lại cho tới khi được mở khóa.`
                : confirmUserAction.type === "unlock"
                  ? `Tài khoản ${confirmUserAction.user.displayName} sẽ được phép đăng nhập trở lại.`
                  : confirmUserAction.type === "approve"
                    ? `Tài khoản ${confirmUserAction.user.displayName} sẽ được kích hoạt hoạt động.`
                    : `Backend sẽ sinh mật khẩu tạm ngẫu nhiên (chỉ hiện 1 lần), đăng xuất phiên hiện tại và bắt buộc đổi mật khẩu ở lần đăng nhập kế tiếp.`}
            </p>
            <div style={{ display: "flex", gap: 10, justifyContent: "center", marginTop: 4 }}>
              <button
                type="button"
                className="cute-btn cute-btn-soft"
                disabled={confirmBusy}
                onClick={() => setConfirmUserAction(null)}
              >
                Hủy
              </button>
              <button
                type="button"
                className={confirmUserAction.type === "lock" ? "cute-btn cute-btn-danger" : "cute-btn cute-btn-primary"}
                disabled={confirmBusy}
                onClick={() => void executeUserConfirm()}
              >
                {confirmBusy
                  ? "Đang xử lý..."
                  : confirmUserAction.type === "lock"
                    ? "Xác nhận khóa"
                    : confirmUserAction.type === "unlock"
                      ? "Mở khóa"
                      : confirmUserAction.type === "approve"
                        ? "Xác nhận duyệt"
                        : "Đặt lại mật khẩu"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Pop-up hiển thị mật khẩu tạm mới (1 lần duy nhất) */}
      {resetResult && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: "fixed",
            inset: 0,
            background: "rgba(38, 25, 22, 0.5)",
            display: "grid",
            placeItems: "center",
            zIndex: 96,
            padding: 16,
          }}
        >
          <div className={`${tStyles.formCard} animate-pop`} style={{ maxWidth: 440, width: "100%", textAlign: "center", gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: "1.2rem", fontWeight: 900 }}>
              Mật khẩu tạm mới
            </h2>
            <p style={{ margin: 0, fontSize: "0.92rem", fontWeight: 600, color: "var(--ink-muted)" }}>
              Tài khoản: <strong>{resetResult.displayName}</strong> ({resetResult.loginName}). Chỉ hiển thị <strong>duy nhất 1 lần</strong>!
            </p>
            <div
              style={{
                padding: "12px 16px",
                borderRadius: 12,
                background: "var(--bg-cream)",
                border: "2px dashed var(--border-strong)",
                fontFamily: "ui-monospace, Consolas, monospace",
                fontSize: "1.25rem",
                fontWeight: 900,
                letterSpacing: "0.06em",
              }}
            >
              {resetResult.tempPassword}
            </div>
            <div style={{ display: "flex", gap: 10, justifyContent: "center" }}>
              <button
                type="button"
                className="cute-btn cute-btn-blue"
                onClick={() => {
                  void navigator.clipboard?.writeText(resetResult.tempPassword);
                  notify(`Đã sao chép mật khẩu tạm của "${resetResult.loginName}".`);
                }}
              >
                Sao chép
              </button>
              <button
                type="button"
                className="cute-btn cute-btn-primary"
                onClick={() => setResetResult(null)}
              >
                Đã lưu, đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

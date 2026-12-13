export type AdminUserRole = "STUDENT" | "TEACHER" | "ADMIN";
export type AdminUserStatus = "ACTIVE" | "PENDING" | "LOCKED";

export type AdminUser = {
  id: string;
  fullName: string;
  username: string;
  email: string;
  studentCode?: string;
  role: AdminUserRole;
  status: AdminUserStatus;
  createdAt: string;
  failedLogins: number;
};

export type ActiveSession = {
  id: string;
  userId: string;
  fullName: string;
  username: string;
  role: AdminUserRole;
  ip: string;
  createdAt: string;
  lastSeen: string;
  roomName?: string;
};

export type GatewayIpStat = {
  ip: string;
  connections: number;
  bytesInKb: number;
  bytesOutKb: number;
  blockedRequests: number;
  lastAction: string;
  disconnected?: boolean;
};

export type AdminRoomSummary = {
  id: string;
  code: string;
  name: string;
  teacher: string;
  status: "RUNNING" | "WAITING" | "CLOSED";
  participants: number;
  maxParticipants: number;
  openAt: string;
};

export type AuditLogEntry = {
  id: string;
  ts: string;
  user: string;
  ip: string;
  action: string;
  target: string;
  result: "OK" | "DENIED" | "ERROR";
  level: "INFO" | "WARN";
  hmacShort: string;
  tampered?: boolean;
};

export type AdminSubjectItem = {
  id: string;
  name: string;
  questionCount: number;
  roomCount: number;
};

export type CryptoKeyInfo = {
  version: number;
  createdAt: string;
  fingerprint: string;
  sealedRecords: number;
  lastCheckAt: string;
  integrityStatus: "OK" | "TAMPERED";
};

export const CURRENT_ADMIN = {
  id: "admin-01",
  fullName: "Hoàng Thị Phương Thảo",
  shortName: "Admin Thảo",
  username: "admin",
  email: "admin@chiiexam.local",
  role: "Quản trị viên",
};

export const INITIAL_ADMIN_USERS: AdminUser[] = [
  {
    id: "u-gv-pending-1",
    fullName: "ThS. Đặng Minh Châu",
    username: "gv_minhchau",
    email: "chau.dm@hust.edu.vn",
    role: "TEACHER",
    status: "PENDING",
    createdAt: "28/12/2026 · 17:45",
    failedLogins: 0,
  },
  {
    id: "u-gv-pending-2",
    fullName: "TS. Bùi Quang Hải",
    username: "gv_quanghai",
    email: "hai.bq@hust.edu.vn",
    role: "TEACHER",
    status: "PENDING",
    createdAt: "28/12/2026 · 18:10",
    failedLogins: 0,
  },
  {
    id: "u-gv-1",
    fullName: "TS. Nguyễn Minh Tuấn",
    username: "gv_minhtuan",
    email: "tuan.nm@hust.edu.vn",
    role: "TEACHER",
    status: "ACTIVE",
    createdAt: "10/09/2026 · 08:20",
    failedLogins: 0,
  },
  {
    id: "u-gv-2",
    fullName: "ThS. Trần Lan Anh",
    username: "gv_lananh",
    email: "anh.tl@hust.edu.vn",
    role: "TEACHER",
    status: "ACTIVE",
    createdAt: "12/09/2026 · 09:15",
    failedLogins: 0,
  },
  {
    id: "u-sv-1",
    fullName: "Dương Hạnh Nhi",
    username: "hanhnhi2023",
    email: "nhi.dh235802@sis.hust.edu.vn",
    studentCode: "20235802",
    role: "STUDENT",
    status: "ACTIVE",
    createdAt: "15/09/2026 · 10:00",
    failedLogins: 0,
  },
  {
    id: "u-sv-2",
    fullName: "Ngô Thanh Ngân",
    username: "thanhngan2023",
    email: "ngan.nt235794@sis.hust.edu.vn",
    studentCode: "20235794",
    role: "STUDENT",
    status: "ACTIVE",
    createdAt: "15/09/2026 · 10:05",
    failedLogins: 0,
  },
  {
    id: "u-sv-3",
    fullName: "Trần Minh Quân",
    username: "quan_tm2023",
    email: "quan.tm235711@sis.hust.edu.vn",
    studentCode: "20235711",
    role: "STUDENT",
    status: "LOCKED",
    createdAt: "16/09/2026 · 14:22",
    failedLogins: 5,
  },
  {
    id: "u-ad-1",
    fullName: "Hoàng Thị Phương Thảo",
    username: "admin",
    email: "admin@chiiexam.local",
    role: "ADMIN",
    status: "ACTIVE",
    createdAt: "01/09/2026 · 08:00",
    failedLogins: 0,
  },
];

export const INITIAL_SESSIONS: ActiveSession[] = [
  {
    id: "ses-1",
    userId: "u-sv-1",
    fullName: "Dương Hạnh Nhi",
    username: "hanhnhi2023",
    role: "STUDENT",
    ip: "192.168.10.24",
    createdAt: "28/12/2026 · 18:02",
    lastSeen: "Vừa xong",
    roomName: "Giữa kỳ Lập trình mạng",
  },
  {
    id: "ses-2",
    userId: "u-sv-2",
    fullName: "Ngô Thanh Ngân",
    username: "thanhngan2023",
    role: "STUDENT",
    ip: "192.168.10.31",
    createdAt: "28/12/2026 · 18:05",
    lastSeen: "12 giây trước",
    roomName: "Giữa kỳ Lập trình mạng",
  },
  {
    id: "ses-3",
    userId: "u-gv-1",
    fullName: "TS. Nguyễn Minh Tuấn",
    username: "gv_minhtuan",
    role: "TEACHER",
    ip: "192.168.10.5",
    createdAt: "28/12/2026 · 17:55",
    lastSeen: "4 giây trước",
    roomName: "Giám sát LPM-GK01",
  },
  {
    id: "ses-4",
    userId: "u-gv-2",
    fullName: "ThS. Trần Lan Anh",
    username: "gv_lananh",
    role: "TEACHER",
    ip: "192.168.10.8",
    createdAt: "28/12/2026 · 18:11",
    lastSeen: "35 giây trước",
  },
];

export const INITIAL_IP_STATS: GatewayIpStat[] = [
  { ip: "192.168.10.24", connections: 2, bytesInKb: 142, bytesOutKb: 684, blockedRequests: 0, lastAction: "ANSWER seq #12" },
  { ip: "192.168.10.31", connections: 2, bytesInKb: 138, bytesOutKb: 650, blockedRequests: 0, lastAction: "SSE heartbeat" },
  { ip: "192.168.10.5", connections: 3, bytesInKb: 420, bytesOutKb: 1210, blockedRequests: 0, lastAction: "MONITOR stream" },
  { ip: "192.168.10.99", connections: 10, bytesInKb: 980, bytesOutKb: 44, blockedRequests: 17, lastAction: "429 RATE_LIMITED" },
];

export const INITIAL_ADMIN_ROOMS: AdminRoomSummary[] = [
  { id: "ar-1", code: "LPM-GK01", name: "Giữa kỳ Lập trình mạng", teacher: "TS. Nguyễn Minh Tuấn", status: "RUNNING", participants: 38, maxParticipants: 50, openAt: "27/12/2026 · 22:30" },
  { id: "ar-2", code: "MMT-LAB3", name: "Kiểm tra thực hành Socket & TCP", teacher: "ThS. Trần Lan Anh", status: "RUNNING", participants: 47, maxParticipants: 50, openAt: "27/12/2026 · 20:00" },
  { id: "ar-3", code: "HDH-Q03", name: "Ôn tập File Descriptor & epoll", teacher: "ThS. Lê Hoàng Nam", status: "WAITING", participants: 29, maxParticipants: 50, openAt: "29/12/2026 · 09:00" },
  { id: "ar-4", code: "DB-KT02", name: "Kiểm tra SQL & Transaction ACID", teacher: "TS. Phạm Đức Hùng", status: "CLOSED", participants: 45, maxParticipants: 50, openAt: "20/12/2026 · 14:00" },
];

export const INITIAL_AUDIT_LOGS: AuditLogEntry[] = [
  { id: "log-1", ts: "28/12/2026 · 18:36:12", user: "admin", ip: "192.168.10.1", action: "INTEGRITY_CHECK", target: "attempts.result_enc", result: "OK", level: "INFO", hmacShort: "9f4a...c12e" },
  { id: "log-2", ts: "28/12/2026 · 18:34:05", user: "unknown", ip: "192.168.10.99", action: "POST /api/answer", target: "room:LPM-GK01", result: "DENIED", level: "WARN", hmacShort: "3b1c...7d04" },
  { id: "log-3", ts: "28/12/2026 · 18:31:48", user: "gv_minhtuan", ip: "192.168.10.5", action: "ROOM_EXTEND (+5m)", target: "room:LPM-GK01", result: "OK", level: "INFO", hmacShort: "a8e2...55f1" },
  { id: "log-4", ts: "28/12/2026 · 18:28:19", user: "quan_tm2023", ip: "192.168.10.42", action: "LOGIN_FAILED (5/5)", target: "account:quan_tm2023", result: "DENIED", level: "WARN", hmacShort: "6d7f...e08a" },
  { id: "log-5", ts: "28/12/2026 · 18:22:03", user: "hanhnhi2023", ip: "192.168.10.24", action: "UNSEAL_RESULT", target: "attempt:att-csdl-03", result: "OK", level: "INFO", hmacShort: "1c9b...4a32" },
  { id: "log-6", ts: "28/12/2026 · 18:10:15", user: "gv_quanghai", ip: "192.168.10.67", action: "REGISTER_TEACHER", target: "status:PENDING", result: "OK", level: "INFO", hmacShort: "e4f0...91bc" },
];

export const INITIAL_ADMIN_SUBJECTS: AdminSubjectItem[] = [
  { id: "subj-lpm", name: "Lập trình mạng", questionCount: 120, roomCount: 5 },
  { id: "subj-mmt", name: "Mạng máy tính", questionCount: 95, roomCount: 4 },
  { id: "subj-hdh", name: "Hệ điều hành", questionCount: 88, roomCount: 2 },
  { id: "subj-csdl", name: "Cơ sở dữ liệu", questionCount: 110, roomCount: 3 },
  { id: "subj-attt", name: "An toàn thông tin", questionCount: 76, roomCount: 2 },
];

export const INITIAL_CRYPTO_KEY: CryptoKeyInfo = {
  version: 3,
  createdAt: "15/12/2026 · 08:00",
  fingerprint: "SHA256:8f9c2a...4b10d7",
  sealedRecords: 248,
  lastCheckAt: "28/12/2026 · 18:36",
  integrityStatus: "OK",
};

export const TRAFFIC_SERIES = [
  { label: "18:26", conns: 84, kbps: 320 },
  { label: "18:28", conns: 142, kbps: 680 },
  { label: "18:30", conns: 215, kbps: 1240 },
  { label: "18:32", conns: 248, kbps: 1490 },
  { label: "18:34", conns: 236, kbps: 980 },
  { label: "18:36", conns: 221, kbps: 740 },
  { label: "18:38", conns: 198, kbps: 610 },
];

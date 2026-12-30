/**
 * Shared transport & session adapter for ALL roles (Student, Teacher, Admin).
 * - Inside Electron: routes requests through `window.examAPI` (Node.js TCP socket -> C Gateway).
 */

export type UserRole = "STUDENT" | "TEACHER" | "ADMIN";

export type AuthUser = {
  id: string;
  loginName: string;
  displayName: string;
  studentNo: string | null;
  email: string | null;
  role: UserRole;
};

export type AuthSession = {
  mustChangePassword: boolean;
  user: AuthUser;
};

export type ExamFrameResponse<T = unknown> = {
  ok: boolean;
  data?: T;
  error?: string;
  /** Phần kèm theo mã lỗi, ví dụ { needed, available } */
  details?: Record<string, unknown>;
};

export type ExamBridgeAPI = {
  runtime: "electron";
  getGatewayConfig: () => Promise<{ host: string; port: number }>;
  getServerTime?: () => Promise<number | null>;
  sendRequest: <T = unknown>(type: number, payload: unknown) => Promise<ExamFrameResponse<T>>;
  onPush: (callback: (message: { type: number; payload: unknown }) => void) => () => void;
  onAuthExpired: (callback: (event: { reason: string }) => void) => () => void;
};

declare global {
  interface Window {
    examAPI?: ExamBridgeAPI;
  }
}

export const MSG = {
  HELLO: 0x01,
  PING: 0x03,
  NOTICE: 0x09,
  AUTH_LOGIN: 0x10,
  AUTH_LOGOUT: 0x12,
  AUTH_CHANGE_PW: 0x14,
  AUTH_RESUME: 0x16,
  ACCOUNT_LIST: 0x20,
  ACCOUNT_CREATE_TEACHER: 0x22,
  ACCOUNT_IMPORT_STUDENTS: 0x24,
  ACCOUNT_UPDATE: 0x26,
  ACCOUNT_RESET_PW: 0x28,
  LOG_QUERY: 0x2a,
  CONFIG_GET: 0x2c,
  CONFIG_SET: 0x2e,
  CATALOG_LIST: 0x30,
  CATALOG_MANAGE: 0x32,
  QUESTION_LIST: 0x34,
  QUESTION_CREATE: 0x36,
  QUESTION_UPDATE: 0x38,
  QUESTION_VISIBILITY: 0x3a,
  QUESTION_DELETE: 0x3c,
  MATRIX_CHECK: 0x3e,
  // ---------------------------------------------------------------------------
  // TEMPORARY placeholders for CV-22 (Rooms & Attempts).
  // Swap these hex codes once Backend finalizes `frame.js` / `frame.h` (0x40..0x4F, 0x60..0x7E).
  // ---------------------------------------------------------------------------
  ROOM_LIST: 0x40,
  ROOM_DETAIL: 0x42,
  ROOM_CREATE: 0x44,
  ROOM_UPDATE: 0x46,
  ROOM_DELETE: 0x48,
  ROOM_ROSTER_ADD: 0x4a,
  ROOM_ROSTER_REMOVE: 0x4c,
  ROOM_STATUS_CHANGE: 0x4e, // start / pause / resume / finish / close
  ATTEMPT_START: 0x60,
  ATTEMPT_STATE: 0x62,
  ATTEMPT_SAVE_ANSWER: 0x64,
  ATTEMPT_SUBMIT: 0x66,
  ATTEMPT_RESULT: 0x68,
  ROOM_ROSTER_CHECK: 0x6a,
  PRACTICE_OVERVIEW: 0x70,
  PRACTICE_START: 0x72,
  PRACTICE_GET: 0x74,
  PRACTICE_SAVE_ANSWER: 0x76,
  PRACTICE_SUBMIT: 0x78,
  STATS_STUDENT: 0x7a,
  STATS_ROOM: 0x7c,
} as const;

export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.examAPI);
}

export const ROLE_HOME: Record<UserRole, string> = {
  STUDENT: "/student/rooms",
  TEACHER: "/teacher/rooms",
  ADMIN: "/admin/dashboard",
};

const SESSION_KEY = "chii-auth-session";

export function getAuthSession(): AuthSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    return JSON.parse(raw) as AuthSession;
  } catch {
    return null;
  }
}

export function setAuthSession(session: AuthSession): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // ignore storage errors
  }
}

export function clearAuthSession(): void {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.removeItem(SESSION_KEY);
  } catch {
    // ignore storage errors
  }
}

const FIELD_LABELS: Record<string, string> = {
  title: "Tên phòng thi",
  subjectId: "Môn thi",
  scheduledStartAt: "Thời gian mở phòng",
  scheduledCloseAt: "Thời gian kết thúc phòng",
  durationSeconds: "Thời lượng làm bài",
  drawLeadMinutes: "Thời điểm sinh đề",
  maxParticipants: "Sức chứa mỗi phòng",
  students: "Danh sách thí sinh",
  matrix: "Ma trận đề",
};

export function formatExamError(code?: string, data?: Record<string, unknown>): string {
  switch (code) {
    case "GATEWAY_NOT_CONNECTED":
    case "GATEWAY_DISCONNECTED":
      return "Mất kết nối tới Gateway C. Vui lòng kiểm tra server đang chạy.";
    case "REQUEST_TIMEOUT":
      return "Máy chủ trả lời quá chậm, vui lòng thử lại.";
    case "UNAUTHENTICATED":
      return "Bạn cần đăng nhập để tiếp tục.";
    case "SESSION_EXPIRED":
      return "Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại.";
    case "SESSION_REVOKED":
      return "Phiên đăng nhập đã bị thu hồi.";
    case "PASSWORD_CHANGE_REQUIRED":
      return "Bạn cần đổi mật khẩu tạm ở lần đăng nhập đầu tiên.";
    case "FORBIDDEN": {
      if (data?.reason === "IN_USE") {
        const qCount = typeof data.questionCount === "number" ? data.questionCount : null;
        return qCount !== null
          ? `Không thể xóa mục đang được sử dụng (${qCount} câu hỏi).`
          : "Không thể xóa đối tượng đang được sử dụng trong bài thi.";
      }
      return "Bạn không có quyền thực hiện thao tác này.";
    }
    case "INVALID_CREDENTIALS":
    case "BAD_CREDENTIALS":
      return "Tên đăng nhập hoặc mật khẩu không đúng.";
    case "SERVICE_UNAVAILABLE":
      return "Dịch vụ tạm thời gián đoạn, vui lòng thử lại sau giây lát.";
    case "SCHEDULE_CONFLICT":
      return "Lịch phòng thi bị xung đột với ca thi khác.";
    case "ROOM_CAPACITY_EXCEEDED":
      return typeof data?.maxConcurrentRooms === "number"
        ? `Quá giới hạn tối đa ${data.maxConcurrentRooms} phòng thi đồng thời (đã tính 30 phút đệm sau mỗi ca).`
        : "Đã vượt giới hạn tối đa 5 phòng thi đồng thời.";
    case "INVALID_STUDENTS":
      return `MSSV không tồn tại hoặc tài khoản chưa hoạt động${Array.isArray(data?.studentCodes) ? `: ${data.studentCodes.join(", ")}` : ""}.`;
    case "STUDENT_SCHEDULE_CONFLICT":
      return `Thí sinh đã có phòng thi khác trùng giờ${Array.isArray(data?.studentCodes) ? `: ${data.studentCodes.join(", ")}` : ""}.`;
    case "STUDENT_REMOVED_AFTER_DRAW":
      return `Không thể thêm lại thí sinh đã xóa sau khi sinh đề${Array.isArray(data?.studentCodes) ? `: ${data.studentCodes.join(", ")}` : ""}.`;
    case "ROOM_NOT_WAITING":
      return "Chỉ thao tác được khi phòng đang ở trạng thái Chờ thi.";
    case "ROOM_NOT_RUNNING":
      return "Phòng thi hiện không ở trạng thái Đang thi.";
    case "ROOM_PAUSED":
      return "Phòng thi đang tạm dừng, chưa thể thao tác lúc này.";
    case "ROOM_CLOSED":
      return "Phòng thi đã đóng.";
    case "ROOM_HAS_DATA":
      return "Phòng đã có dữ liệu thi nên không thể xóa vật lý.";
    case "INVALID_ROOM_STATUS":
      return "Trạng thái phòng thi không phù hợp cho thao tác này.";
    case "INVALID_ATTEMPT_STATE":
      return "Trạng thái bài thi không hợp lệ.";
    case "ATTEMPT_EXPIRED":
    case "ATTEMPT_TIME_EXPIRED":
      return "Đã hết thời gian làm bài.";
    case "ATTEMPT_NOT_IN_PROGRESS":
      return "Bài thi đã kết thúc, không thể thay đổi đáp án.";
    case "RESULT_NOT_AVAILABLE":
      return "Kết quả bài thi chưa sẵn sàng.";
    case "RESULT_UNREADABLE":
      return "Không giải mã được kết quả bài thi. Vui lòng báo quản trị viên.";
    case "DUPLICATE_IN_BATCH":
      return "Danh sách có MSSV bị trùng lặp.";
    case "STUDENT_NOT_FOUND":
      return "Có MSSV không tồn tại trong hệ thống.";
    case "REASON_REQUIRED":
      return "Bắt buộc nhập lý do cho thao tác này.";
    case "ACCOUNT_LOCKED":
      return "Tài khoản đã bị khóa, vui lòng liên hệ quản trị viên.";
    case "ACCOUNT_DISABLED":
      return "Tài khoản đã ngừng hoạt động.";
    case "TEMP_LOCKED":
      return "Bạn nhập sai quá nhiều lần. Tài khoản đang tạm khóa 15 phút.";
    case "DUPLICATE":
      return "Dữ liệu bị trùng (tên đăng nhập, email, MSSV hoặc tên danh mục đã tồn tại).";
    case "NOT_FOUND":
      return "Không tìm thấy dữ liệu yêu cầu.";
    case "OUT_OF_RANGE":
      return typeof data?.min === "number"
        ? `Giá trị phải nằm trong khoảng ${data.min} – ${data.max}.`
        : "Giá trị nằm ngoài giới hạn cho phép.";
    case "LAST_ADMIN":
      return "Không thể khóa hoặc hạ quyền quản trị viên cuối cùng.";
    case "INSUFFICIENT_QUESTIONS":
      return typeof data?.available === "number"
        ? `Không đủ câu hỏi: cần ${data.needed}, hiện có ${data.available}.`
        : "Ngân hàng không đủ câu hỏi cho lựa chọn này.";
    case "PRACTICE_DISABLED":
      return "Chế độ luyện tập đang tạm tắt.";
    case "PRACTICE_IN_PROGRESS":
      return "Bạn còn một lượt luyện tập đang dở, hãy làm tiếp hoặc nộp lượt đó trước.";
    case "PRACTICE_SUBMITTED":
      return "Lượt luyện tập này đã nộp, không thể thay đổi.";
    case "INVALID_PARAM_QUESTION":
      return typeof data?.message === "string"
        ? data.message
        : "Công thức câu hỏi tham số hóa theo MSSV chưa hợp lệ.";
    case "BAD_REQUEST":
      if (data?.reason === "START_IN_PAST") return "Thời gian mở phòng đã qua, hãy chọn giờ sau thời điểm hiện tại.";
      if (typeof data?.field === "string") {
        const row = typeof data.row === "number" ? ` (dòng ${data.row})` : "";
        return `Dữ liệu chưa hợp lệ ở ô "${FIELD_LABELS[data.field.split(".")[0]] ?? data.field}"${row}.`;
      }
      return "Dữ liệu gửi lên chưa hợp lệ.";
    default:
      return code || "Đã xảy ra lỗi không xác định.";
  }
}

export async function sendExamRequest<T = unknown>(
  type: number,
  payload: unknown = {}
): Promise<ExamFrameResponse<T>> {
  if (typeof window !== "undefined" && window.examAPI) {
    return window.examAPI.sendRequest<T>(type, payload);
  }
  return {
    ok: false,
    error: "Cần chạy ứng dụng qua Electron (npm run electron:dev) để kết nối Gateway.",
  };
}

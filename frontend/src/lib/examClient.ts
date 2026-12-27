/**
 * Shared transport adapter for ALL roles (Student, Teacher, Admin).
 * - Inside Electron: routes requests through `window.examAPI` (Node.js TCP socket -> C Gateway).
 * - In regular browser (localhost:3000): falls back to mock/web mode so UI can be designed fast.
 */

export type UserRole = "STUDENT" | "TEACHER" | "ADMIN";

export type ExamFrameResponse<T = unknown> = {
  ok: boolean;
  data?: T;
  error?: string;
};

export type ExamBridgeAPI = {
  runtime: "electron";
  getGatewayConfig: () => Promise<{ host: string; port: number }>;
  sendRequest: <T = unknown>(type: number, payload: unknown) => Promise<ExamFrameResponse<T>>;
  onPush: (callback: (message: { type: number; payload: unknown }) => void) => () => void;
};

declare global {
  interface Window {
    examAPI?: ExamBridgeAPI;
  }
}

export function isElectronRuntime(): boolean {
  return typeof window !== "undefined" && Boolean(window.examAPI);
}

export function getRuntimeLabel(): "electron" | "web" {
  return isElectronRuntime() ? "electron" : "web";
}

export const ROLE_HOME: Record<UserRole, string> = {
  STUDENT: "/student/rooms",
  TEACHER: "/teacher/rooms",
  ADMIN: "/admin/dashboard",
};

/**
 * Send a typed business request to the backend (via Electron TCP bridge when available).
 * Student, Teacher, and Admin features should all call this instead of importing Electron directly.
 */
export async function sendExamRequest<T = unknown>(
  type: number,
  payload: unknown
): Promise<ExamFrameResponse<T>> {
  if (typeof window !== "undefined" && window.examAPI) {
    return window.examAPI.sendRequest<T>(type, payload);
  }
  return {
    ok: false,
    error: "WEB_MOCK_MODE: đang chạy giao diện web localhost chưa nối C gateway.",
  };
}

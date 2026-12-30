"use client";

import { useEffect, useRef } from "react";
import { formatExamError, isElectronRuntime, MSG, sendExamRequest } from "./examClient";

/**
 * CV-22 Exam Room & Attempt API adapter.
 * All room calls go directly to Electron -> Gateway -> Backend.
 * No localStorage/sessionStorage/mock fallbacks are used as primary data sources.
 */

export type RoomStatus = "WAITING" | "RUNNING" | "PAUSED" | "FINISHED" | "CLOSED";

export type RoomStatusMeta = {
  label: string;
  bg: string;
  color: string;
  border: string;
  occupiesSlot: boolean;
};

export const ROOM_STATUS_META: Record<RoomStatus, RoomStatusMeta> = {
  WAITING: { label: "Chờ thi", bg: "#fff8de", color: "#8f6706", border: "#f3d473", occupiesSlot: false },
  RUNNING: { label: "Đang thi", bg: "#e9faf2", color: "#1d7a52", border: "#9ee2c2", occupiesSlot: true },
  PAUSED: { label: "Tạm dừng", bg: "#fff1e0", color: "#a85200", border: "#f2be85", occupiesSlot: true },
  FINISHED: { label: "Đã kết thúc", bg: "#e9f7fd", color: "#1e6f91", border: "#9fd6ee", occupiesSlot: false },
  CLOSED: { label: "Đã đóng", bg: "#f6ecee", color: "#9b3342", border: "#e7b4bc", occupiesSlot: false },
};

export const ROOM_LIMITS = {
  MAX_CONCURRENT_ROOMS: 5,
  MAX_STUDENTS_PER_ROOM: 50,
  MAX_STUDENTS_PER_BATCH: 250,
  MIN_ROOM_GAP_MINUTES: 30,
  REALTIME_POLL_MS: 2000,
} as const;

/** Phòng chờ đã tới giờ sinh đề nhưng ngân hàng thiếu câu; chỉ người quản lý phòng nhận được. */
export type RoomPrepareError = {
  code: string;
  shortages: Array<{ topicName: string; difficulty: "EASY" | "MEDIUM" | "HARD"; needed: number; available: number }>;
};

export type RoomSummary = {
  prepareError?: RoomPrepareError | null;
  id: string;
  roomCode: string;
  title: string;
  ownerId: string;
  ownerName: string;
  subjectId: string | null;
  subjectName: string;
  status: RoomStatus;
  batchId: string | null;
  batchIndex: number | null;
  batchTotal?: number | null;
  scheduledStartAt: string | null;
  scheduledCloseAt: string | null;
  startedAt: string | null;
  endsAt: string | null;
  pausedAt: string | null;
  finishedAt: string | null;
  closedAt: string | null;
  closedByName?: string | null;
  closedReason: string | null;
  durationSeconds: number;
  extraSeconds: number;
  drawLeadMinutes: number;
  shuffleQuestions: boolean;
  allowReview: boolean;
  questionCount: number;
  maxParticipants: number;
  participantCount: number;
  myAttemptStatus?: "READY" | "IN_PROGRESS" | "SUBMITTED" | "AUTO_SUBMITTED" | "CANCELLED" | null;
};

export type RoomPauseRecord = {
  id: string;
  pausedAt: string;
  resumedAt: string | null;
  pausedByName: string;
  resumedByName: string | null;
  reason: string | null;
};

export type RoomParticipantItem = {
  id: string;
  userId: string;
  fullName: string;
  studentCode: string;
  email: string;
  status: "REGISTERED" | "JOINED" | "KICKED";
  addedSource: "MANUAL" | "EXCEL";
  extraSeconds: number;
  online: boolean;
  savedAnswers: number;
  submission?: {
    attemptId: string;
    status: "SUBMITTED" | "AUTO_SUBMITTED";
    startedAt: string;
    submittedAt: string;
    durationSeconds: number;
    answeredCount: number;
    correctCount: number;
    totalCount: number;
    score: number;
    passed: boolean;
  } | null;
};

export type RoomMatrixCell = {
  topicId: string;
  topicTitle?: string;
  easy: number;
  medium: number;
  hard: number;
};

export type RoomDetail = RoomSummary & {
  matrixConfig: RoomMatrixCell[];
  participants: RoomParticipantItem[];
  pauseHistory: RoomPauseRecord[];
};

export type CreateRoomPayload = {
  title: string;
  subjectId: string;
  scheduledStartAt: string; // ISO string
  scheduledCloseAt: string; // ISO string
  durationSeconds: number;
  drawLeadMinutes: number;
  shuffleQuestions: boolean;
  allowReview: boolean;
  maxParticipants: number;
  matrixConfig: RoomMatrixCell[];
  source: "MANUAL" | "EXCEL";
  students: Array<{ studentCode: string; fullName?: string; email?: string }>;
};

export type UpdateRoomPayload = {
  roomId: string;
  title: string;
  scheduledStartAt: string;
  scheduledCloseAt: string;
  durationSeconds: number;
  drawLeadMinutes: number;
  shuffleQuestions: boolean;
  allowReview: boolean;
  maxParticipants: number;
  matrixConfig: RoomMatrixCell[];
};

export type RosterImportError = {
  row?: number;
  studentCode: string;
  reason: string;
};

export type RoomMutationResult = {
  rooms: RoomSummary[];
  createdRooms?: RoomSummary[];
  errors?: RosterImportError[];
};

export type ExamPaperQuestion = {
  id: string;
  difficulty?: "EASY" | "MEDIUM" | "HARD";
  questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  contentBlocks: Array<{ type: string; value?: string; lang?: string; src?: string; alt?: string }>;
  options: Array<{ id: string; label: string; content: Array<{ type: string; value?: string; lang?: string; src?: string; alt?: string }> }>;
};

export type SavedAttemptAnswer = {
  questionId: string;
  answerValue: { optionIds: string[] };
  flagged: boolean;
  seq: number;
};

export type AttemptTimerSnapshot = {
  attemptId: string;
  roomId: string;
  roomStatus: RoomStatus;
  attemptStatus: "READY" | "IN_PROGRESS" | "SUBMITTED" | "AUTO_SUBMITTED" | "CANCELLED";
  serverNow: number;
  startedAt?: number | null;
  endsAt: number | null;
  remainingSeconds: number;
  pausedAt: string | null;
  paperQuestions?: ExamPaperQuestion[];
  savedAnswers?: SavedAttemptAnswer[];
};

export type AttemptSubmitResult = {
  attemptId: string;
  status: "SUBMITTED" | "AUTO_SUBMITTED";
  score: number;
  passed: boolean;
  answeredCount: number;
  correctCount: number;
  totalCount: number;
  submittedAt: number | null;
  alreadySubmitted: boolean;
};

export type AttemptResultPayload = {
  attemptId: string;
  roomId: string;
  status: "SUBMITTED" | "AUTO_SUBMITTED";
  submittedAt: number | null;
  answeredCount: number;
  correctCount: number;
  totalCount: number;
  score: number | null;
  passed: boolean;
  paperQuestions?: ExamPaperQuestion[];
  answerKeys?: Record<string, { optionIds: string[]; explanation: string | null }>;
  savedAnswers?: SavedAttemptAnswer[];
};

function unwrap<T>(res: { ok: boolean; data?: T; error?: string; details?: Record<string, unknown> }, fallback: string): T {
  if (!res.ok || !res.data) {
    throw Object.assign(new Error(res.error ? formatExamError(res.error, res.details) : fallback), { code: res.error });
  }
  return res.data;
}

export function formatViDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const yyyy = d.getFullYear();
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${dd}/${mm}/${yyyy} · ${hh}:${min}`;
}

export function toDateTimeLocalValue(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  const hh = String(d.getHours()).padStart(2, "0");
  const min = String(d.getMinutes()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}T${hh}:${min}`;
}

/** Calculates how N students will be split across rooms of max size `capacity`. */
export function previewBatchSplit(
  totalStudents: number,
  capacity: number = ROOM_LIMITS.MAX_STUDENTS_PER_ROOM
): number[] {
  if (totalStudents <= 0) return [];
  const cap = Math.max(1, Math.min(ROOM_LIMITS.MAX_STUDENTS_PER_ROOM, capacity));
  const out: number[] = [];
  let left = totalStudents;
  while (left > 0) {
    const take = Math.min(cap, left);
    out.push(take);
    left -= take;
  }
  return out;
}

/** Calculates overflow split when adding students to an existing WAITING room. */
export function previewOverflowSplit(
  currentCount: number,
  addingCount: number,
  capacity: number = ROOM_LIMITS.MAX_STUDENTS_PER_ROOM
): { intoCurrentRoom: number; overflowRooms: number[] } {
  const cap = Math.max(1, Math.min(ROOM_LIMITS.MAX_STUDENTS_PER_ROOM, capacity));
  const freeSlots = Math.max(0, cap - currentCount);
  const intoCurrentRoom = Math.min(freeSlots, Math.max(0, addingCount));
  const overflow = Math.max(0, addingCount - intoCurrentRoom);
  return { intoCurrentRoom, overflowRooms: previewBatchSplit(overflow, cap) };
}

export function formatRoomDurationMin(seconds: number): number {
  return Math.max(1, Math.round(seconds / 60));
}

export function countActiveSlots(rooms: RoomSummary[]): number {
  return rooms.filter((r) => r.status === "RUNNING" || r.status === "PAUSED").length;
}

export async function listRooms(params?: { scope?: "MINE" | "ALL" | "STUDENT"; status?: RoomStatus | "ALL"; query?: string }): Promise<{
  rooms: RoomSummary[];
  systemActiveSlots: number;
  maxRunningRooms: number;
}> {
  const res = await sendExamRequest<{
    rooms: RoomSummary[];
    systemActiveSlots: number;
    maxRunningRooms: number;
  }>(MSG.ROOM_LIST, params ?? {});
  return unwrap(res, "Không thể tải danh sách phòng thi từ máy chủ.");
}

export async function getRoomDetail(roomId: string): Promise<RoomDetail> {
  const res = await sendExamRequest<{ room: RoomDetail }>(MSG.ROOM_DETAIL, { roomId });
  return unwrap(res, "Không thể tải chi tiết phòng thi.").room;
}

export async function createRoomBatch(payload: CreateRoomPayload): Promise<RoomMutationResult> {
  const res = await sendExamRequest<RoomMutationResult>(MSG.ROOM_CREATE, payload);
  return unwrap(res, "Không thể tạo phòng thi.");
}

export async function updateRoomConfig(payload: UpdateRoomPayload): Promise<RoomDetail> {
  const res = await sendExamRequest<{ room: RoomDetail }>(MSG.ROOM_UPDATE, payload);
  return unwrap(res, "Không thể cập nhật thông tin phòng thi.").room;
}

export async function deleteWaitingRoom(roomId: string): Promise<void> {
  const res = await sendExamRequest<{ ok: boolean }>(MSG.ROOM_DELETE, { roomId });
  unwrap(res, "Không thể xóa phòng thi.");
}

export async function addRosterToRoom(payload: {
  roomId: string;
  source: "MANUAL" | "EXCEL";
  students: Array<{ studentCode: string; fullName?: string; email?: string }>;
}): Promise<RoomMutationResult> {
  const res = await sendExamRequest<RoomMutationResult>(MSG.ROOM_ROSTER_ADD, payload);
  return unwrap(res, "Không thể thêm danh sách thí sinh.");
}

/** Trả về các MSSV không khớp tài khoản sinh viên đang hoạt động nào. */
export async function checkRosterCodes(studentCodes: string[]): Promise<string[]> {
  const res = await sendExamRequest<{ invalidCodes: string[] }>(MSG.ROOM_ROSTER_CHECK, { studentCodes });
  return unwrap(res, "Không thể kiểm tra MSSV.").invalidCodes;
}

export async function removeRosterStudent(roomId: string, userId: string): Promise<void> {
  const res = await sendExamRequest<{ ok: boolean }>(MSG.ROOM_ROSTER_REMOVE, { roomId, userId });
  unwrap(res, "Không thể xóa thí sinh khỏi phòng.");
}

export async function changeRoomStatus(payload: {
  roomId: string;
  action: "START" | "PAUSE" | "RESUME" | "FINISH" | "CLOSE";
  reason?: string;
}): Promise<RoomDetail> {
  const res = await sendExamRequest<{ room: RoomDetail }>(MSG.ROOM_STATUS_CHANGE, payload);
  return unwrap(res, "Không thể cập nhật trạng thái phòng thi.").room;
}

export async function startOrResumeAttempt(roomId: string): Promise<AttemptTimerSnapshot> {
  const res = await sendExamRequest<{ attempt: AttemptTimerSnapshot }>(MSG.ATTEMPT_START, { roomId });
  return unwrap(res, "Không thể bắt đầu bài thi.").attempt;
}

export async function getAttemptTimerState(roomId: string): Promise<AttemptTimerSnapshot> {
  const res = await sendExamRequest<{ attempt: AttemptTimerSnapshot }>(MSG.ATTEMPT_STATE, { roomId });
  return unwrap(res, "Không thể đồng bộ thời gian bài thi.").attempt;
}

export async function saveAttemptAnswer(payload: {
  attemptId: string;
  questionId: string;
  answerValue: { optionIds: string[] };
  flagged: boolean;
  seq: number;
}): Promise<{ saved: boolean; ignored: boolean; questionId: string; seq: number }> {
  const res = await sendExamRequest<{ saved: boolean; ignored: boolean; questionId: string; seq: number }>(
    MSG.ATTEMPT_SAVE_ANSWER,
    payload
  );
  return unwrap(res, "Không thể lưu đáp án.");
}

export async function submitExamAttempt(attemptId: string): Promise<AttemptSubmitResult> {
  const res = await sendExamRequest<{ attempt: AttemptSubmitResult }>(MSG.ATTEMPT_SUBMIT, { attemptId });
  return unwrap(res, "Không thể nộp bài thi.").attempt;
}

export async function getAttemptResult(attemptId: string): Promise<AttemptResultPayload> {
  const res = await sendExamRequest<{ result: AttemptResultPayload }>(MSG.ATTEMPT_RESULT, { attemptId });
  return unwrap(res, "Không thể tải kết quả bài thi.").result;
}

/**
 * Keeps room lists/details fresh within <= 2 seconds (CV-22 section 9).
 * Uses Electron Gateway NOTICE pushes immediately, with a 2s polling fallback.
 */
export function useRoomsRealtime(onRefresh: () => void, enabled = true, targetRoomId?: string): void {
  const cbRef = useRef(onRefresh);
  cbRef.current = onRefresh;

  useEffect(() => {
    if (!enabled) return;

    let offPush: (() => void) | undefined;
    if (isElectronRuntime() && window.examAPI) {
      offPush = window.examAPI.onPush(({ type, payload }) => {
        if (type !== MSG.NOTICE) return;
        const p = (payload ?? {}) as {
          kind?: string;
          roomId?: string;
          roomIds?: string[];
        };
        if (
          p.kind === "ROOM_UPDATED" ||
          p.kind === "ROOM_STATUS_CHANGED" ||
          p.kind === "ROOM_ROSTER_CHANGED" ||
          p.kind === "ROOM_CREATED" ||
          p.kind === "ROOM_DELETED"
        ) {
          if (
            !targetRoomId ||
            !p.roomId ||
            p.roomId === targetRoomId ||
            p.roomIds?.includes(targetRoomId)
          ) {
            cbRef.current();
          }
        }
      });
    }

    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        cbRef.current();
      }
    }, ROOM_LIMITS.REALTIME_POLL_MS);

    return () => {
      offPush?.();
      window.clearInterval(timer);
    };
  }, [enabled, targetRoomId]);
}

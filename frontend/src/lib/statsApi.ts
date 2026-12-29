import { formatExamError, MSG, sendExamRequest } from "./examClient";

export type StudentExamTimelineItem = {
  attemptId: string;
  roomId: string;
  roomCode: string;
  roomTitle: string;
  subjectId: string | null;
  subjectName: string;
  status: "SUBMITTED" | "AUTO_SUBMITTED";
  submittedAt: string | null;
  score: number;
  passed: boolean;
  correctCount: number;
  totalCount: number;
};

export type StudentPracticeTimelineItem = {
  attemptId: string;
  title: string;
  subjectId: string | null;
  subjectName: string;
  submittedAt: string | null;
  score: number;
  correctCount: number;
  totalCount: number;
};

export type TopicAccuracyStat = {
  topicId: string;
  topicName: string;
  subjectId: string | null;
  subjectName: string;
  correctCount: number;
  totalCount: number;
  accuracyPct: number;
};

export type StudentStatsResponse = {
  exam: {
    kpi: {
      attemptCount: number;
      avgScore: number;
      maxScore: number;
      minScore: number;
      passCount: number;
      passRatePct: number;
    };
    timeline: StudentExamTimelineItem[];
    topicAccuracy: TopicAccuracyStat[];
  };
  practice: {
    kpi: {
      attemptCount: number;
      avgScore: number;
      maxScore: number;
    };
    timeline: StudentPracticeTimelineItem[];
    topicAccuracy: TopicAccuracyStat[];
  };
};

export type ScoreDistributionBucket = {
  label: string;
  count: number;
  color: string;
};

export type RoomQuestionStat = {
  questionId: string;
  preview: string;
  topicName: string;
  difficulty: "EASY" | "MEDIUM" | "HARD";
  assignedCount: number;
  answeredCount: number;
  correctCount: number;
  correctPct: number;
};

export type RoomStatsResponse = {
  roomId: string;
  roomCode: string;
  roomTitle: string;
  roomStatus: string;
  kpi: {
    participantCount: number;
    submittedCount: number;
    avgScore: number;
    maxScore: number;
    minScore: number;
    passCount: number;
    passRatePct: number;
  };
  scoreDistribution: ScoreDistributionBucket[];
  questionStats: RoomQuestionStat[];
};

export type SystemOverviewStats = {
  usersByRole: { ADMIN: number; TEACHER: number; STUDENT: number };
  questionsByBank: { EXAM: number; PRACTICE: number };
  roomsByStatus: { WAITING: number; RUNNING: number; PAUSED: number; FINISHED: number; CLOSED: number };
  totalSubmittedExamAttempts: number;
  avgExamScore: number;
};

function unwrap<T>(res: { ok: boolean; data?: T; error?: string; details?: Record<string, unknown> }, fallback: string): T {
  if (!res.ok || !res.data) {
    throw new Error(res.error ? formatExamError(res.error, res.details) : fallback);
  }
  return res.data;
}

export async function getStudentStats(): Promise<StudentStatsResponse> {
  const res = await sendExamRequest<StudentStatsResponse>(MSG.STATS_STUDENT, {});
  return unwrap(res, "Không thể tải thống kê cá nhân.");
}

export async function getRoomStats(roomId: string): Promise<RoomStatsResponse> {
  const res = await sendExamRequest<RoomStatsResponse>(MSG.STATS_ROOM, { roomId });
  return unwrap(res, "Không thể tải thống kê phòng thi.");
}

export async function getSystemOverviewStats(): Promise<SystemOverviewStats> {
  const res = await sendExamRequest<{ overview: SystemOverviewStats }>(MSG.STATS_ROOM, {});
  return unwrap(res, "Không thể tải thống kê tổng quan hệ thống.").overview;
}

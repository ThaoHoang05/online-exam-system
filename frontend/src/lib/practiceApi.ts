import { useEffect, useState } from "react";
import type { DifficultyLevel, QuestionBlock } from "@/features/student/data";
import { formatExamError, MSG, sendExamRequest } from "./examClient";

export type PracticeTopic = { id: string; name: string; available: Record<DifficultyLevel, number> };
export type PracticeSubject = {
  id: string;
  name: string;
  chapters: { id: string; name: string; topics: PracticeTopic[] }[];
};

export type PracticeSummary = {
  attemptId: string;
  status: "IN_PROGRESS" | "SUBMITTED";
  title: string;
  subjectId: string;
  startedAt: string;
  submittedAt: string | null;
  answeredCount: number | null;
  correctCount: number | null;
  totalCount: number;
  score: number | null;
};

export type PracticeQuestion = {
  id: string;
  difficulty: DifficultyLevel;
  questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  contentBlocks: QuestionBlock[];
  options: { id: string; label: string; content: QuestionBlock[] }[];
};

export type PracticeAttempt = PracticeSummary & {
  paperQuestions: PracticeQuestion[];
  savedAnswers: { questionId: string; answerValue: { optionIds: string[] }; flagged: boolean; seq: number }[];
  /** Chỉ có sau khi nộp */
  answerKeys?: Record<string, { optionIds: string[]; explanation: string | null }>;
};

export type PracticeOverview = {
  enabled: boolean;
  subjects: PracticeSubject[];
  current: PracticeSummary | null;
  history: PracticeSummary[];
};

export class PracticeError extends Error {
  constructor(readonly code: string | undefined, details?: Record<string, unknown>) {
    super(formatExamError(code, details));
  }
}

async function call<T>(type: number, payload: unknown = {}): Promise<T> {
  const res = await sendExamRequest<T>(type, payload);
  if (!res.ok || !res.data) throw new PracticeError(res.error, res.details);
  return res.data;
}

type OneAttempt = { attempt: PracticeAttempt };

export const startPractice = async (payload: { topicIds: string[]; difficulty: DifficultyLevel | null; count: number }) =>
  (await call<OneAttempt>(MSG.PRACTICE_START, payload)).attempt;
export const submitPractice = async (attemptId: string) => (await call<OneAttempt>(MSG.PRACTICE_SUBMIT, { attemptId })).attempt;
export const savePracticeAnswer = (payload: {
  attemptId: string;
  questionId: string;
  answerValue: { optionIds: string[] };
  flagged: boolean;
  seq: number;
}) => call<{ ignored: boolean }>(MSG.PRACTICE_SAVE_ANSWER, payload);

const loadOverview = () => call<PracticeOverview>(MSG.PRACTICE_OVERVIEW);
const loadAttempt = async (attemptId: string) => (await call<OneAttempt>(MSG.PRACTICE_GET, { attemptId })).attempt;

/** Tải một lần khi mở màn hình (và khi id đổi) */
function useLoad<T, A extends unknown[]>(load: (...args: A) => Promise<T>, ...args: A) {
  const [state, setState] = useState<{ data?: T; error?: string }>({});
  const key = JSON.stringify(args);
  useEffect(() => {
    let alive = true;
    load(...(JSON.parse(key) as A)).then(
      (data) => alive && setState({ data }),
      (e: Error) => alive && setState({ error: e.message })
    );
    return () => {
      alive = false;
    };
  }, [load, key]);
  return state;
}

export const usePracticeOverview = () => useLoad(loadOverview);
export const usePracticeAttempt = (attemptId: string) => useLoad(loadAttempt, attemptId);

export function countAvailable(topics: PracticeTopic[], difficulty: DifficultyLevel | null = null) {
  return topics.reduce(
    (sum, { available: a }) => sum + (difficulty ? a[difficulty] : a.EASY + a.MEDIUM + a.HARD),
    0
  );
}

export function practiceStats(history: PracticeSummary[], subjectId: string) {
  const mine = history.filter((h) => h.subjectId === subjectId);
  if (mine.length === 0) return { avgScore: "--", lastPracticed: "--" };
  const avg = mine.reduce((sum, h) => sum + (h.score ?? 0), 0) / mine.length;
  return {
    avgScore: `${avg.toFixed(1)} / 10`,
    lastPracticed: new Date(mine[0].submittedAt ?? mine[0].startedAt).toLocaleDateString("vi-VN"),
  };
}

export const formatStamp = (iso: string) => new Date(iso).toLocaleString("vi-VN", { dateStyle: "short", timeStyle: "short" });

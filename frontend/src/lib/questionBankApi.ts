import { formatExamError, MSG, sendExamRequest } from "./examClient";
import type { DifficultyLevel, QuestionBlock } from "@/features/student/data";
import type { QuestionBankKind } from "@/features/teacher/teacherData";
import type { QuestionParamSpec } from "./paramEngine";

export type DiffCounts = {
  EASY: number;
  MEDIUM: number;
  HARD: number;
  total: number;
};

export type TopicCounts = {
  visible: DiffCounts;
  hidden: DiffCounts;
};

export type CatalogTopic = {
  id: string;
  kind: "TOPIC";
  code: string | null;
  name: string;
  parentId: string;
  counts: TopicCounts;
};

export type CatalogChapter = {
  id: string;
  kind: "CHAPTER";
  code: string | null;
  name: string;
  parentId: string;
  counts: TopicCounts;
  topics: CatalogTopic[];
};

export type CatalogSubject = {
  id: string;
  kind: "SUBJECT";
  code: string | null;
  name: string;
  updatedAt?: string;
  roomCount: number;
  counts: TopicCounts;
  chapters: CatalogChapter[];
};

export type AuthorSummary = {
  id: string;
  loginName: string;
  displayName: string;
};

export type QuestionItem = {
  id: string;
  topicId: string;
  topicName: string;
  chapterId: string | null;
  chapterName: string | null;
  subjectId: string | null;
  subjectName: string | null;
  authorId: string;
  authorName: string;
  authorLogin: string;
  bank: QuestionBankKind;
  difficulty: DifficultyLevel;
  questionType: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  contentBlocks: QuestionBlock[];
  options: Array<{ id: string; label: string; content: QuestionBlock[] }>;
  answerKey: { optionIds: string[] };
  paramSpec?: QuestionParamSpec | null;
  explanation: string | null;
  visibility: "VISIBLE" | "HIDDEN";
  usedInExam: boolean;
  version: number;
  replacesId: string | null;
  createdAt?: string;
  updatedAt?: string;
};

export type MatrixRuleInput = {
  topicId: string;
  easy: number;
  medium: number;
  hard: number;
};

export type MatrixShortage = {
  topicId: string;
  topicName: string;
  difficulty: DifficultyLevel;
  needed: number;
  available: number;
  missing: number;
};

export type MatrixCheckResult = {
  ok: boolean;
  bank: QuestionBankKind;
  totalRequested: number;
  cells: MatrixShortage[];
  shortages: MatrixShortage[];
};

function unwrap<T>(res: { ok: boolean; data?: T; error?: string; details?: Record<string, unknown> }, fallback: string): T {
  if (!res.ok || !res.data) {
    throw new Error(res.error ? formatExamError(res.error, res.details) : fallback);
  }
  return res.data;
}

export async function listCatalog(bank: QuestionBankKind): Promise<{
  subjects: CatalogSubject[];
  authors: AuthorSummary[];
}> {
  const res = await sendExamRequest<{ subjects: CatalogSubject[]; authors: AuthorSummary[] }>(
    MSG.CATALOG_LIST,
    { bank }
  );
  return unwrap(res, "Không thể tải danh mục.");
}

export async function manageCatalog(payload: {
  op: "create" | "update" | "delete";
  kind?: "SUBJECT" | "CHAPTER" | "TOPIC";
  parentId?: string | null;
  topicId?: string;
  name?: string;
  sortOrder?: number;
}): Promise<void> {
  const res = await sendExamRequest(MSG.CATALOG_MANAGE, payload);
  unwrap(res, "Thao tác danh mục thất bại.");
}

export async function listQuestions(params: {
  q?: string;
  bank?: QuestionBankKind | null;
  subjectId?: string | null;
  chapterId?: string | null;
  topicId?: string | null;
  difficulty?: DifficultyLevel | null;
  authorId?: string | null;
  visibility?: "VISIBLE" | "HIDDEN" | null;
  page?: number;
}): Promise<{ items: QuestionItem[]; total: number; page: number; pageSize: number }> {
  const res = await sendExamRequest<{ items: QuestionItem[]; total: number; page: number; pageSize: number }>(
    MSG.QUESTION_LIST,
    params
  );
  return unwrap(res, "Không thể tải danh sách câu hỏi.");
}

export async function createQuestion(payload: {
  topicId: string;
  bank: QuestionBankKind;
  difficulty: DifficultyLevel;
  contentBlocks: QuestionBlock[];
  options: Array<{ id: string; text: string }>;
  answerKey: { optionIds: string[] };
  paramSpec?: QuestionParamSpec | null;
  explanation?: string;
}): Promise<QuestionItem> {
  const res = await sendExamRequest<{ question: QuestionItem }>(MSG.QUESTION_CREATE, payload);
  return unwrap(res, "Không thể tạo câu hỏi.").question;
}

export async function createQuestionsBatch(
  items: Array<{
    topicId: string;
    bank: QuestionBankKind;
    difficulty: DifficultyLevel;
    contentBlocks: QuestionBlock[];
    options: Array<{ id: string; text: string }>;
    answerKey: { optionIds: string[] };
    paramSpec?: QuestionParamSpec | null;
    explanation?: string;
  }>
): Promise<number> {
  // Backend giới hạn tối đa 200 câu/lần (MAX_BATCH_CREATE)
  const CHUNK_SIZE = 200;
  let total = 0;
  for (let i = 0; i < items.length; i += CHUNK_SIZE) {
    const chunk = items.slice(i, i + CHUNK_SIZE);
    const res = await sendExamRequest<{ createdCount: number }>(MSG.QUESTION_CREATE, { items: chunk });
    total += unwrap(res, "Nhập file câu hỏi thất bại.").createdCount;
  }
  return total;
}

export async function updateQuestion(payload: {
  questionId: string;
  topicId: string;
  bank: QuestionBankKind;
  difficulty: DifficultyLevel;
  contentBlocks: QuestionBlock[];
  options: Array<{ id: string; text: string }>;
  answerKey: { optionIds: string[] };
  paramSpec?: QuestionParamSpec | null;
  explanation?: string;
}): Promise<{ question: QuestionItem; versioned: boolean }> {
  const res = await sendExamRequest<{ question: QuestionItem; versioned: boolean }>(
    MSG.QUESTION_UPDATE,
    payload
  );
  return unwrap(res, "Không thể cập nhật câu hỏi.");
}

export async function setQuestionVisibility(
  questionId: string,
  visibility: "VISIBLE" | "HIDDEN"
): Promise<QuestionItem> {
  const res = await sendExamRequest<{ question: QuestionItem }>(MSG.QUESTION_VISIBILITY, {
    questionId,
    visibility,
  });
  return unwrap(res, "Không thể đổi trạng thái câu hỏi.").question;
}

export async function deleteQuestion(questionId: string): Promise<void> {
  const res = await sendExamRequest(MSG.QUESTION_DELETE, { questionId });
  unwrap(res, "Không thể xóa câu hỏi.");
}

export async function checkExamMatrix(
  bank: QuestionBankKind,
  matrix: MatrixRuleInput[]
): Promise<MatrixCheckResult> {
  const res = await sendExamRequest<MatrixCheckResult>(MSG.MATRIX_CHECK, { bank, matrix });
  return unwrap(res, "Không thể kiểm tra cơ cấu đề.");
}

import { isElectronRuntime, sendExamRequest } from "./examClient";
import {
  INITIAL_BANK_SUBJECTS,
  loadBankQuestions,
  loadBankSubjects,
  saveBankQuestions,
  saveBankSubjects,
  type BankQuestion,
  type BankSubject,
  type QuestionBankKind,
} from "@/features/teacher-chii/teacherData";
import type { DifficultyLevel, QuestionBlock } from "@/features/student-chii/data";

export const QUESTION_MSG = {
  CATALOG_LIST: 0x30,
  CATALOG_MANAGE: 0x32,
  QUESTION_LIST: 0x34,
  QUESTION_CREATE: 0x36,
  QUESTION_UPDATE: 0x38,
  QUESTION_VISIBILITY: 0x3a,
  QUESTION_DELETE: 0x3c,
  MATRIX_CHECK: 0x3e,
} as const;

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

const LABELS = ["A", "B", "C", "D", "E", "F"];

function emptyDiffCounts(): DiffCounts {
  return { EASY: 0, MEDIUM: 0, HARD: 0, total: 0 };
}

function emptyTopicCounts(): TopicCounts {
  return { visible: emptyDiffCounts(), hidden: emptyDiffCounts() };
}

function addTopicCounts(target: TopicCounts, src: TopicCounts) {
  for (const vis of ["visible", "hidden"] as const) {
    for (const k of ["EASY", "MEDIUM", "HARD", "total"] as const) {
      target[vis][k] += src[vis][k];
    }
  }
}

function buildMockCatalogTree(bank: QuestionBankKind): { subjects: CatalogSubject[]; authors: AuthorSummary[] } {
  const subs = loadBankSubjects();
  const qs = loadBankQuestions().filter(
    (q) => q.kind === "choice" && q.bank === bank && (q.options?.length ?? 0) >= 2 && (q.options?.length ?? 0) <= 6
  );

  const subjects: CatalogSubject[] = subs.map((s) => {
    const sCounts = emptyTopicCounts();
    const chapters: CatalogChapter[] = s.chapters.map((ch) => {
      const cCounts = emptyTopicCounts();
      const topics: CatalogTopic[] = ch.topics.map((tp) => {
        const tCounts = emptyTopicCounts();
        for (const q of qs) {
          if (q.topicId !== tp.id) continue;
          const bucket = q.hidden ? tCounts.hidden : tCounts.visible;
          bucket[q.level] += 1;
          bucket.total += 1;
        }
        addTopicCounts(cCounts, tCounts);
        return { id: tp.id, kind: "TOPIC", code: null, name: tp.title, parentId: ch.id, counts: tCounts };
      });
      addTopicCounts(sCounts, cCounts);
      return { id: ch.id, kind: "CHAPTER", code: null, name: ch.title, parentId: s.id, counts: cCounts, topics };
    });
    return {
      id: s.id,
      kind: "SUBJECT",
      code: null,
      name: s.name,
      updatedAt: s.updatedAt,
      roomCount: 0,
      counts: sCounts,
      chapters,
    };
  });

  return {
    subjects,
    authors: [{ id: "gv-01", loginName: "gv_minhtuan", displayName: "TS. Nguyễn Minh Tuấn" }],
  };
}

function toQuestionItem(q: BankQuestion, subs: BankSubject[]): QuestionItem {
  const subj = subs.find((s) => s.id === q.subjectId);
  const ch = subj?.chapters.find((c) => c.id === q.chapterId);
  const tp = ch?.topics.find((t) => t.id === q.topicId);
  const opts = (q.options ?? []).slice(0, 6).map((o, idx) => ({
    id: o.id,
    label: LABELS[idx] ?? String(idx + 1),
    content: o.content,
  }));
  const answerIds =
    (q as BankQuestion & { correctOptionIds?: string[] }).correctOptionIds ??
    (q.correctOptionId ? [q.correctOptionId] : opts[0] ? [opts[0].id] : []);

  return {
    id: q.id,
    topicId: q.topicId,
    topicName: tp?.title ?? q.topic,
    chapterId: q.chapterId,
    chapterName: ch?.title ?? null,
    subjectId: q.subjectId,
    subjectName: subj?.name ?? null,
    authorId: (q as BankQuestion & { authorId?: string }).authorId ?? "gv-01",
    authorName: (q as BankQuestion & { authorName?: string }).authorName ?? "TS. Nguyễn Minh Tuấn",
    authorLogin: "gv_minhtuan",
    bank: q.bank,
    difficulty: q.level,
    questionType: answerIds.length > 1 ? "MULTIPLE_CHOICE" : "SINGLE_CHOICE",
    contentBlocks: q.content,
    options: opts,
    answerKey: { optionIds: answerIds },
    explanation: q.explanation ?? null,
    visibility: q.hidden ? "HIDDEN" : "VISIBLE",
    usedInExam: q.usedInExam,
    version: (q as BankQuestion & { version?: number }).version ?? 1,
    replacesId: null,
  };
}

export async function listCatalog(bank: QuestionBankKind): Promise<{
  subjects: CatalogSubject[];
  authors: AuthorSummary[];
}> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ subjects: CatalogSubject[]; authors: AuthorSummary[] }>(
      QUESTION_MSG.CATALOG_LIST,
      { bank }
    );
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể tải danh mục.");
    return res.data;
  }
  return buildMockCatalogTree(bank);
}

export async function manageCatalog(payload: {
  op: "create" | "update" | "delete";
  kind?: "SUBJECT" | "CHAPTER" | "TOPIC";
  parentId?: string | null;
  topicId?: string;
  name?: string;
}): Promise<void> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest(QUESTION_MSG.CATALOG_MANAGE, payload);
    if (!res.ok) throw new Error(res.error || "Thao tác danh mục thất bại.");
    return;
  }

  const subs = loadBankSubjects();
  if (payload.op === "create" && payload.name?.trim()) {
    const name = payload.name.trim();
    if (payload.kind === "SUBJECT") {
      if (subs.some((s) => s.name.trim().toLowerCase() === name.toLowerCase())) {
        throw new Error("Tên môn học đã tồn tại.");
      }
      subs.push({
        id: `subj-${Date.now()}`,
        name,
        accent: "blue",
        updatedAt: new Date().toLocaleDateString("vi-VN"),
        chapters: [],
      });
    } else if (payload.kind === "CHAPTER" && payload.parentId) {
      const subj = subs.find((s) => s.id === payload.parentId);
      if (!subj) throw new Error("Không tìm thấy môn học.");
      if (subj.chapters.some((c) => c.title.trim().toLowerCase() === name.toLowerCase())) {
        throw new Error("Tên chương đã tồn tại.");
      }
      subj.chapters.push({ id: `ch-${Date.now()}`, title: name, topics: [] });
    } else if (payload.kind === "TOPIC" && payload.parentId) {
      for (const s of subs) {
        const ch = s.chapters.find((c) => c.id === payload.parentId);
        if (ch) {
          if (ch.topics.some((t) => t.title.trim().toLowerCase() === name.toLowerCase())) {
            throw new Error("Tên chủ đề đã tồn tại.");
          }
          ch.topics.push({ id: `t-${Date.now()}`, title: name });
        }
      }
    }
    saveBankSubjects(subs);
    return;
  }

  if (payload.op === "update" && payload.topicId && payload.name?.trim()) {
    const name = payload.name.trim();
    for (const s of subs) {
      if (s.id === payload.topicId) {
        s.name = name;
        saveBankSubjects(subs);
        return;
      }
      for (const c of s.chapters) {
        if (c.id === payload.topicId) {
          c.title = name;
          saveBankSubjects(subs);
          return;
        }
        for (const t of c.topics) {
          if (t.id === payload.topicId) {
            t.title = name;
            saveBankSubjects(subs);
            return;
          }
        }
      }
    }
    return;
  }

  if (payload.op === "delete" && payload.topicId) {
    const qs = loadBankQuestions();
    const usedCount = qs.filter((q) => q.topicId === payload.topicId).length;
    if (usedCount > 0) {
      throw new Error(`Không thể xóa vì đang có ${usedCount} câu hỏi thuộc chủ đề này.`);
    }
    const next = subs
      .filter((s) => {
        if (s.id === payload.topicId && s.chapters.length > 0) {
          throw new Error("Không thể xóa môn học đang có chương.");
        }
        return s.id !== payload.topicId;
      })
      .map((s) => ({
        ...s,
        chapters: s.chapters
          .filter((c) => {
            if (c.id === payload.topicId && c.topics.length > 0) {
              throw new Error("Không thể xóa chương đang có chủ đề.");
            }
            return c.id !== payload.topicId;
          })
          .map((c) => ({
            ...c,
            topics: c.topics.filter((t) => t.id !== payload.topicId),
          })),
      }));
    saveBankSubjects(next);
  }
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
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ items: QuestionItem[]; total: number; page: number; pageSize: number }>(
      QUESTION_MSG.QUESTION_LIST,
      params
    );
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể tải danh sách câu hỏi.");
    return res.data;
  }

  const subs = loadBankSubjects();
  const page = params.page ?? 1;
  const pageSize = 20;
  const kw = (params.q ?? "").trim().toLowerCase();

  const filtered = loadBankQuestions()
    .filter((q) => q.kind === "choice" && (q.options?.length ?? 0) >= 2 && (q.options?.length ?? 0) <= 6)
    .map((q) => toQuestionItem(q, subs))
    .filter((q) => {
      if (params.bank && q.bank !== params.bank) return false;
      if (params.subjectId && q.subjectId !== params.subjectId) return false;
      if (params.chapterId && q.chapterId !== params.chapterId) return false;
      if (params.topicId && q.topicId !== params.topicId) return false;
      if (params.difficulty && q.difficulty !== params.difficulty) return false;
      if (params.authorId && q.authorId !== params.authorId) return false;
      if (params.visibility && q.visibility !== params.visibility) return false;
      if (kw) {
        const text = q.contentBlocks.map((b) => (b.type === "image" ? b.alt : b.value)).join(" ").toLowerCase();
        if (!text.includes(kw)) return false;
      }
      return true;
    });

  return {
    items: filtered.slice((page - 1) * pageSize, page * pageSize),
    total: filtered.length,
    page,
    pageSize,
  };
}

export async function createQuestion(payload: {
  topicId: string;
  bank: QuestionBankKind;
  difficulty: DifficultyLevel;
  contentBlocks: QuestionBlock[];
  options: Array<{ id: string; text: string }>;
  answerKey: { optionIds: string[] };
  explanation?: string;
}): Promise<QuestionItem> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ question: QuestionItem }>(QUESTION_MSG.QUESTION_CREATE, payload);
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể tạo câu hỏi.");
    return res.data.question;
  }

  const subs = loadBankSubjects();
  let subjectId = INITIAL_BANK_SUBJECTS[0].id;
  let chapterId = INITIAL_BANK_SUBJECTS[0].chapters[0]?.id ?? "";
  let topicTitle = "";
  for (const s of subs) {
    for (const c of s.chapters) {
      const tp = c.topics.find((t) => t.id === payload.topicId);
      if (tp) {
        subjectId = s.id;
        chapterId = c.id;
        topicTitle = tp.title;
      }
    }
  }
  const qid = `bq-${Date.now()}`;
  const options = payload.options.map((o, idx) => ({
    id: o.id,
    label: LABELS[idx] ?? String(idx + 1),
    content: [{ type: "text" as const, value: o.text }],
  }));
  const newQ: BankQuestion & { correctOptionIds?: string[]; version?: number } = {
    id: qid,
    subjectId,
    chapterId,
    topicId: payload.topicId,
    topic: topicTitle,
    bank: payload.bank,
    kind: "choice",
    level: payload.difficulty,
    content: payload.contentBlocks,
    options,
    correctOptionId: payload.answerKey.optionIds[0],
    correctOptionIds: payload.answerKey.optionIds,
    explanation: payload.explanation,
    hidden: false,
    usedInExam: false,
    version: 1,
  };
  saveBankQuestions([newQ, ...loadBankQuestions()]);
  return toQuestionItem(newQ, subs);
}

export async function createQuestionsBatch(
  items: Array<{
    topicId: string;
    bank: QuestionBankKind;
    difficulty: DifficultyLevel;
    contentBlocks: QuestionBlock[];
    options: Array<{ id: string; text: string }>;
    answerKey: { optionIds: string[] };
    explanation?: string;
  }>
): Promise<number> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ createdCount: number }>(QUESTION_MSG.QUESTION_CREATE, { items });
    if (!res.ok || !res.data) throw new Error(res.error || "Nhập file câu hỏi thất bại.");
    return res.data.createdCount;
  }
  for (const it of items) {
    await createQuestion(it);
  }
  return items.length;
}

export async function updateQuestion(payload: {
  questionId: string;
  topicId: string;
  bank: QuestionBankKind;
  difficulty: DifficultyLevel;
  contentBlocks: QuestionBlock[];
  options: Array<{ id: string; text: string }>;
  answerKey: { optionIds: string[] };
  explanation?: string;
}): Promise<{ question: QuestionItem; versioned: boolean }> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ question: QuestionItem; versioned: boolean }>(
      QUESTION_MSG.QUESTION_UPDATE,
      payload
    );
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể cập nhật câu hỏi.");
    return res.data;
  }

  const subs = loadBankSubjects();
  const qs = loadBankQuestions();
  const cur = qs.find((x) => x.id === payload.questionId) as
    | (BankQuestion & { correctOptionIds?: string[]; version?: number })
    | undefined;
  if (!cur) throw new Error("Không tìm thấy câu hỏi.");

  const options = payload.options.map((o, idx) => ({
    id: o.id,
    label: LABELS[idx] ?? String(idx + 1),
    content: [{ type: "text" as const, value: o.text }],
  }));

  if (!cur.usedInExam) {
    const updated = {
      ...cur,
      bank: payload.bank,
      level: payload.difficulty,
      content: payload.contentBlocks,
      options,
      correctOptionId: payload.answerKey.optionIds[0],
      correctOptionIds: payload.answerKey.optionIds,
      explanation: payload.explanation,
    };
    saveBankQuestions(qs.map((x) => (x.id === cur.id ? updated : x)));
    return { question: toQuestionItem(updated, subs), versioned: false };
  }

  const nextVer: BankQuestion & { correctOptionIds?: string[]; version?: number } = {
    ...cur,
    id: `bq-${Date.now()}`,
    bank: payload.bank,
    level: payload.difficulty,
    content: payload.contentBlocks,
    options,
    correctOptionId: payload.answerKey.optionIds[0],
    correctOptionIds: payload.answerKey.optionIds,
    explanation: payload.explanation,
    hidden: false,
    usedInExam: false,
    version: (cur.version ?? 1) + 1,
  };
  saveBankQuestions([nextVer, ...qs.map((x) => (x.id === cur.id ? { ...x, hidden: true } : x))]);
  return { question: toQuestionItem(nextVer, subs), versioned: true };
}

export async function setQuestionVisibility(
  questionId: string,
  visibility: "VISIBLE" | "HIDDEN"
): Promise<QuestionItem> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<{ question: QuestionItem }>(QUESTION_MSG.QUESTION_VISIBILITY, {
      questionId,
      visibility,
    });
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể đổi trạng thái câu hỏi.");
    return res.data.question;
  }

  const subs = loadBankSubjects();
  const qs = loadBankQuestions().map((x) =>
    x.id === questionId ? { ...x, hidden: visibility === "HIDDEN" } : x
  );
  saveBankQuestions(qs);
  const found = qs.find((x) => x.id === questionId);
  if (!found) throw new Error("Không tìm thấy câu hỏi.");
  return toQuestionItem(found, subs);
}

export async function deleteQuestion(questionId: string): Promise<void> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest(QUESTION_MSG.QUESTION_DELETE, { questionId });
    if (!res.ok) throw new Error(res.error || "Không thể xóa câu hỏi.");
    return;
  }

  const qs = loadBankQuestions();
  const target = qs.find((x) => x.id === questionId);
  if (!target) throw new Error("Không tìm thấy câu hỏi.");
  if (target.usedInExam) {
    throw new Error("Câu hỏi đã từng dùng trong bài thi không thể xóa hẳn — hãy dùng nút Ẩn.");
  }
  saveBankQuestions(qs.filter((x) => x.id !== questionId));
}

export async function checkExamMatrix(
  bank: QuestionBankKind,
  matrix: MatrixRuleInput[]
): Promise<MatrixCheckResult> {
  if (isElectronRuntime()) {
    const res = await sendExamRequest<MatrixCheckResult>(QUESTION_MSG.MATRIX_CHECK, { bank, matrix });
    if (!res.ok || !res.data) throw new Error(res.error || "Không thể kiểm tra cơ cấu đề.");
    return res.data;
  }

  const { subjects } = buildMockCatalogTree(bank);
  const topicMap = new Map<string, CatalogTopic>();
  for (const s of subjects) {
    for (const c of s.chapters) {
      for (const t of c.topics) topicMap.set(t.id, t);
    }
  }

  const cells: MatrixShortage[] = [];
  const shortages: MatrixShortage[] = [];
  let totalRequested = 0;

  for (const rule of matrix) {
    const topic = topicMap.get(rule.topicId);
    const topicName = topic?.name ?? rule.topicId;
    for (const [diff, key] of [
      ["EASY", "easy"],
      ["MEDIUM", "medium"],
      ["HARD", "hard"],
    ] as const) {
      const needed = rule[key] || 0;
      if (needed <= 0) continue;
      totalRequested += needed;
      const available = topic?.counts.visible[diff] ?? 0;
      const missing = Math.max(0, needed - available);
      const cell: MatrixShortage = { topicId: rule.topicId, topicName, difficulty: diff, needed, available, missing };
      cells.push(cell);
      if (missing > 0) shortages.push(cell);
    }
  }

  return { ok: shortages.length === 0, bank, totalRequested, cells, shortages };
}

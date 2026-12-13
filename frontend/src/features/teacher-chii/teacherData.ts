import {
  PRACTICE_SUBJECTS,
  SAMPLE_EXAM_QUESTIONS,
  type DifficultyLevel,
  type ExamQuestion,
} from "@/features/student-chii/data";

export type TeacherRoomStatus = "WAITING" | "RUNNING" | "CLOSED";

export type RoomRosterStudent = {
  id: string;
  fullName: string;
  studentCode: string;
  email: string;
  online: boolean;
  savedAnswers: number;
  extraMinutes: number;
  kicked?: boolean;
  submission?: {
    startedAt: string;
    submittedAt: string;
    durationMin: number;
    answeredCount: number;
    correctCount: number;
    score: number;
    passed: boolean;
    answers: Record<string, string>;
    changeCount: number;
  };
};

export type MatrixRule = {
  topicId: string;
  topicTitle: string;
  easy: number;
  medium: number;
  hard: number;
};

export type TeacherRoom = {
  id: string;
  code: string;
  name: string;
  subjectId: string;
  subjectName: string;
  accent: "pink" | "blue" | "yellow" | "lavender" | "mint";
  status: TeacherRoomStatus;
  openAt: string;
  openAtTs: number;
  closeAt: string;
  durationMin: number;
  drawLeadMin: number; // 5 - 15 minutes before exam
  shuffleQuestions: boolean;
  allowReview: boolean;
  maxParticipants: number;
  numQuestions: number;
  matrix: MatrixRule[];
  students: RoomRosterStudent[];
};

export type BankQuestion = ExamQuestion & {
  subjectId: string;
  chapterId: string;
  topicId: string;
  forPractice: boolean;
  hidden: boolean;
  usedInExam: boolean;
  correctRate?: number;
};

export type BankTopic = {
  id: string;
  title: string;
};

export type BankChapter = {
  id: string;
  title: string;
  topics: BankTopic[];
};

export type BankSubject = {
  id: string;
  name: string;
  accent: "pink" | "blue" | "yellow" | "lavender" | "mint";
  updatedAt: string;
  chapters: BankChapter[];
};

export const CURRENT_TEACHER = {
  id: "gv-01",
  fullName: "TS. Nguyễn Minh Tuấn",
  shortName: "Minh Tuấn",
  username: "gv_minhtuan",
  email: "tuan.nguyenminh@hust.edu.vn",
  role: "Giáo viên",
};

export const TEACHER_ROOM_STATUS_META: Record<
  TeacherRoomStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  WAITING: { label: "Chờ mở", bg: "#fff8de", color: "#8f6706", border: "#f3d473" },
  RUNNING: { label: "Đang thi", bg: "#e9faf2", color: "#257a55", border: "#9ee2c2" },
  CLOSED: { label: "Đã kết thúc", bg: "#e9f7fd", color: "#1e6f91", border: "#9fd6ee" },
};

function ts(year: number, month: number, day: number, hour = 8, minute = 0) {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

export const INITIAL_BANK_SUBJECTS: BankSubject[] = PRACTICE_SUBJECTS.map((s, idx) => ({
  id: s.id,
  name: s.name,
  accent: s.accent,
  updatedAt: ["27/12/2026", "26/12/2026", "24/12/2026", "22/12/2026", "19/12/2026"][idx] ?? "27/12/2026",
  chapters: s.chapters.map((ch) => ({
    id: ch.id,
    title: ch.title,
    topics: ch.topics.map((t) => ({ id: t.id, title: t.title })),
  })),
}));

export const INITIAL_BANK_QUESTIONS: BankQuestion[] = [
  {
    ...SAMPLE_EXAM_QUESTIONS[0],
    id: "bq-1",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-2",
    topicId: "t-lpm-2-2",
    forPractice: true,
    hidden: false,
    usedInExam: true,
    correctRate: 88,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[1],
    id: "bq-2",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-3",
    topicId: "t-lpm-3-2",
    forPractice: true,
    hidden: false,
    usedInExam: true,
    correctRate: 74,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[3],
    id: "bq-3",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-4",
    topicId: "t-lpm-4-2",
    forPractice: true,
    hidden: false,
    usedInExam: true,
    correctRate: 81,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[5],
    id: "bq-4",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-4",
    topicId: "t-lpm-4-1",
    forPractice: true,
    hidden: false,
    usedInExam: false,
    correctRate: 92,
  },
  {
    id: "bq-5",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "EASY",
    content: [{ type: "text", value: "Hàm hệ thống nào dùng để gắn một socket với địa chỉ IP và cổng cục bộ trên server?" }],
    options: [
      { id: "bq5a", label: "A", content: [{ type: "text", value: "bind()" }] },
      { id: "bq5b", label: "B", content: [{ type: "text", value: "connect()" }] },
      { id: "bq5c", label: "C", content: [{ type: "text", value: "accept()" }] },
      { id: "bq5d", label: "D", content: [{ type: "text", value: "shutdown()" }] },
    ],
    correctOptionId: "bq5a",
    explanation: "Server gọi socket() -> bind() -> listen() -> accept() để nhận kết nối TCP đến cổng cố định.",
    forPractice: true,
    hidden: false,
    usedInExam: true,
    correctRate: 95,
  },
  {
    id: "bq-6",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-2",
    kind: "choice",
    topic: "2. TCP socket vs UDP socket",
    level: "MEDIUM",
    content: [{ type: "text", value: "Tùy chọn `TCP_NODELAY` trên socket TCP có tác dụng gì trong hệ thống thi trực tuyến?" }],
    options: [
      { id: "bq6a", label: "A", content: [{ type: "text", value: "Tắt thuật toán Nagle để gửi ngay các gói ACK/câu trả lời nhỏ mà không chờ gom gói." }] },
      { id: "bq6b", label: "B", content: [{ type: "text", value: "Tăng kích thước cửa sổ nhận lên tối đa 64 MB." }] },
      { id: "bq6c", label: "C", content: [{ type: "text", value: "Tự động mã hóa TLS 1.3 trên kernel." }] },
      { id: "bq6d", label: "D", content: [{ type: "text", value: "Biến kết nối TCP thành kết nối không trạng thái như UDP." }] },
    ],
    correctOptionId: "bq6a",
    explanation: "Tắt Nagle giúp các gói tin nhỏ khoảng ~100 byte (lưu từng câu trả lời) đi ngay không bị trễ 40-200ms.",
    forPractice: true,
    hidden: false,
    usedInExam: false,
    correctRate: 79,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[2],
    id: "bq-7",
    subjectId: "subj-mmt",
    chapterId: "ch-mmt-4",
    topicId: "t-mmt-4-1",
    forPractice: true,
    hidden: false,
    usedInExam: true,
    correctRate: 71,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[4],
    id: "bq-8",
    subjectId: "subj-attt",
    chapterId: "ch-attt-2",
    topicId: "t-attt-2-1",
    forPractice: false,
    hidden: false,
    usedInExam: true,
    correctRate: 64,
  },
];

const SAMPLE_STUDENTS_RUNNING: RoomRosterStudent[] = [
  {
    id: "st-1",
    fullName: "Hoàng Thị Phương Thảo",
    studentCode: "20235836",
    email: "thao.htp235836@sis.hust.edu.vn",
    online: true,
    savedAnswers: 5,
    extraMinutes: 0,
  },
  {
    id: "st-2",
    fullName: "Ngô Thanh Ngân",
    studentCode: "20235794",
    email: "ngan.nt235794@sis.hust.edu.vn",
    online: true,
    savedAnswers: 6,
    extraMinutes: 0,
  },
  {
    id: "st-3",
    fullName: "Dương Hạnh Nhi",
    studentCode: "20235802",
    email: "nhi.dh235802@sis.hust.edu.vn",
    online: true,
    savedAnswers: 4,
    extraMinutes: 0,
  },
  {
    id: "st-4",
    fullName: "Trần Minh Quân",
    studentCode: "20235711",
    email: "quan.tm235711@sis.hust.edu.vn",
    online: false,
    savedAnswers: 3,
    extraMinutes: 2,
  },
  {
    id: "st-5",
    fullName: "Lê Thu Hà",
    studentCode: "20235689",
    email: "ha.lt235689@sis.hust.edu.vn",
    online: true,
    savedAnswers: 5,
    extraMinutes: 0,
  },
];

const SAMPLE_STUDENTS_CLOSED: RoomRosterStudent[] = [
  {
    id: "stc-1",
    fullName: "Hoàng Thị Phương Thảo",
    studentCode: "20235836",
    email: "thao.htp235836@sis.hust.edu.vn",
    online: false,
    savedAnswers: 6,
    extraMinutes: 0,
    submission: {
      startedAt: "16/11/2026 · 13:30",
      submittedAt: "16/11/2026 · 13:46",
      durationMin: 16,
      answeredCount: 6,
      correctCount: 6,
      score: 10.0,
      passed: true,
      answers: { "q-1": "o1a", "q-2": "o2b", "q-3": "62", "q-4": "o4b", "q-5": "o5a", "q-6": "o6b" },
      changeCount: 2,
    },
  },
  {
    id: "stc-2",
    fullName: "Ngô Thanh Ngân",
    studentCode: "20235794",
    email: "ngan.nt235794@sis.hust.edu.vn",
    online: false,
    savedAnswers: 6,
    extraMinutes: 0,
    submission: {
      startedAt: "16/11/2026 · 13:30",
      submittedAt: "16/11/2026 · 13:48",
      durationMin: 18,
      answeredCount: 6,
      correctCount: 5,
      score: 8.33,
      passed: true,
      answers: { "q-1": "o1a", "q-2": "o2b", "q-3": "62", "q-4": "o4b", "q-5": "o5a", "q-6": "o6c" },
      changeCount: 4,
    },
  },
  {
    id: "stc-3",
    fullName: "Dương Hạnh Nhi",
    studentCode: "20235802",
    email: "nhi.dh235802@sis.hust.edu.vn",
    online: false,
    savedAnswers: 6,
    extraMinutes: 0,
    submission: {
      startedAt: "16/11/2026 · 13:30",
      submittedAt: "16/11/2026 · 13:47",
      durationMin: 17,
      answeredCount: 6,
      correctCount: 5,
      score: 8.33,
      passed: true,
      answers: { "q-1": "o1a", "q-2": "o2b", "q-3": "64", "q-4": "o4b", "q-5": "o5a", "q-6": "o6b" },
      changeCount: 1,
    },
  },
  {
    id: "stc-4",
    fullName: "Trần Minh Quân",
    studentCode: "20235711",
    email: "quan.tm235711@sis.hust.edu.vn",
    online: false,
    savedAnswers: 5,
    extraMinutes: 0,
    submission: {
      startedAt: "16/11/2026 · 13:31",
      submittedAt: "16/11/2026 · 13:50",
      durationMin: 19,
      answeredCount: 5,
      correctCount: 4,
      score: 6.67,
      passed: true,
      answers: { "q-1": "o1a", "q-2": "o2a", "q-3": "62", "q-4": "o4b", "q-5": "o5a", "q-6": "" },
      changeCount: 5,
    },
  },
  {
    id: "stc-5",
    fullName: "Phạm Quốc Bảo",
    studentCode: "20235901",
    email: "bao.pq235901@sis.hust.edu.vn",
    online: false,
    savedAnswers: 4,
    extraMinutes: 0,
    submission: {
      startedAt: "16/11/2026 · 13:32",
      submittedAt: "16/11/2026 · 13:50",
      durationMin: 18,
      answeredCount: 4,
      correctCount: 2,
      score: 3.33,
      passed: false,
      answers: { "q-1": "o1a", "q-2": "o2c", "q-3": "30", "q-4": "o4b", "q-5": "", "q-6": "" },
      changeCount: 3,
    },
  },
];

export const INITIAL_TEACHER_ROOMS: TeacherRoom[] = [
  {
    id: "troom-lpm-q2",
    code: "LPM-02",
    name: "Quiz 2: Framing luồng byte TCP",
    subjectId: "subj-lpm",
    subjectName: "Lập trình mạng",
    accent: "pink",
    status: "CLOSED",
    openAt: "16/11/2026 · 13:30",
    openAtTs: ts(2026, 11, 16, 13, 30),
    closeAt: "16/11/2026 · 14:15",
    durationMin: 20,
    drawLeadMin: 10,
    shuffleQuestions: true,
    allowReview: true,
    maxParticipants: 50,
    numQuestions: 6,
    matrix: [
      { topicId: "t-lpm-2-2", topicTitle: "2. Length-prefix framing và header nhị phân", easy: 2, medium: 2, hard: 2 },
    ],
    students: SAMPLE_STUDENTS_CLOSED,
  },
  {
    id: "troom-lpm-gk",
    code: "LPM-GK01",
    name: "Giữa kỳ Lập trình mạng",
    subjectId: "subj-lpm",
    subjectName: "Lập trình mạng",
    accent: "pink",
    status: "RUNNING",
    openAt: "27/12/2026 · 22:30",
    openAtTs: ts(2026, 12, 27, 22, 30),
    closeAt: "28/12/2026 · 00:30",
    durationMin: 45,
    drawLeadMin: 10,
    shuffleQuestions: true,
    allowReview: true,
    maxParticipants: 50,
    numQuestions: 6,
    matrix: [
      { topicId: "t-lpm-1-1", topicTitle: "1. Khái niệm socket và mô hình client-server", easy: 1, medium: 1, hard: 0 },
      { topicId: "t-lpm-2-2", topicTitle: "2. Length-prefix framing và header nhị phân", easy: 1, medium: 1, hard: 0 },
      { topicId: "t-lpm-3-2", topicTitle: "2. Hàng đợi ghi & quản lý EPOLLOUT", easy: 0, medium: 1, hard: 1 },
    ],
    students: SAMPLE_STUDENTS_RUNNING,
  },
  {
    id: "troom-mmt-lab",
    code: "MMT-LAB3",
    name: "Kiểm tra thực hành Socket & TCP",
    subjectId: "subj-mmt",
    subjectName: "Mạng máy tính",
    accent: "blue",
    status: "WAITING",
    openAt: "29/12/2026 · 09:00",
    openAtTs: ts(2026, 12, 29, 9, 0),
    closeAt: "29/12/2026 · 10:30",
    durationMin: 30,
    drawLeadMin: 10,
    shuffleQuestions: true,
    allowReview: false,
    maxParticipants: 50,
    numQuestions: 10,
    matrix: [
      { topicId: "t-mmt-1-1", topicTitle: "1. Khái niệm cơ bản về mạng máy tính", easy: 2, medium: 2, hard: 1 },
      { topicId: "t-mmt-4-1", topicTitle: "1. Chia địa chỉ IP / CIDR", easy: 1, medium: 2, hard: 2 },
    ],
    students: [
      {
        id: "stw-1",
        fullName: "Hoàng Thị Phương Thảo",
        studentCode: "20235836",
        email: "thao.htp235836@sis.hust.edu.vn",
        online: false,
        savedAnswers: 0,
        extraMinutes: 0,
      },
      {
        id: "stw-2",
        fullName: "Dương Hạnh Nhi",
        studentCode: "20235802",
        email: "nhi.dh235802@sis.hust.edu.vn",
        online: false,
        savedAnswers: 0,
        extraMinutes: 0,
      },
    ],
  },
  {
    id: "troom-lpm-ck",
    code: "LPM-CK01",
    name: "Thi cuối kỳ Lập trình mạng (Ca 1)",
    subjectId: "subj-lpm",
    subjectName: "Lập trình mạng",
    accent: "pink",
    status: "WAITING",
    openAt: "06/01/2027 · 08:00",
    openAtTs: ts(2027, 1, 6, 8, 0),
    closeAt: "06/01/2027 · 10:00",
    durationMin: 60,
    drawLeadMin: 15,
    shuffleQuestions: true,
    allowReview: false,
    maxParticipants: 50,
    numQuestions: 20,
    matrix: [
      { topicId: "t-lpm-1-1", topicTitle: "1. Khái niệm socket và mô hình client-server", easy: 3, medium: 2, hard: 0 },
      { topicId: "t-lpm-2-2", topicTitle: "2. Length-prefix framing và header nhị phân", easy: 2, medium: 3, hard: 2 },
      { topicId: "t-lpm-3-2", topicTitle: "2. Hàng đợi ghi & quản lý EPOLLOUT", easy: 1, medium: 3, hard: 4 },
    ],
    students: [],
  },
];

const ROOMS_STORAGE_KEY = "chii-teacher-rooms-v1";
const SUBJECTS_STORAGE_KEY = "chii-teacher-subjects-v1";
const QUESTIONS_STORAGE_KEY = "chii-teacher-questions-v1";

export function loadTeacherRooms(): TeacherRoom[] {
  if (typeof window === "undefined") return INITIAL_TEACHER_ROOMS;
  try {
    const raw = sessionStorage.getItem(ROOMS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as TeacherRoom[];
  } catch {
    // ignore
  }
  return INITIAL_TEACHER_ROOMS;
}

export function saveTeacherRooms(rooms: TeacherRoom[]) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(ROOMS_STORAGE_KEY, JSON.stringify(rooms));
  } catch {
    // ignore
  }
}

export function loadBankSubjects(): BankSubject[] {
  if (typeof window === "undefined") return INITIAL_BANK_SUBJECTS;
  try {
    const raw = sessionStorage.getItem(SUBJECTS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as BankSubject[];
  } catch {
    // ignore
  }
  return INITIAL_BANK_SUBJECTS;
}

export function saveBankSubjects(subjects: BankSubject[]) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(SUBJECTS_STORAGE_KEY, JSON.stringify(subjects));
  } catch {
    // ignore
  }
}

export function loadBankQuestions(): BankQuestion[] {
  if (typeof window === "undefined") return INITIAL_BANK_QUESTIONS;
  try {
    const raw = sessionStorage.getItem(QUESTIONS_STORAGE_KEY);
    if (raw) return JSON.parse(raw) as BankQuestion[];
  } catch {
    // ignore
  }
  return INITIAL_BANK_QUESTIONS;
}

export function saveBankQuestions(questions: BankQuestion[]) {
  if (typeof window === "undefined") return;
  try {
    sessionStorage.setItem(QUESTIONS_STORAGE_KEY, JSON.stringify(questions));
  } catch {
    // ignore
  }
}

export function countSubjectQuestions(
  subjectId: string,
  questions: BankQuestion[]
): { total: number; byLevel: Record<DifficultyLevel, number> } {
  const list = questions.filter((q) => q.subjectId === subjectId && !q.hidden);
  return {
    total: list.length,
    byLevel: {
      EASY: list.filter((q) => q.level === "EASY").length,
      MEDIUM: list.filter((q) => q.level === "MEDIUM").length,
      HARD: list.filter((q) => q.level === "HARD").length,
    },
  };
}

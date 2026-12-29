import {
  PRACTICE_SUBJECTS,
  SAMPLE_EXAM_QUESTIONS,
  type DifficultyLevel,
  type ExamQuestion,
} from "@/features/student/data";

export type TeacherRoomStatus = "WAITING" | "RUNNING" | "PAUSED" | "FINISHED" | "CLOSED";
export type QuestionBankKind = "EXAM" | "PRACTICE";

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

export type GeneratedPaperPreview = {
  studentCode: string;
  fullName: string;
  questionCount: number;
  shuffledOrderLabel: string; // e.g. "C→A→E→B→D"
  fingerprint: string;
  generatedAt: string;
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
  generatedPapers?: GeneratedPaperPreview[];
};

export type BankQuestion = ExamQuestion & {
  subjectId: string;
  chapterId: string;
  topicId: string;
  bank: QuestionBankKind;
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
  role: "Giảng viên",
};

/** Simulated active rooms currently running under OTHER lecturers across the server */
export const OTHER_LECTURERS_RUNNING_ROOMS = 2;
export const SYSTEM_MAX_RUNNING_ROOMS = 5;

export const TEACHER_ROOM_STATUS_META: Record<
  TeacherRoomStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  WAITING: { label: "Chờ thi", bg: "#fff8de", color: "#8f6706", border: "#f3d473" },
  RUNNING: { label: "Đang thi", bg: "#e9faf2", color: "#257a55", border: "#9ee2c2" },
  PAUSED: { label: "Tạm dừng", bg: "#fff1e0", color: "#a85200", border: "#f2be85" },
  FINISHED: { label: "Đã kết thúc", bg: "#e9f7fd", color: "#1e6f91", border: "#9fd6ee" },
  CLOSED: { label: "Đã đóng", bg: "#f6ecee", color: "#9b3342", border: "#e7b4bc" },
};

function ts(year: number, month: number, day: number, hour = 8, minute = 0) {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

const MOCK_NAMES: string[] = [
  "Nguyễn Minh Anh",
  "Trần Quốc Huy",
  "Phạm Gia Hân",
  "Lê Khánh Vy",
  "Đỗ Tuấn Kiệt",
  "Vũ Mai Linh",
  "Hoàng Đức Anh",
  "Đinh Ngọc Hà",
  "Bùi Quang Minh",
  "Nguyễn Phương Chi",
  "Trần Hải Đăng",
  "Lê Bảo Trâm",
  "Phạm Minh Khôi",
  "Đặng Thùy Dương",
  "Vũ Nhật Nam",
  "Nguyễn Gia Bảo",
  "Trần Thu Trang",
  "Đỗ Hải Yến",
  "Lê Đức Huy",
  "Hoàng Khánh Linh",
  "Bùi Tiến Dũng",
  "Phan Mỹ Duyên",
  "Nguyễn Tuấn Đạt",
  "Trần Lan Phương",
  "Phạm Quốc Bảo",
  "Vũ Thanh Tùng",
  "Lê Hồng Nhung",
  "Đinh Gia Huy",
  "Nguyễn Hoài An",
  "Trần Minh Quân",
  "Đỗ Phương Anh",
  "Hoàng Việt Anh",
  "Bùi Khánh An",
  "Phan Trung Kiên",
  "Lê Thu Hà",
  "Nguyễn Trọng Nghĩa",
];

function slugifyName(fullName: string): string {
  const parts = fullName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .split(/\s+/);
  const last = parts[parts.length - 1] ?? "sv";
  const initials = parts
    .slice(0, -1)
    .map((p) => p[0] ?? "")
    .join("");
  return `${last}.${initials}`;
}

export const SYSTEM_REGISTERED_STUDENTS = MOCK_NAMES.map((fullName, i) => {
  const studentCode = String(20235101 + i);
  const email = `${slugifyName(fullName)}${studentCode.slice(2)}@sis.hust.edu.vn`;
  return { studentCode, fullName, email };
});

function generateMockStudents(
  prefix: string,
  count: number,
  mode: "WAITING" | "RUNNING" | "CLOSED",
  numQuestions = 6
): RoomRosterStudent[] {
  return Array.from({ length: count }, (_, i) => {
    const fullName = MOCK_NAMES[i % MOCK_NAMES.length];
    const studentCode = String(20235101 + i);
    const email = `${slugifyName(fullName)}${studentCode.slice(2)}@sis.hust.edu.vn`;

    if (mode === "WAITING") {
      return {
        id: `${prefix}-${i + 1}`,
        fullName,
        studentCode,
        email,
        online: false,
        savedAnswers: 0,
        extraMinutes: 0,
      };
    }

    if (mode === "RUNNING") {
      const online = i % 7 !== 3; // ~14% offline -> healthy room
      const savedAnswers = Math.min(numQuestions, 2 + ((i * 3) % (numQuestions - 1)));
      const extraMinutes = i % 11 === 0 ? 2 : 0;
      return {
        id: `${prefix}-${i + 1}`,
        fullName,
        studentCode,
        email,
        online,
        savedAnswers,
        extraMinutes,
      };
    }

    // CLOSED room with realistic varied scores & answers
    const pattern = i % 6;
    const correctCount =
      pattern === 0 ? numQuestions
      : pattern === 1 ? numQuestions - 1
      : pattern === 2 ? numQuestions - 1
      : pattern === 3 ? Math.max(1, numQuestions - 2)
      : pattern === 4 ? Math.max(1, numQuestions - 3)
      : Math.max(0, numQuestions - 4);
    const answeredCount = Math.min(numQuestions, Math.max(correctCount, numQuestions - (i % 2)));
    const score = Math.round((correctCount / numQuestions) * 1000) / 100;
    const durationMin = 12 + (i % 9);

    const sampleAnswers: Record<string, string> = {
      "q-1": correctCount >= 1 ? "o1a" : "o1b",
      "q-2": correctCount >= 2 ? "o2b" : "o2a",
      "q-3": correctCount >= 3 ? "62" : "64",
      "q-4": correctCount >= 4 ? "o4b" : "o4a",
      "q-5": correctCount >= 5 ? "o5a" : "o5b",
      "q-6": correctCount >= 6 ? "o6b" : "o6c",
    };

    return {
      id: `${prefix}-${i + 1}`,
      fullName,
      studentCode,
      email,
      online: false,
      savedAnswers: answeredCount,
      extraMinutes: 0,
      submission: {
        startedAt: "16/11/2026 · 13:30",
        submittedAt: `16/11/2026 · 13:${String(30 + durationMin).padStart(2, "0")}`,
        durationMin,
        answeredCount,
        correctCount,
        score,
        passed: score >= 5.0,
        answers: sampleAnswers,
        changeCount: 1 + (i % 5),
      },
    };
  });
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
  // EXAM bank (private, used for official exam rooms)
  {
    ...SAMPLE_EXAM_QUESTIONS[0],
    id: "bq-ex-1",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-2",
    topicId: "t-lpm-2-2",
    bank: "EXAM",
    hidden: false,
    usedInExam: true,
    correctRate: 88,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[1],
    id: "bq-ex-2",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-3",
    topicId: "t-lpm-3-2",
    bank: "EXAM",
    hidden: false,
    usedInExam: true,
    correctRate: 74,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[3],
    id: "bq-ex-3",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-4",
    topicId: "t-lpm-4-2",
    bank: "EXAM",
    hidden: false,
    usedInExam: true,
    correctRate: 81,
  },
  {
    id: "bq-ex-4",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "EASY",
    content: [{ type: "text", value: "Hàm hệ thống nào dùng để gắn một socket với địa chỉ IP và cổng cục bộ trên server?" }],
    options: [
      { id: "bqex4a", label: "A", content: [{ type: "text", value: "bind()" }] },
      { id: "bqex4b", label: "B", content: [{ type: "text", value: "connect()" }] },
      { id: "bqex4c", label: "C", content: [{ type: "text", value: "accept()" }] },
      { id: "bqex4d", label: "D", content: [{ type: "text", value: "shutdown()" }] },
    ],
    correctOptionId: "bqex4a",
    explanation: "Server gọi socket() -> bind() -> listen() -> accept() để nhận kết nối TCP đến cổng cố định.",
    hidden: false,
    usedInExam: true,
    correctRate: 95,
  },
  // Extra rich mock questions in t-lpm-1-1 (including 5-option & 6-option questions!)
  {
    id: "bq-ex-7",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "MEDIUM",
    content: [{ type: "text", value: "Trong 5 hàm socket sau trên TCP server POSIX, hàm nào tạo ra một file descriptor mới dành riêng cho client vừa kết nối?" }],
    options: [
      { id: "bqex7a", label: "A", content: [{ type: "text", value: "socket()" }] },
      { id: "bqex7b", label: "B", content: [{ type: "text", value: "bind()" }] },
      { id: "bqex7c", label: "C", content: [{ type: "text", value: "listen()" }] },
      { id: "bqex7d", label: "D", content: [{ type: "text", value: "accept()" }] },
      { id: "bqex7e", label: "E", content: [{ type: "text", value: "setsockopt()" }] },
    ],
    correctOptionId: "bqex7d",
    explanation: "accept() trả về connected socket fd mới cho từng client trong khi listening socket vẫn tiếp tục nhận kết nối mới.",
    hidden: false,
    usedInExam: false,
    correctRate: 84,
  },
  {
    id: "bq-ex-8",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "HARD",
    content: [{ type: "text", value: "Khi thiết kế server chịu tải 300 kết nối đồng thời, vì sao KHÔNG nên dùng số fd làm định danh lâu dài của người dùng? (6 phương án)" }],
    options: [
      { id: "bqex8a", label: "A", content: [{ type: "text", value: "Hệ điều hành có thể tái sử dụng số fd ngay sau khi close(fd)." }] },
      { id: "bqex8b", label: "B", content: [{ type: "text", value: "Số fd luôn lớn hơn 65535." }] },
      { id: "bqex8c", label: "C", content: [{ type: "text", value: "Số fd thay đổi sau mỗi lần gọi recv()." }] },
      { id: "bqex8d", label: "D", content: [{ type: "text", value: "epoll không hỗ trợ theo dõi số fd." }] },
      { id: "bqex8e", label: "E", content: [{ type: "text", value: "JSON không serialize được số nguyên nhỏ." }] },
      { id: "bqex8f", label: "F", content: [{ type: "text", value: "TCP tự mã hóa lại số fd mỗi 30 giây." }] },
    ],
    correctOptionId: "bqex8a",
    explanation: "Sau khi đóng kết nối, kernel cấp lại cùng số fd cho client mới nên cần connId tự tăng riêng biệt.",
    hidden: false,
    usedInExam: true,
    correctRate: 76,
  },
  {
    id: "bq-ex-9",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "EASY",
    content: [{ type: "text", value: "Cờ nào khi gọi `send()` giúp server Linux tránh bị tắt đột ngột bởi tín hiệu `SIGPIPE` khi client ngắt ngang?" }],
    options: [
      { id: "bqex9a", label: "A", content: [{ type: "text", value: "MSG_NOSIGNAL" }] },
      { id: "bqex9b", label: "B", content: [{ type: "text", value: "MSG_PEEK" }] },
      { id: "bqex9c", label: "C", content: [{ type: "text", value: "MSG_OOB" }] },
      { id: "bqex9d", label: "D", content: [{ type: "text", value: "MSG_DONTROUTE" }] },
    ],
    correctOptionId: "bqex9a",
    explanation: "MSG_NOSIGNAL khiến send() trả về -1 với errno = EPIPE thay vì bắn tín hiệu SIGPIPE giết tiến trình.",
    hidden: false,
    usedInExam: false,
    correctRate: 89,
  },
  {
    id: "bq-ex-10",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "MEDIUM",
    content: [{ type: "text", value: "Trong socket non-blocking, giá trị trả về `recv() == 0` biểu thị điều gì?" }],
    options: [
      { id: "bqex10a", label: "A", content: [{ type: "text", value: "Đầu bên kia đã đóng kết nối một cách bình thường (FIN / EOF)." }] },
      { id: "bqex10b", label: "B", content: [{ type: "text", value: "Tạm thời chưa có dữ liệu, cần thử lại sau (EAGAIN)." }] },
      { id: "bqex10c", label: "C", content: [{ type: "text", value: "Bộ đệm nhận của kernel bị đầy." }] },
      { id: "bqex10d", label: "D", content: [{ type: "text", value: "Gói tin bị lỗi checksum." }] },
      { id: "bqex10e", label: "E", content: [{ type: "text", value: "Timeout 30 giây đã hết." }] },
    ],
    correctOptionId: "bqex10a",
    explanation: "recv() == 0 nghĩa là EOF (peer gửi FIN); trường hợp chưa có dữ liệu sẽ trả -1 và errno == EAGAIN / EWOULDBLOCK.",
    hidden: false,
    usedInExam: false,
    correctRate: 82,
  },
  {
    id: "bq-ex-11",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "EASY",
    content: [{ type: "text", value: "Tùy chọn socket nào cho phép server khởi động lại và bind ngay vào cổng vừa đóng (TIME_WAIT)?" }],
    options: [
      { id: "bqex11a", label: "A", content: [{ type: "text", value: "SO_REUSEADDR" }] },
      { id: "bqex11b", label: "B", content: [{ type: "text", value: "SO_KEEPALIVE" }] },
      { id: "bqex11c", label: "C", content: [{ type: "text", value: "TCP_NODELAY" }] },
      { id: "bqex11d", label: "D", content: [{ type: "text", value: "SO_LINGER" }] },
    ],
    correctOptionId: "bqex11a",
    hidden: false,
    usedInExam: false,
    correctRate: 93,
  },
  {
    id: "bq-ex-12",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "number",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "MEDIUM",
    content: [{ type: "text", value: "Theo cấu hình keepalive: `TCP_KEEPIDLE = 10s`, `TCP_KEEPINTVL = 5s`, `TCP_KEEPCNT = 3`. Tổng thời gian tối thiểu trước khi kernel coi kết nối im lặng đã chết là bao nhiêu giây?" }],
    unit: "giây",
    correctNumber: 25,
    explanation: "10 giây chờ ban đầu + 3 lần dò × 5 giây = 25 giây.",
    hidden: false,
    usedInExam: false,
    correctRate: 68,
  },
  {
    id: "bq-ex-13",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-1",
    bank: "EXAM",
    kind: "choice",
    topic: "1. Khái niệm socket và mô hình client-server",
    level: "HARD",
    content: [{ type: "text", value: "Khi đọc số nguyên `length` 4 byte từ mạng TCP (big-endian / network byte order), cách làm nào an toàn nhất trên C?" }],
    options: [
      { id: "bqex13a", label: "A", content: [{ type: "text", value: "Ghép từng byte bằng dịch bit: `(b[0]<<24)|(b[1]<<16)|(b[2]<<8)|b[3]`." }] },
      { id: "bqex13b", label: "B", content: [{ type: "text", value: "Ép kiểu trực tiếp `*(uint32_t*)buf`." }] },
      { id: "bqex13c", label: "C", content: [{ type: "text", value: "Dùng `atoi()` để đọc 4 byte nhị phân." }] },
      { id: "bqex13d", label: "D", content: [{ type: "text", value: "Giả định mọi CPU đều là big-endian." }] },
    ],
    correctOptionId: "bqex13a",
    explanation: "Đọc từng byte tránh lỗi undefined behavior do misaligned access và độc lập hoàn toàn với endianness của CPU.",
    hidden: false,
    usedInExam: false,
    correctRate: 79,
  },
  // PRACTICE bank (public to students in Luyện tập tab)
  {
    ...SAMPLE_EXAM_QUESTIONS[5],
    id: "bq-pr-1",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-4",
    topicId: "t-lpm-4-1",
    bank: "PRACTICE",
    hidden: false,
    usedInExam: false,
    correctRate: 92,
  },
  {
    id: "bq-pr-2",
    subjectId: "subj-lpm",
    chapterId: "ch-lpm-1",
    topicId: "t-lpm-1-2",
    bank: "PRACTICE",
    kind: "choice",
    topic: "2. TCP socket vs UDP socket",
    level: "MEDIUM",
    content: [{ type: "text", value: "Tùy chọn `TCP_NODELAY` trên socket TCP có tác dụng gì trong hệ thống thi trực tuyến?" }],
    options: [
      { id: "bqpr2a", label: "A", content: [{ type: "text", value: "Tắt thuật toán Nagle để gửi ngay các gói ACK/câu trả lời nhỏ mà không chờ gom gói." }] },
      { id: "bqpr2b", label: "B", content: [{ type: "text", value: "Tăng kích thước cửa sổ nhận lên tối đa 64 MB." }] },
      { id: "bqpr2c", label: "C", content: [{ type: "text", value: "Tự động mã hóa TLS 1.3 trên kernel." }] },
      { id: "bqpr2d", label: "D", content: [{ type: "text", value: "Biến kết nối TCP thành kết nối không trạng thái như UDP." }] },
    ],
    correctOptionId: "bqpr2a",
    explanation: "Tắt Nagle giúp các gói tin nhỏ khoảng ~100 byte đi ngay không bị trễ 40-200ms.",
    hidden: false,
    usedInExam: false,
    correctRate: 79,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[2],
    id: "bq-ex-5",
    subjectId: "subj-mmt",
    chapterId: "ch-mmt-4",
    topicId: "t-mmt-4-1",
    bank: "EXAM",
    hidden: false,
    usedInExam: true,
    correctRate: 71,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[2],
    id: "bq-pr-3",
    subjectId: "subj-mmt",
    chapterId: "ch-mmt-4",
    topicId: "t-mmt-4-1",
    bank: "PRACTICE",
    hidden: false,
    usedInExam: false,
    correctRate: 78,
  },
  {
    ...SAMPLE_EXAM_QUESTIONS[4],
    id: "bq-ex-6",
    subjectId: "subj-attt",
    chapterId: "ch-attt-2",
    topicId: "t-attt-2-1",
    bank: "EXAM",
    hidden: false,
    usedInExam: true,
    correctRate: 64,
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
    students: generateMockStudents("stc", 34, "CLOSED", 6),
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
    students: generateMockStudents("str", 36, "RUNNING", 6),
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
    students: generateMockStudents("stw", 32, "WAITING", 10),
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

const ROOMS_STORAGE_KEY = "chii-teacher-rooms-v3";
const SUBJECTS_STORAGE_KEY = "chii-teacher-subjects-v3";
const QUESTIONS_STORAGE_KEY = "chii-teacher-questions-v3";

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
  questions: BankQuestion[],
  bank?: QuestionBankKind
): { total: number; byLevel: Record<DifficultyLevel, number> } {
  const list = questions.filter(
    (q) => q.subjectId === subjectId && !q.hidden && (!bank || q.bank === bank)
  );
  return {
    total: list.length,
    byLevel: {
      EASY: list.filter((q) => q.level === "EASY").length,
      MEDIUM: list.filter((q) => q.level === "MEDIUM").length,
      HARD: list.filter((q) => q.level === "HARD").length,
    },
  };
}

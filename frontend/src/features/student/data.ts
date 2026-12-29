export type RoomStatus = "OPEN" | "UPCOMING" | "ENDED" | "DONE";
export type DifficultyLevel = "EASY" | "MEDIUM" | "HARD";

export type QuestionBlock =
  | { type: "text"; value: string }
  | { type: "code"; lang: string; value: string }
  | { type: "image"; alt: string; url: string; width: number; height: number };

export type QuestionOption = {
  id: string;
  label: string;
  content: QuestionBlock[];
};

export type ExamQuestion = {
  id: string;
  kind: "choice" | "number";
  questionType?: "SINGLE_CHOICE" | "MULTIPLE_CHOICE";
  topic: string;
  level: DifficultyLevel;
  content: QuestionBlock[];
  options?: QuestionOption[];
  unit?: string;
  correctOptionId?: string;
  correctNumber?: number;
  explanation?: string;
};

export type StudentRoomAttempt = {
  attemptId: string;
  startedAt: string;
  submittedAt: string;
  durationUsedMin: number;
  answeredCount: number;
  correctCount: number;
  totalQuestions: number;
  score: number;
  passed: boolean;
  released: boolean;
};

export type StudentRoom = {
  id: string;
  code: string;
  name: string;
  subject: string;
  teacher: string;
  status: RoomStatus;
  durationMin: number;
  numQuestions: number;
  participants: number;
  maxParticipants: number;
  openAt: string;
  openAtTs: number;
  closeAt: string;
  resultPolicy: "IMMEDIATE" | "AFTER_ROOM_CLOSE";
  passScore: number;
  accent: "pink" | "blue" | "yellow" | "lavender" | "mint";
  attempt?: StudentRoomAttempt;
};

export type PracticeAttemptSummary = {
  id: string;
  topicTitle: string;
  createdAt: string;
  createdAtTs: number;
  level: DifficultyLevel | "ALL";
  totalQuestions: number;
  correctCount: number;
  score: number;
  durationSec: number;
};

export type PracticeChapterTopic = {
  id: string;
  title: string;
  questionCount: number;
};

export type PracticeChapter = {
  id: string;
  title: string;
  topics: PracticeChapterTopic[];
};

export type PracticeSubject = {
  id: string;
  name: string;
  shortDesc: string;
  accent: "pink" | "blue" | "yellow" | "lavender" | "mint";
  totalQuestions: number;
  availableByLevel: Record<DifficultyLevel, number>;
  chapters: PracticeChapter[];
  topics: { name: string; mastery: number }[];
  recentAttempts: PracticeAttemptSummary[];
};

export const CURRENT_STUDENT = {
  id: "sv-20235101",
  fullName: "Nguyễn Minh Anh",
  shortName: "Minh Anh",
  studentCode: "20235101",
  username: "minhanh2023",
  email: "anh.nm235101@sis.hust.edu.vn",
  role: "Sinh viên",
  avatarMood: "happy" as const,
};

function ts(year: number, month: number, day: number, hour = 8, minute = 0) {
  return new Date(year, month - 1, day, hour, minute).getTime();
}

export const STUDENT_ROOMS: StudentRoom[] = [
  {
    id: "room-mmt-01",
    code: "MMT-01",
    name: "Kiểm tra chương 1: Tổng quan mạng",
    subject: "Mạng máy tính",
    teacher: "ThS. Trần Lan Anh",
    status: "DONE",
    durationMin: 20,
    numQuestions: 15,
    participants: 44,
    maxParticipants: 50,
    openAt: "05/10/2026 · 08:00",
    openAtTs: ts(2026, 10, 5, 8, 0),
    closeAt: "05/10/2026 · 09:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "blue",
    attempt: { attemptId: "att-mmt-01", startedAt: "05/10/2026 · 08:00", submittedAt: "05/10/2026 · 08:18", durationUsedMin: 18, answeredCount: 14, correctCount: 13, totalQuestions: 15, score: 8.67, passed: true, released: true },
  },
  {
    id: "room-lpm-01",
    code: "LPM-01",
    name: "Quiz 1: Socket TCP cơ bản",
    subject: "Lập trình mạng",
    teacher: "TS. Nguyễn Minh Tuấn",
    status: "DONE",
    durationMin: 15,
    numQuestions: 10,
    participants: 48,
    maxParticipants: 50,
    openAt: "12/10/2026 · 14:00",
    openAtTs: ts(2026, 10, 12, 14, 0),
    closeAt: "12/10/2026 · 14:45",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "pink",
    attempt: { attemptId: "att-lpm-01", startedAt: "12/10/2026 · 14:00", submittedAt: "12/10/2026 · 14:12", durationUsedMin: 12, answeredCount: 10, correctCount: 9, totalQuestions: 10, score: 9.0, passed: true, released: false },
  },
  {
    id: "room-hdh-01",
    code: "HDH-01",
    name: "Kiểm tra nhanh: Tiến trình & Luồng",
    subject: "Hệ điều hành",
    teacher: "ThS. Lê Hoàng Nam",
    status: "ENDED",
    durationMin: 25,
    numQuestions: 20,
    participants: 46,
    maxParticipants: 50,
    openAt: "19/10/2026 · 09:30",
    openAtTs: ts(2026, 10, 19, 9, 30),
    closeAt: "19/10/2026 · 10:30",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "yellow",
  },
  {
    id: "room-csdl-01",
    code: "DB-01",
    name: "Kiểm tra chuẩn hóa & Khóa ngoại",
    subject: "Cơ sở dữ liệu",
    teacher: "TS. Phạm Đức Hùng",
    status: "DONE",
    durationMin: 30,
    numQuestions: 20,
    participants: 42,
    maxParticipants: 50,
    openAt: "25/10/2026 · 15:00",
    openAtTs: ts(2026, 10, 25, 15, 0),
    closeAt: "25/10/2026 · 16:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "mint",
    attempt: { attemptId: "att-csdl-01", startedAt: "25/10/2026 · 15:00", submittedAt: "25/10/2026 · 15:24", durationUsedMin: 24, answeredCount: 19, correctCount: 16, totalQuestions: 20, score: 8.0, passed: true, released: true },
  },
  {
    id: "room-attt-01",
    code: "SEC-01",
    name: "Mã hóa đối xứng & Hàm băm",
    subject: "An toàn thông tin",
    teacher: "ThS. Vũ Mai Hương",
    status: "ENDED",
    durationMin: 30,
    numQuestions: 15,
    participants: 50,
    maxParticipants: 50,
    openAt: "02/11/2026 · 08:00",
    openAtTs: ts(2026, 11, 2, 8, 0),
    closeAt: "02/11/2026 · 09:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "lavender",
  },
  {
    id: "room-mmt-02",
    code: "MMT-02",
    name: "Kiểm tra chia địa chỉ IP & CIDR",
    subject: "Mạng máy tính",
    teacher: "ThS. Trần Lan Anh",
    status: "DONE",
    durationMin: 35,
    numQuestions: 25,
    participants: 47,
    maxParticipants: 50,
    openAt: "09/11/2026 · 10:00",
    openAtTs: ts(2026, 11, 9, 10, 0),
    closeAt: "09/11/2026 · 11:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "blue",
    attempt: { attemptId: "att-mmt-02", startedAt: "09/11/2026 · 10:00", submittedAt: "09/11/2026 · 10:31", durationUsedMin: 31, answeredCount: 25, correctCount: 22, totalQuestions: 25, score: 8.8, passed: true, released: true },
  },
  {
    id: "room-lpm-02",
    code: "LPM-02",
    name: "Quiz 2: Framing luồng byte TCP",
    subject: "Lập trình mạng",
    teacher: "TS. Nguyễn Minh Tuấn",
    status: "DONE",
    durationMin: 20,
    numQuestions: 15,
    participants: 49,
    maxParticipants: 50,
    openAt: "16/11/2026 · 13:30",
    openAtTs: ts(2026, 11, 16, 13, 30),
    closeAt: "16/11/2026 · 14:15",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "pink",
    attempt: { attemptId: "att-lpm-02", startedAt: "16/11/2026 · 13:30", submittedAt: "16/11/2026 · 13:47", durationUsedMin: 17, answeredCount: 14, correctCount: 12, totalQuestions: 15, score: 8.0, passed: true, released: true },
  },
  {
    id: "room-hdh-02",
    code: "HDH-02",
    name: "Đồng bộ hóa, Mutex & Deadlock",
    subject: "Hệ điều hành",
    teacher: "ThS. Lê Hoàng Nam",
    status: "ENDED",
    durationMin: 40,
    numQuestions: 25,
    participants: 41,
    maxParticipants: 50,
    openAt: "23/11/2026 · 08:30",
    openAtTs: ts(2026, 11, 23, 8, 30),
    closeAt: "23/11/2026 · 09:30",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "yellow",
  },
  {
    id: "room-csdl-kt",
    code: "DB-KT02",
    name: "Kiểm tra SQL & Transaction ACID",
    subject: "Cơ sở dữ liệu",
    teacher: "TS. Phạm Đức Hùng",
    status: "DONE",
    durationMin: 35,
    numQuestions: 20,
    participants: 45,
    maxParticipants: 50,
    openAt: "30/11/2026 · 14:00",
    openAtTs: ts(2026, 11, 30, 14, 0),
    closeAt: "30/11/2026 · 15:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "mint",
    attempt: { attemptId: "att-csdl-02", startedAt: "30/11/2026 · 14:00", submittedAt: "30/11/2026 · 14:29", durationUsedMin: 29, answeredCount: 20, correctCount: 17, totalQuestions: 20, score: 8.5, passed: true, released: true },
  },
  {
    id: "room-attt-02",
    code: "SEC-02",
    name: "TLS 1.3 & Bảo mật đường truyền",
    subject: "An toàn thông tin",
    teacher: "ThS. Vũ Mai Hương",
    status: "ENDED",
    durationMin: 30,
    numQuestions: 20,
    participants: 43,
    maxParticipants: 50,
    openAt: "07/12/2026 · 09:00",
    openAtTs: ts(2026, 12, 7, 9, 0),
    closeAt: "07/12/2026 · 10:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "lavender",
  },
  {
    id: "room-lpm-03",
    code: "LPM-03",
    name: "Quiz 3: I/O Multiplexing & epoll",
    subject: "Lập trình mạng",
    teacher: "TS. Nguyễn Minh Tuấn",
    status: "ENDED",
    durationMin: 25,
    numQuestions: 15,
    participants: 50,
    maxParticipants: 50,
    openAt: "12/12/2026 · 15:00",
    openAtTs: ts(2026, 12, 12, 15, 0),
    closeAt: "12/12/2026 · 16:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "pink",
  },
  {
    id: "room-mmt-03",
    code: "MMT-03",
    name: "Kiểm soát tắc nghẽn & Luồng TCP",
    subject: "Mạng máy tính",
    teacher: "ThS. Trần Lan Anh",
    status: "ENDED",
    durationMin: 30,
    numQuestions: 20,
    participants: 45,
    maxParticipants: 50,
    openAt: "16/12/2026 · 08:00",
    openAtTs: ts(2026, 12, 16, 8, 0),
    closeAt: "16/12/2026 · 09:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "blue",
  },
  {
    id: "room-csdl-03",
    code: "DB-03",
    name: "Đánh chỉ mục (Index) & Tối ưu truy vấn",
    subject: "Cơ sở dữ liệu",
    teacher: "TS. Phạm Đức Hùng",
    status: "DONE",
    durationMin: 30,
    numQuestions: 20,
    participants: 39,
    maxParticipants: 50,
    openAt: "20/12/2026 · 10:00",
    openAtTs: ts(2026, 12, 20, 10, 0),
    closeAt: "20/12/2026 · 11:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "mint",
    attempt: { attemptId: "att-csdl-03", startedAt: "20/12/2026 · 10:00", submittedAt: "20/12/2026 · 10:22", durationUsedMin: 22, answeredCount: 20, correctCount: 18, totalQuestions: 20, score: 9.0, passed: true, released: true },
  },
  {
    id: "room-hdh-open",
    code: "HDH-LIVE",
    name: "Kiểm tra nhanh: Thread & Đồng bộ hóa",
    subject: "Hệ điều hành",
    teacher: "ThS. Lê Hoàng Nam",
    status: "OPEN",
    durationMin: 25,
    numQuestions: 6,
    participants: 31,
    maxParticipants: 50,
    openAt: "27/12/2026 · 19:00",
    openAtTs: ts(2026, 12, 27, 19, 0),
    closeAt: "28/12/2026 · 23:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "yellow",
  },
  {
    id: "room-mmt-th",
    code: "MMT-LAB3",
    name: "Kiểm tra thực hành Socket & TCP",
    subject: "Mạng máy tính",
    teacher: "ThS. Trần Lan Anh",
    status: "OPEN",
    durationMin: 30,
    numQuestions: 6,
    participants: 47,
    maxParticipants: 50,
    openAt: "27/12/2026 · 20:00",
    openAtTs: ts(2026, 12, 27, 20, 0),
    closeAt: "28/12/2026 · 22:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "blue",
  },
  {
    id: "room-csdl-open",
    code: "DB-LIVE",
    name: "Thực hành Transaction & Locking",
    subject: "Cơ sở dữ liệu",
    teacher: "TS. Phạm Đức Hùng",
    status: "OPEN",
    durationMin: 35,
    numQuestions: 6,
    participants: 40,
    maxParticipants: 50,
    openAt: "27/12/2026 · 21:00",
    openAtTs: ts(2026, 12, 27, 21, 0),
    closeAt: "28/12/2026 · 23:30",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "mint",
  },
  {
    id: "room-attt-open",
    code: "SEC-LIVE",
    name: "Kiểm tra TLS 1.3 & Bảo mật phiên",
    subject: "An toàn thông tin",
    teacher: "ThS. Vũ Mai Hương",
    status: "OPEN",
    durationMin: 20,
    numQuestions: 6,
    participants: 26,
    maxParticipants: 50,
    openAt: "27/12/2026 · 21:45",
    openAtTs: ts(2026, 12, 27, 21, 45),
    closeAt: "28/12/2026 · 23:59",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "lavender",
  },
  {
    id: "room-lpm-gk",
    code: "LPM-GK01",
    name: "Giữa kỳ Lập trình mạng",
    subject: "Lập trình mạng",
    teacher: "TS. Nguyễn Minh Tuấn",
    status: "OPEN",
    durationMin: 45,
    numQuestions: 6,
    participants: 38,
    maxParticipants: 50,
    openAt: "27/12/2026 · 22:30",
    openAtTs: ts(2026, 12, 27, 22, 30),
    closeAt: "28/12/2026 · 00:30",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "pink",
  },
  {
    id: "room-hdh-c3",
    code: "HDH-Q03",
    name: "Ôn tập File Descriptor & epoll",
    subject: "Hệ điều hành",
    teacher: "ThS. Lê Hoàng Nam",
    status: "UPCOMING",
    durationMin: 40,
    numQuestions: 25,
    participants: 29,
    maxParticipants: 50,
    openAt: "29/12/2026 · 09:00",
    openAtTs: ts(2026, 12, 29, 9, 0),
    closeAt: "29/12/2026 · 10:30",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "yellow",
  },
  {
    id: "room-attt-03",
    code: "SEC-03",
    name: "Kiểm tra CSRF, XSS & Quản lý phiên",
    subject: "An toàn thông tin",
    teacher: "ThS. Vũ Mai Hương",
    status: "UPCOMING",
    durationMin: 30,
    numQuestions: 20,
    participants: 34,
    maxParticipants: 50,
    openAt: "02/01/2027 · 14:00",
    openAtTs: ts(2027, 1, 2, 14, 0),
    closeAt: "02/01/2027 · 15:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "lavender",
  },
  {
    id: "room-lpm-ck",
    code: "LPM-CK",
    name: "Thi thử cuối kỳ Lập trình mạng",
    subject: "Lập trình mạng",
    teacher: "TS. Nguyễn Minh Tuấn",
    status: "UPCOMING",
    durationMin: 60,
    numQuestions: 40,
    participants: 50,
    maxParticipants: 50,
    openAt: "06/01/2027 · 08:00",
    openAtTs: ts(2027, 1, 6, 8, 0),
    closeAt: "06/01/2027 · 10:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "pink",
  },
  {
    id: "room-csdl-ck",
    code: "DB-CK",
    name: "Thi thử cuối kỳ Cơ sở dữ liệu",
    subject: "Cơ sở dữ liệu",
    teacher: "TS. Phạm Đức Hùng",
    status: "UPCOMING",
    durationMin: 50,
    numQuestions: 35,
    participants: 41,
    maxParticipants: 50,
    openAt: "09/01/2027 · 13:30",
    openAtTs: ts(2027, 1, 9, 13, 30),
    closeAt: "09/01/2027 · 15:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "mint",
  },
  {
    id: "room-mmt-ck",
    code: "MMT-CK",
    name: "Thi thử cuối kỳ Mạng máy tính",
    subject: "Mạng máy tính",
    teacher: "ThS. Trần Lan Anh",
    status: "UPCOMING",
    durationMin: 60,
    numQuestions: 40,
    participants: 48,
    maxParticipants: 50,
    openAt: "12/01/2027 · 09:00",
    openAtTs: ts(2027, 1, 12, 9, 0),
    closeAt: "12/01/2027 · 10:30",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "blue",
  },
  {
    id: "room-hdh-ck",
    code: "HDH-CK",
    name: "Thi thử cuối kỳ Hệ điều hành",
    subject: "Hệ điều hành",
    teacher: "ThS. Lê Hoàng Nam",
    status: "UPCOMING",
    durationMin: 50,
    numQuestions: 35,
    participants: 32,
    maxParticipants: 50,
    openAt: "15/01/2027 · 14:30",
    openAtTs: ts(2027, 1, 15, 14, 30),
    closeAt: "15/01/2027 · 16:00",
    resultPolicy: "IMMEDIATE",
    passScore: 5.0,
    accent: "yellow",
  },
  {
    id: "room-attt-ck",
    code: "SEC-CK",
    name: "Thi thử cuối kỳ An toàn thông tin",
    subject: "An toàn thông tin",
    teacher: "ThS. Vũ Mai Hương",
    status: "UPCOMING",
    durationMin: 45,
    numQuestions: 30,
    participants: 36,
    maxParticipants: 50,
    openAt: "18/01/2027 · 08:30",
    openAtTs: ts(2027, 1, 18, 8, 30),
    closeAt: "18/01/2027 · 10:00",
    resultPolicy: "AFTER_ROOM_CLOSE",
    passScore: 5.0,
    accent: "lavender",
  },
];

export const PRACTICE_SUBJECTS: PracticeSubject[] = [
  {
    id: "subj-lpm",
    name: "Lập trình mạng",
    shortDesc: "TCP socket, framing, epoll, SSE và xử lý non-blocking.",
    accent: "pink",
    totalQuestions: 120,
    availableByLevel: { EASY: 45, MEDIUM: 50, HARD: 25 },
    chapters: [
      {
        id: "ch-lpm-1",
        title: "Chương 1: Tổng quan về Socket & Giao tiếp mạng",
        topics: [
          { id: "t-lpm-1-1", title: "1. Khái niệm socket và mô hình client-server", questionCount: 15 },
          { id: "t-lpm-1-2", title: "2. TCP socket vs UDP socket", questionCount: 18 },
          { id: "t-lpm-1-3", title: "3. Vòng đời kết nối & xử lý lỗi socket", questionCount: 12 },
        ],
      },
      {
        id: "ch-lpm-2",
        title: "Chương 2: Framing luồng byte & Giao thức ứng dụng",
        topics: [
          { id: "t-lpm-2-1", title: "1. Vấn đề tách gói và dính gói trên TCP", questionCount: 16 },
          { id: "t-lpm-2-2", title: "2. Length-prefix framing và header nhị phân", questionCount: 14 },
        ],
      },
      {
        id: "ch-lpm-3",
        title: "Chương 3: I/O Multiplexing & Non-blocking",
        topics: [
          { id: "t-lpm-3-1", title: "1. So sánh đa luồng với poll / epoll", questionCount: 15 },
          { id: "t-lpm-3-2", title: "2. Hàng đợi ghi & quản lý EPOLLOUT", questionCount: 12 },
        ],
      },
      {
        id: "ch-lpm-4",
        title: "Chương 4: HTTP/1.1, SSE & Đồng bộ thời gian",
        topics: [
          { id: "t-lpm-4-1", title: "1. Đẩy sự kiện thời gian thực với SSE", questionCount: 10 },
          { id: "t-lpm-4-2", title: "2. Đồng bộ đồng hồ server & chống gian lận", questionCount: 8 },
        ],
      },
    ],
    topics: [
      { name: "TCP / UDP Socket", mastery: 86 },
      { name: "Framing luồng byte", mastery: 78 },
      { name: "I/O Multiplexing (epoll)", mastery: 72 },
      { name: "HTTP/1.1 & SSE", mastery: 84 },
    ],
    recentAttempts: [
      { id: "pr-lpm-1", topicTitle: "2. Length-prefix framing và header nhị phân", createdAt: "26/12/2026 · 21:15", createdAtTs: ts(2026, 12, 26, 21, 15), level: "MEDIUM", totalQuestions: 6, correctCount: 5, score: 8.33, durationSec: 210 },
      { id: "pr-lpm-2", topicTitle: "1. Khái niệm socket và mô hình client-server", createdAt: "23/12/2026 · 19:40", createdAtTs: ts(2026, 12, 23, 19, 40), level: "EASY", totalQuestions: 6, correctCount: 6, score: 10.0, durationSec: 145 },
    ],
  },
  {
    id: "subj-mmt",
    name: "Mạng máy tính",
    shortDesc: "Subnetting, định tuyến IP, tầng giao vận và HTTP.",
    accent: "blue",
    totalQuestions: 95,
    availableByLevel: { EASY: 35, MEDIUM: 40, HARD: 20 },
    chapters: [
      {
        id: "ch-mmt-1",
        title: "Chương 1: Tổng quan về mạng máy tính và truyền thông",
        topics: [
          { id: "t-mmt-1-1", title: "1. Khái niệm cơ bản về mạng máy tính", questionCount: 12 },
          { id: "t-mmt-1-2", title: "2. Chuyển mạch gói và chuyển mạch kênh", questionCount: 10 },
          { id: "t-mmt-1-3", title: "3. Kiến trúc phân tầng", questionCount: 10 },
        ],
      },
      {
        id: "ch-mmt-2",
        title: "Chương 2: Tầng vật lý",
        topics: [
          { id: "t-mmt-2-1", title: "1. Tín hiệu và băng thông", questionCount: 10 },
        ],
      },
      {
        id: "ch-mmt-3",
        title: "Chương 3: Tầng liên kết dữ liệu",
        topics: [
          { id: "t-mmt-3-1", title: "1. Phát hiện lỗi CRC & Ethernet", questionCount: 12 },
        ],
      },
      {
        id: "ch-mmt-4",
        title: "Chương 4: Tầng liên mạng",
        topics: [
          { id: "t-mmt-4-1", title: "1. Chia địa chỉ IP / CIDR", questionCount: 15 },
          { id: "t-mmt-4-2", title: "2. Định tuyến gói tin", questionCount: 10 },
        ],
      },
      {
        id: "ch-mmt-5",
        title: "Chương 5: Tầng giao vận",
        topics: [
          { id: "t-mmt-5-1", title: "1. Kiểm soát luồng & tắc nghẽn TCP", questionCount: 16 },
        ],
      },
    ],
    topics: [
      { name: "Chia địa chỉ IP / CIDR", mastery: 90 },
      { name: "Kiểm soát tắc nghẽn TCP", mastery: 68 },
      { name: "DNS & HTTP", mastery: 82 },
    ],
    recentAttempts: [
      { id: "pr-mmt-1", topicTitle: "1. Chia địa chỉ IP / CIDR", createdAt: "25/12/2026 · 16:05", createdAtTs: ts(2026, 12, 25, 16, 5), level: "HARD", totalQuestions: 6, correctCount: 4, score: 6.67, durationSec: 320 },
    ],
  },
  {
    id: "subj-hdh",
    name: "Hệ điều hành",
    shortDesc: "Tiến trình, luồng, đồng bộ hóa và quản lý bộ nhớ.",
    accent: "yellow",
    totalQuestions: 88,
    availableByLevel: { EASY: 30, MEDIUM: 38, HARD: 20 },
    chapters: [
      {
        id: "ch-hdh-1",
        title: "Chương 1: Tiến trình và luồng",
        topics: [
          { id: "t-hdh-1-1", title: "1. Process vs Thread", questionCount: 18 },
          { id: "t-hdh-1-2", title: "2. Lập lịch CPU", questionCount: 16 },
        ],
      },
      {
        id: "ch-hdh-2",
        title: "Chương 2: Đồng bộ hóa & Deadlock",
        topics: [
          { id: "t-hdh-2-1", title: "1. Mutex, Semaphore & Race condition", questionCount: 20 },
          { id: "t-hdh-2-2", title: "2. Phòng tránh và phát hiện Deadlock", questionCount: 16 },
        ],
      },
      {
        id: "ch-hdh-3",
        title: "Chương 3: Hệ thống tệp & File Descriptor",
        topics: [
          { id: "t-hdh-3-1", title: "1. Quản lý File Descriptor trong Linux", questionCount: 18 },
        ],
      },
    ],
    topics: [
      { name: "Thread & Concurrency", mastery: 74 },
      { name: "Deadlock & Mutex", mastery: 65 },
      { name: "File Descriptor", mastery: 88 },
    ],
    recentAttempts: [
      { id: "pr-hdh-1", topicTitle: "1. Mutex, Semaphore & Race condition", createdAt: "21/12/2026 · 10:20", createdAtTs: ts(2026, 12, 21, 10, 20), level: "MEDIUM", totalQuestions: 6, correctCount: 5, score: 8.33, durationSec: 255 },
    ],
  },
  {
    id: "subj-csdl",
    name: "Cơ sở dữ liệu",
    shortDesc: "SQL nâng cao, index, khóa ngoại và transaction ACID.",
    accent: "mint",
    totalQuestions: 110,
    availableByLevel: { EASY: 42, MEDIUM: 46, HARD: 22 },
    chapters: [
      {
        id: "ch-csdl-1",
        title: "Chương 1: Mô hình quan hệ & SQL",
        topics: [
          { id: "t-csdl-1-1", title: "1. Khóa chính, khóa ngoại & ràng buộc UNIQUE", questionCount: 25 },
          { id: "t-csdl-1-2", title: "2. JOIN, Group By và truy vấn con", questionCount: 25 },
        ],
      },
      {
        id: "ch-csdl-2",
        title: "Chương 2: Transaction & Tối ưu hóa",
        topics: [
          { id: "t-csdl-2-1", title: "1. Tính chất ACID và mức cô lập", questionCount: 30 },
          { id: "t-csdl-2-2", title: "2. Index và tối ưu truy vấn", questionCount: 30 },
        ],
      },
    ],
    topics: [
      { name: "Truy vấn SQL", mastery: 92 },
      { name: "Transaction & Lock", mastery: 80 },
      { name: "Chuẩn hóa & Ràng buộc", mastery: 85 },
    ],
    recentAttempts: [
      { id: "pr-csdl-1", topicTitle: "1. Khóa chính, khóa ngoại & ràng buộc UNIQUE", createdAt: "20/12/2026 · 09:10", createdAtTs: ts(2026, 12, 20, 9, 10), level: "EASY", totalQuestions: 6, correctCount: 6, score: 10.0, durationSec: 130 },
    ],
  },
  {
    id: "subj-attt",
    name: "An toàn thông tin",
    shortDesc: "TLS 1.3, bcrypt, AES-GCM, HMAC và phòng chống CSRF/XSS.",
    accent: "lavender",
    totalQuestions: 76,
    availableByLevel: { EASY: 28, MEDIUM: 30, HARD: 18 },
    chapters: [
      {
        id: "ch-attt-1",
        title: "Chương 1: Mật mã học ứng dụng",
        topics: [
          { id: "t-attt-1-1", title: "1. Mã hóa AES-256-GCM và HMAC", questionCount: 26 },
          { id: "t-attt-1-2", title: "2. Băm mật khẩu an toàn với bcrypt", questionCount: 20 },
        ],
      },
      {
        id: "ch-attt-2",
        title: "Chương 2: Bảo mật ứng dụng web & phiên",
        topics: [
          { id: "t-attt-2-1", title: "1. TLS 1.3 & Cookie HttpOnly/SameSite", questionCount: 16 },
          { id: "t-attt-2-2", title: "2. Phòng chống CSRF & XSS", questionCount: 14 },
        ],
      },
    ],
    topics: [
      { name: "Mã hóa đối xứng & HMAC", mastery: 76 },
      { name: "Xác thực & Phiên", mastery: 83 },
      { name: "TLS 1.3", mastery: 70 },
    ],
    recentAttempts: [],
  },
];

export const SAMPLE_EXAM_QUESTIONS: ExamQuestion[] = [
  {
    id: "q-1",
    kind: "choice",
    topic: "Framing luồng byte",
    level: "EASY",
    content: [
      {
        type: "text",
        value: "Vì sao giao thức chạy trên TCP bắt buộc phải tự định nghĩa frame (ví dụ `[4 byte length][type][corrId][payload]`)?",
      },
    ],
    options: [
      { id: "o1a", label: "A", content: [{ type: "text", value: "TCP là luồng byte (byte stream), không giữ ranh giới giữa các lần gửi." }] },
      { id: "o1b", label: "B", content: [{ type: "text", value: "TCP tự động nén mọi gói tin lớn hơn 1 KB." }] },
      { id: "o1c", label: "C", content: [{ type: "text", value: "TCP không đảm bảo thứ tự dữ liệu khi nhận." }] },
      { id: "o1d", label: "D", content: [{ type: "text", value: "Hệ điều hành không cho phép gửi chuỗi JSON trực tiếp qua socket." }] },
    ],
    correctOptionId: "o1a",
    explanation: "TCP truyền dữ liệu dạng luồng byte liên tục; một lần recv() có thể nhận nửa gói hoặc nhiều gói dính nhau nên cần length-prefix framing.",
  },
  {
    id: "q-2",
    kind: "choice",
    topic: "I/O Multiplexing (epoll)",
    level: "MEDIUM",
    content: [
      { type: "text", value: "Với socket non-blocking trong vòng lặp sự kiện `epoll`, khi nào nên đăng ký cờ `EPOLLOUT`?" },
      {
        type: "code",
        lang: "c",
        value: "ssize_t n = send(fd, buf, len, MSG_NOSIGNAL);\nif (n < 0 && errno == EAGAIN) {\n  // Chưa gửi hết, chờ socket ghi được trở lại\n}",
      },
    ],
    options: [
      { id: "o2a", label: "A", content: [{ type: "text", value: "Luôn bật thường trực cho mọi client ngay khi mới accept()." }] },
      { id: "o2b", label: "B", content: [{ type: "text", value: "Chỉ bật khi hàng đợi ghi còn dữ liệu chưa gửi hết, và tắt ngay khi đã flush xong." }] },
      { id: "o2c", label: "C", content: [{ type: "text", value: "Chỉ bật khi server chuẩn bị đóng kết nối." }] },
      { id: "o2d", label: "D", content: [{ type: "text", value: "Không bao giờ dùng EPOLLOUT với TCP_NODELAY." }] },
    ],
    correctOptionId: "o2b",
    explanation: "Socket gần như luôn sẵn sàng ghi; bật EPOLLOUT thường trực sẽ khiến epoll_wait() trả về liên tục và chiếm 100% CPU.",
  },
  {
    id: "q-3",
    kind: "number",
    topic: "Chia địa chỉ IP / CIDR",
    level: "MEDIUM",
    content: [
      {
        type: "text",
        value: "Câu hỏi tham số hóa: Mạng `192.168.14.0/26` có bao nhiêu địa chỉ IP khả dụng cho host?",
      },
    ],
    unit: "host",
    correctNumber: 62,
    explanation: "Với tiền tố /26 còn lại 32 - 26 = 6 bit host. Số địa chỉ khả dụng là 2^6 - 2 = 62.",
  },
  {
    id: "q-4",
    kind: "choice",
    topic: "Đồng bộ thời gian",
    level: "MEDIUM",
    content: [
      {
        type: "text",
        value: "Để tránh thí sinh chỉnh lùi đồng hồ máy tính nhằm kéo dài thời gian làm bài, phía trình duyệt nên đếm ngược dựa trên:",
      },
    ],
    options: [
      { id: "o4a", label: "A", content: [{ type: "text", value: "`Date.now()` của hệ điều hành." }] },
      { id: "o4b", label: "B", content: [{ type: "text", value: "`endTimeServer` đồng bộ từ `serverNow` và đếm trôi bằng `performance.now()`." }] },
      { id: "o4c", label: "C", content: [{ type: "text", value: "Lưu số giây còn lại vào `localStorage` mỗi giây." }] },
      { id: "o4d", label: "D", content: [{ type: "text", value: "Dùng `setTimeout` cố định không đối chiếu với server." }] },
    ],
    correctOptionId: "o4b",
    explanation: "`performance.now()` là đồng hồ đơn điệu không bị nhảy khi người dùng chỉnh giờ máy; quyết định hết hạn cuối cùng vẫn thuộc về server.",
  },
  {
    id: "q-5",
    kind: "choice",
    topic: "Bảo mật phiên",
    level: "HARD",
    content: [
      {
        type: "text",
        value: "Cơ chế nào giúp tránh việc gói tin cập nhật đáp án cũ đến muộn ghi đè lên lựa chọn mới hơn của sinh viên?",
      },
    ],
    options: [
      { id: "o5a", label: "A", content: [{ type: "text", value: "So sánh số thứ tự cập nhật `seq` tăng dần cho mỗi bài/câu và chỉ nhận bản mới hơn." }] },
      { id: "o5b", label: "B", content: [{ type: "text", value: "So sánh thời gian gửi `clientTs` do trình duyệt gắn vào." }] },
      { id: "o5c", label: "C", content: [{ type: "text", value: "Chặn người dùng đổi đáp án sau khi đã chọn." }] },
      { id: "o5d", label: "D", content: [{ type: "text", value: "Gửi toàn bộ bài thi mỗi 1 giây một lần." }] },
    ],
    correctOptionId: "o5a",
    explanation: "Mỗi thay đổi mang một `seq` tăng dần; backend chỉ cập nhật khi `seq` mới lớn hơn `seq` đã lưu, nên gói đến trễ bị bỏ qua an toàn.",
  },
  {
    id: "q-6",
    kind: "choice",
    topic: "HTTP/1.1 & SSE",
    level: "EASY",
    content: [
      {
        type: "text",
        value: "Trong hệ thống thi trực tuyến theo đặc tả, kênh SSE (`EventSource`) dùng để làm gì?",
      },
    ],
    options: [
      { id: "o6a", label: "A", content: [{ type: "text", value: "Gửi đáp án từ trình duyệt lên server." }] },
      { id: "o6b", label: "B", content: [{ type: "text", value: "Server chủ động đẩy sự kiện realtime xuống trình duyệt (bắt đầu thi, hết giờ, cập nhật phòng, thu hồi phiên)." }] },
      { id: "o6c", label: "C", content: [{ type: "text", value: "Lưu trữ ảnh câu hỏi trong bộ nhớ đệm." }] },
      { id: "o6d", label: "D", content: [{ type: "text", value: "Thay thế hoàn toàn TLS 1.3." }] },
    ],
    correctOptionId: "o6b",
    explanation: "SSE là luồng HTTP một chiều server → client, rất nhẹ và tự hỗ trợ `Last-Event-ID` để khôi phục sự kiện bị lỡ.",
  },
];

export const ACCENT_STYLES: Record<
  StudentRoom["accent"],
  { bg: string; soft: string; border: string; text: string; pill: string }
> = {
  pink: { bg: "#ffedf2", soft: "#fff5f8", border: "#f8c7d5", text: "#c44569", pill: "#ff8fae" },
  blue: { bg: "#e9f7fd", soft: "#f2fbff", border: "#bfe5f4", text: "#2c7fa1", pill: "#79c7e6" },
  yellow: { bg: "#fff8de", soft: "#fffcf0", border: "#f5dc8e", text: "#9e7308", pill: "#ffd966" },
  mint: { bg: "#e9faf2", soft: "#f3fdf8", border: "#b7e8d0", text: "#257a55", pill: "#6fd3a6" },
  lavender: { bg: "#f4eeff", soft: "#faf7ff", border: "#d9c9f9", text: "#6c48b3", pill: "#c2a9f5" },
};

export const ROOM_STATUS_META: Record<
  RoomStatus,
  { label: string; bg: string; color: string; border: string }
> = {
  OPEN: { label: "Đang mở", bg: "#e9faf2", color: "#257a55", border: "#9ee2c2" },
  UPCOMING: { label: "Sắp diễn ra", bg: "#fff8de", color: "#9e7308", border: "#f3d473" },
  DONE: { label: "Đã nộp bài", bg: "#e9f7fd", color: "#2c7fa1", border: "#9fd6ee" },
  ENDED: { label: "Đã kết thúc", bg: "#f3ece9", color: "#7c6760", border: "#dfd1cb" },
};

export const LEVEL_LABELS: Record<DifficultyLevel | "ALL", string> = {
  ALL: "Tất cả",
  EASY: "Dễ",
  MEDIUM: "Trung bình",
  HARD: "Khó",
};

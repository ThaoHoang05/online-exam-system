"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { ChiiBear, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, STUDENT_ROOMS, type StudentRoomAttempt } from "./data";
import styles from "./chii-cards.module.css";

type DetailTab = "exam" | "result";

function parseViDateTime(raw: string): number | null {
  // Format: "DD/MM/YYYY · HH:mm"
  const parts = raw.split("·").map((s) => s.trim());
  if (parts.length !== 2) return null;
  const [d, m, y] = parts[0].split("/").map(Number);
  const [hh, mm] = parts[1].split(":").map(Number);
  if ([d, m, y, hh, mm].some((n) => Number.isNaN(n))) return null;
  return new Date(y, m - 1, d, hh, mm).getTime();
}

function formatDurationDiff(startedAt: string, submittedAt: string, fallbackMin: number): string {
  const start = parseViDateTime(startedAt);
  const end = parseViDateTime(submittedAt);
  if (start === null || end === null || end < start) {
    return `${fallbackMin} phút`;
  }
  const totalMin = Math.round((end - start) / 60000);
  if (totalMin < 60) return `${totalMin} phút`;
  const h = Math.floor(totalMin / 60);
  const m = totalMin % 60;
  return m > 0 ? `${h} giờ ${m} phút` : `${h} giờ`;
}

export function RoomDetailView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const room = STUDENT_ROOMS.find((r) => r.id === roomId);
  const initialTab: DetailTab = searchParams.get("tab") === "result" ? "result" : "exam";
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);
  const [submittedAttempt, setSubmittedAttempt] = useState<StudentRoomAttempt | null>(null);
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    try {
      const raw = sessionStorage.getItem(`chii-attempt-${roomId}`);
      if (raw) {
        setSubmittedAttempt(JSON.parse(raw) as StudentRoomAttempt);
        if (searchParams.get("tab") === "result") {
          setActiveTab("result");
        }
      }
    } catch {
      // ignore storage errors
    }
  }, [roomId, searchParams]);

  if (!room) {
    return (
      <div className={styles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>Không tìm thấy phòng thi này</h2>
        <Link href="/student/rooms" className="cute-btn cute-btn-primary">
          ← Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  const accent = ACCENT_STYLES[room.accent];
  const attempt = submittedAttempt ?? room.attempt;
  const hasResult = Boolean(attempt);
  const canStart = room.status === "OPEN" && !hasResult;

  function handleStartExam() {
    if (!room || !canStart) return;
    setStarting(true);
    setTimeout(() => {
      router.push(`/student/exams/${room.id}`);
    }, 250);
  }

  return (
    <div className={styles.detailWrap}>
      {/* Clean classic underline tabs matching reference */}
      <div className={styles.detailTabs} role="tablist" aria-label="Chi tiết phòng thi">
        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "exam"}
          onClick={() => setActiveTab("exam")}
          className={`${styles.detailTab} ${activeTab === "exam" ? styles.detailTabActive : ""}`}
        >
          Bài thi
        </button>

        <button
          type="button"
          role="tab"
          aria-selected={activeTab === "result"}
          disabled={!hasResult}
          onClick={() => hasResult && setActiveTab("result")}
          className={`${styles.detailTab} ${activeTab === "result" ? styles.detailTabActive : ""} ${!hasResult ? styles.detailTabLocked : ""}`}
          title={!hasResult ? "Hoàn thành bài thi để mở khóa kết quả" : undefined}
        >
          {!hasResult && (
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="4" y="11" width="16" height="10" rx="3" />
              <path d="M8 11V7a4 4 0 0 1 8 0v4" />
            </svg>
          )}
          <span>Kết quả</span>
        </button>
      </div>

      <article className={`${styles.detailCard} animate-pop`}>
        <div className={styles.detailHeader}>
          <div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 2.8vw, 2.1rem)", fontWeight: 900, lineHeight: 1.25 }}>
              {room.name}
            </h1>
            <p style={{ margin: "14px 0 0", color: "var(--ink)", fontWeight: 700, fontSize: "1.05rem", lineHeight: 1.5 }}>
              <strong style={{ color: accent.text }}>{room.subject}</strong> · {room.numQuestions} câu · {room.durationMin} phút · Mở: {room.openAt}
            </p>
          </div>
          <UsaBunny size={72} />
        </div>

        {activeTab === "exam" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {/* Section 1: Hướng dẫn thi cơ bản */}
            <section className={styles.sectionBox}>
              <h2 className={styles.sectionLabel} style={{ fontSize: "1.16rem", fontWeight: 800 }}>
                Hướng dẫn làm bài
              </h2>
              <ul className={styles.guideList}>
                <li>
                  Mỗi khi chọn, đổi hoặc bỏ chọn đáp án, hệ thống sẽ <strong>tự động lưu ngay</strong> lên máy chủ (có trạng thái xác nhận ở từng câu).
                </li>
                <li>
                  Bạn có thể bấm <strong>Đánh dấu xem lại (cờ)</strong> ở bất kỳ câu nào để dễ quay lại kiểm tra trước khi nộp.
                </li>
                <li>
                  <strong>Đồng hồ đếm ngược</strong> được đồng bộ theo giờ máy chủ; khi hết giờ hệ thống sẽ tự động khóa và nộp bài với các câu đã lưu.
                </li>
                <li>
                  Khi mất kết nối mạng, bài thi <strong>không bị nộp sớm</strong>; các thay đổi sẽ tạm lưu trên máy và đồng bộ lại khi có mạng.
                </li>
                <li>
                  Nhấn nút <strong>Nộp bài</strong> khi hoàn tất — hệ thống sẽ hiện hộp thoại xác nhận và báo số câu chưa làm trước khi chốt bài.
                </li>
              </ul>
            </section>

            {/* Section 2: Nút bắt đầu thi */}
            <section className={styles.joinBox}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.16rem", color: "var(--ink)", marginBottom: 4 }}>
                  {canStart
                    ? "Sẵn sàng bắt đầu làm bài"
                    : hasResult
                      ? "Bạn đã hoàn thành bài thi này"
                      : room.status === "UPCOMING"
                        ? "Phòng thi chưa tới giờ mở"
                        : "Phòng thi đã kết thúc"}
                </div>
                <div style={{ fontSize: "1rem", fontWeight: 600, color: "var(--ink)" }}>
                  {canStart
                    ? `Thời lượng làm bài: ${room.durationMin} phút · ${room.numQuestions} câu hỏi.`
                    : hasResult
                      ? "Hãy chuyển sang tab Kết quả ở trên để xem chi tiết điểm và thời gian làm bài."
                      : room.status === "UPCOMING"
                        ? `Bạn có thể bắt đầu thi từ ${room.openAt}.`
                        : `Phòng thi đã đóng lúc ${room.closeAt}.`}
                </div>
              </div>

              <button
                type="button"
                className="cute-btn cute-btn-primary"
                disabled={!canStart || starting}
                onClick={handleStartExam}
                style={!canStart ? { opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.25)" } : undefined}
              >
                {starting
                  ? "Đang vào bài..."
                  : canStart
                    ? "Bắt đầu thi →"
                    : hasResult
                      ? "Đã hoàn thành"
                      : room.status === "UPCOMING"
                        ? "Chưa mở"
                        : "Đã kết thúc"}
              </button>
            </section>
          </div>
        )}

        {activeTab === "result" && attempt && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className={styles.resultPanel}>
              <div className={styles.resultGroup}>
                <h2 className={styles.resultGroupTitle}>Thời gian làm bài</h2>
                <div className={styles.resultRow}>
                  <span>Thời gian bắt đầu</span>
                  <span className={styles.resultValue}>{attempt.startedAt}</span>
                </div>
                <div className={styles.resultRow}>
                  <span>Thời gian nộp bài</span>
                  <span className={styles.resultValue}>{attempt.submittedAt}</span>
                </div>
                <div className={styles.resultRow} style={{ paddingTop: 10, borderTop: "1.5px dashed var(--border-strong)" }}>
                  <span>Thời gian thi</span>
                  <span className={styles.resultValue} style={{ color: accent.text }}>
                    {formatDurationDiff(attempt.startedAt, attempt.submittedAt, attempt.durationUsedMin)}
                  </span>
                </div>
              </div>

              <div className={styles.resultGroup}>
                <h2 className={styles.resultGroupTitle}>Thống kê câu trả lời</h2>

                <div className={styles.resultStatBlock}>
                  <div className={styles.resultRow}>
                    <span>Số câu đã điền</span>
                    <span className={styles.resultValue}>
                      {attempt.answeredCount} / {attempt.totalQuestions} câu
                    </span>
                  </div>
                  <div className={styles.resultBarTrack}>
                    <div
                      className={styles.resultBarFillBlue}
                      style={{
                        width: `${Math.round((attempt.answeredCount / attempt.totalQuestions) * 100)}%`,
                      }}
                    />
                  </div>
                </div>

                <div className={styles.resultStatBlock}>
                  <div className={styles.resultRow}>
                    <span>Số câu đúng</span>
                    <span className={styles.resultValue}>
                      {attempt.correctCount} / {attempt.totalQuestions} câu
                    </span>
                  </div>
                  <div className={styles.resultBarTrack}>
                    <div
                      className={styles.resultBarFillMint}
                      style={{
                        width: `${Math.round((attempt.correctCount / attempt.totalQuestions) * 100)}%`,
                      }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <section
              className={styles.joinBox}
              style={{
                background: attempt.released ? "var(--blue-soft)" : "#f4efec",
                borderColor: attempt.released ? "#b7e1f2" : "var(--border-strong)",
              }}
            >
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.12rem", color: "var(--ink)", marginBottom: 4 }}>
                  {attempt.released
                    ? "Xem lại chi tiết bài làm"
                    : "Không được xem chi tiết bài làm"}
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--ink)" }}>
                  {attempt.released
                    ? "Giảng viên đã cho phép xem lại đáp án và lời giải của phòng thi này."
                    : "Giảng viên chưa cho phép xem lại chi tiết bài làm của phòng thi này."}
                </div>
              </div>

              {attempt.released ? (
                <Link href={`/student/exams/${attempt.attemptId}/result`} className="cute-btn cute-btn-blue">
                  Xem chi tiết bài làm →
                </Link>
              ) : (
                <button
                  type="button"
                  className="cute-btn cute-btn-blue"
                  disabled
                  style={{ opacity: 0.45, cursor: "not-allowed", filter: "grayscale(0.3)" }}
                >
                  Không được xem
                </button>
              )}
            </section>
          </div>
        )}
      </article>
    </div>
  );
}

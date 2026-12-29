"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ChiiBear, UsaBunny } from "@/components/mascot/Mascots";
import {
  formatRoomDurationMin,
  formatViDateTime,
  getRoomDetail,
  ROOM_STATUS_META,
  useRoomsRealtime,
  type RoomDetail,
} from "@/lib/roomApi";
import styles from "./cards.module.css";

type DetailTab = "exam" | "result";

export function RoomDetailView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialTab: DetailTab = searchParams.get("tab") === "result" ? "result" : "exam";

  const [room, setRoom] = useState<RoomDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<DetailTab>(initialTab);
  const [starting, setStarting] = useState(false);

  const fetchRoom = useCallback(
    async (silent = false) => {
      if (!silent) setLoading(true);
      try {
        const detail = await getRoomDetail(roomId);
        setRoom(detail);
        setError(null);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Không thể tải thông tin phòng thi.");
      } finally {
        if (!silent) setLoading(false);
      }
    },
    [roomId]
  );

  useEffect(() => {
    void fetchRoom(false);
  }, [fetchRoom]);

  useRoomsRealtime(() => {
    void fetchRoom(true);
  }, true, roomId);

  if (loading) {
    return (
      <div className={styles.emptyState}>
        <ChiiBear size={68} mood="study" />
        <p style={{ margin: 0 }}>Đang tải chi tiết phòng thi...</p>
      </div>
    );
  }

  if (error || !room) {
    return (
      <div className={styles.emptyState}>
        <ChiiBear size={76} mood="worried" />
        <h2 style={{ margin: 0, color: "var(--ink)" }}>{error || "Không tìm thấy phòng thi này"}</h2>
        <Link href="/student/rooms" className="cute-btn cute-btn-primary">
          ← Quay lại danh sách phòng
        </Link>
      </div>
    );
  }

  const statusMeta = ROOM_STATUS_META[room.status];
  const durationMin = formatRoomDurationMin(room.durationSeconds);
  const mySubmission = room.participants[0]?.submission ?? null;
  const hasResult = Boolean(mySubmission);
  const canStart = room.status === "RUNNING" && !hasResult;

  function handleStartExam() {
    if (!room || !canStart) return;
    setStarting(true);
    router.push(`/student/exams/${room.id}`);
  }

  return (
    <div className={styles.detailWrap}>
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
            <span
              className="cute-badge"
              style={{ background: statusMeta.bg, color: statusMeta.color, borderColor: statusMeta.border, marginBottom: 8, display: "inline-flex" }}
            >
              {statusMeta.label}
            </span>
            <h1 style={{ margin: 0, fontSize: "clamp(1.6rem, 2.8vw, 2.1rem)", fontWeight: 900, lineHeight: 1.25 }}>
              {room.title}
            </h1>
            <p style={{ margin: "12px 0 0", color: "var(--ink)", fontWeight: 700, fontSize: "1.03rem", lineHeight: 1.5 }}>
              {room.subjectName} · {room.questionCount} câu · {durationMin} phút
            </p>
            <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.94rem" }}>
              Mở: {formatViDateTime(room.scheduledStartAt)} → Kết thúc: {formatViDateTime(room.scheduledCloseAt)}
            </p>
          </div>
          <UsaBunny size={72} />
        </div>

        {activeTab === "exam" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <section className={styles.sectionBox}>
              <h2 className={styles.sectionLabel} style={{ fontSize: "1.16rem", fontWeight: 800 }}>
                Hướng dẫn làm bài
              </h2>
              <ul className={styles.guideList}>
                <li>
                  Mỗi khi chọn hoặc thay đổi đáp án, hãy nhấn nút <strong>Lưu đáp án</strong> để ghi nhận chính thức lên máy chủ (câu đã lưu sẽ chuyển sang màu xanh biển).
                </li>
                <li>
                  Bạn có thể bấm <strong>Đánh dấu xem lại (cờ)</strong> ở bất kỳ câu nào (đổi sang màu vàng) để kiểm tra lại trước khi nộp.
                </li>
                <li>
                  <strong>Đồng hồ đếm ngược</strong> được đồng bộ hoàn toàn theo máy chủ (`deadline = min(bắt đầu + thời lượng, giờ kết thúc phòng)`). Nếu giảng viên <strong>tạm dừng phòng</strong>, đồng hồ sẽ dừng và thao tác làm bài được khóa tạm thời.
                </li>
                <li>
                  Khi hết thời gian làm bài, hệ thống sẽ tự động khóa và nộp bài (<code>AUTO_SUBMITTED</code>) với các đáp án đã lưu.
                </li>
                <li>
                  Nhấn nút <strong>Nộp bài</strong> khi hoàn tất — hệ thống sẽ hiện hộp thoại xác nhận trước khi chốt bài.
                </li>
              </ul>
            </section>

            <section className={styles.joinBox}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.16rem", color: "var(--ink)", marginBottom: 4 }}>
                  {canStart
                    ? "Sẵn sàng bắt đầu làm bài"
                    : hasResult
                      ? "Bạn đã hoàn thành bài thi này"
                      : room.status === "WAITING"
                        ? "Phòng thi đang chờ giảng viên mở"
                        : room.status === "PAUSED"
                          ? "Phòng thi đang tạm dừng"
                          : room.status === "CLOSED"
                            ? "Phòng thi đã bị đóng chủ động"
                            : "Phòng thi đã kết thúc"}
                </div>
                <div style={{ fontSize: "0.98rem", fontWeight: 600, color: "var(--ink)" }}>
                  {canStart
                    ? `Thời lượng tối đa: ${durationMin} phút · Hạn đóng phòng: ${formatViDateTime(room.scheduledCloseAt)}.`
                    : hasResult
                      ? "Hãy chuyển sang tab Kết quả ở trên để xem chi tiết thời gian và số câu đúng."
                      : room.status === "WAITING"
                        ? `Lịch mở dự kiến: ${formatViDateTime(room.scheduledStartAt)}.`
                        : room.status === "PAUSED"
                          ? "Vui lòng chờ giảng viên tiếp tục ca thi để làm bài."
                          : room.closedReason
                            ? `Lý do: ${room.closedReason}`
                            : `Phòng thi đã kết thúc lúc ${formatViDateTime(room.finishedAt || room.scheduledCloseAt)}.`}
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
                      : room.status === "WAITING"
                        ? "Chưa mở"
                        : room.status === "PAUSED"
                          ? "Đang tạm dừng"
                          : room.status === "CLOSED"
                            ? "Đã đóng"
                            : "Đã kết thúc"}
              </button>
            </section>
          </div>
        )}

        {activeTab === "result" && mySubmission && (
          <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <div className={styles.resultPanel}>
              <div className={styles.resultGroup}>
                <h2 className={styles.resultGroupTitle}>Thời gian làm bài</h2>
                <div className={styles.resultRow}>
                  <span>Thời gian bắt đầu</span>
                  <span className={styles.resultValue}>{formatViDateTime(mySubmission.startedAt)}</span>
                </div>
                <div className={styles.resultRow}>
                  <span>Thời gian nộp bài</span>
                  <span className={styles.resultValue}>{formatViDateTime(mySubmission.submittedAt)}</span>
                </div>
                <div className={styles.resultRow} style={{ paddingTop: 10, borderTop: "1.5px dashed var(--border-strong)" }}>
                  <span>Trạng thái nộp</span>
                  <span className={styles.resultValue}>
                    {mySubmission.status === "AUTO_SUBMITTED" ? "Tự động nộp khi hết giờ" : "Nộp bài chủ động"}
                  </span>
                </div>
              </div>

              <div className={styles.resultGroup}>
                <h2 className={styles.resultGroupTitle}>Thống kê câu trả lời</h2>
                <div className={styles.resultStatBlock}>
                  <div className={styles.resultRow}>
                    <span>Số câu đã điền</span>
                    <span className={styles.resultValue}>
                      {mySubmission.answeredCount} / {mySubmission.totalCount} câu
                    </span>
                  </div>
                  <div className={styles.resultBarTrack}>
                    <div
                      className={styles.resultBarFillBlue}
                      style={{ width: `${Math.round((mySubmission.answeredCount / Math.max(1, mySubmission.totalCount)) * 100)}%` }}
                    />
                  </div>
                </div>
                <div className={styles.resultStatBlock}>
                  <div className={styles.resultRow}>
                    <span>Số câu đúng</span>
                    <span className={styles.resultValue}>
                      {mySubmission.correctCount} / {mySubmission.totalCount} câu
                    </span>
                  </div>
                  <div className={styles.resultBarTrack}>
                    <div
                      className={styles.resultBarFillMint}
                      style={{ width: `${Math.round((mySubmission.correctCount / Math.max(1, mySubmission.totalCount)) * 100)}%` }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <section className={styles.joinBox}>
              <div>
                <div style={{ fontWeight: 800, fontSize: "1.08rem", marginBottom: 4 }}>
                  {room.allowReview ? "Xem chi tiết bài làm" : "Giảng viên chưa mở xem lại bài làm"}
                </div>
                <div style={{ fontSize: "0.95rem", fontWeight: 600 }}>
                  {room.allowReview
                    ? "Nhấn nút bên cạnh để xem lại đáp án bạn đã chọn và lời giải."
                    : "Chức năng xem chi tiết bài làm hiện đang khóa đối với phòng thi này."}
                </div>
              </div>
              <Link
                href={room.allowReview ? `/student/exams/${room.id}/result` : "#"}
                aria-disabled={!room.allowReview}
                className="cute-btn cute-btn-blue"
                style={!room.allowReview ? { opacity: 0.45, pointerEvents: "none" } : undefined}
              >
                {room.allowReview ? "Xem chi tiết bài làm →" : "Không được xem"}
              </Link>
            </section>
          </div>
        )}
      </article>
    </div>
  );
}

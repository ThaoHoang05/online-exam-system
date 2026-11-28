"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ChiiBear, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ACCENT_STYLES, ROOM_STATUS_META, STUDENT_ROOMS } from "./data";
import styles from "./chii-cards.module.css";

export function RoomDetailView({ roomId }: { roomId: string }) {
  const router = useRouter();
  const room = STUDENT_ROOMS.find((r) => r.id === roomId);
  const [joining, setJoining] = useState(false);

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
  const status = ROOM_STATUS_META[room.status];

  function handleJoin() {
    if (!room) return;
    setJoining(true);
    setTimeout(() => {
      router.push(`/student/exams/${room.id}`);
    }, 350);
  }

  return (
    <div className={styles.detailWrap}>
      <Link href="/student/rooms" className={styles.backLink}>
        ← Quay lại Phòng thi
      </Link>

      <article className={`${styles.detailCard} animate-pop`}>
        <div className={styles.detailHeader}>
          <div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10, flexWrap: "wrap" }}>
              <span className="cute-badge" style={{ background: accent.bg, color: accent.text, borderColor: accent.border }}>
                {room.code}
              </span>
              <span className="cute-badge" style={{ background: status.bg, color: status.color, borderColor: status.border }}>
                {status.label}
              </span>
            </div>
            <h1 style={{ margin: 0, fontSize: "clamp(1.45rem, 2.6vw, 1.9rem)", fontWeight: 900 }}>{room.name}</h1>
            <p style={{ margin: "6px 0 0", color: "var(--ink-muted)", fontWeight: 700 }}>
              {room.subject} · {room.teacher}
            </p>
          </div>
          <UsaBunny size={72} />
        </div>

        <div className={styles.statGrid}>
          <div className={styles.statBox}>
            <p className={styles.statLabel}>Thời lượng</p>
            <p className={styles.statValue}>{room.durationMin} phút</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statLabel}>Số câu hỏi</p>
            <p className={styles.statValue}>{room.numQuestions} câu</p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statLabel}>Sĩ số phòng</p>
            <p className={styles.statValue}>
              {room.participants}/{room.maxParticipants}
            </p>
          </div>
          <div className={styles.statBox}>
            <p className={styles.statLabel}>Công bố điểm</p>
            <p className={styles.statValue} style={{ fontSize: "0.98rem", paddingTop: 4 }}>
              {room.resultPolicy === "IMMEDIATE" ? "Sau khi nộp" : "Khi đóng phòng"}
            </p>
          </div>
        </div>

        <div style={{ display: "flex", gap: 20, flexWrap: "wrap", fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          <span>🕒 Mở phòng: <strong style={{ color: "var(--ink)" }}>{room.openAt}</strong></span>
          <span>🏁 Đóng phòng: <strong style={{ color: "var(--ink)" }}>{room.closeAt}</strong></span>
        </div>

        {room.status === "OPEN" && (
          <div className={styles.joinBox}>
            <div style={{ maxWidth: 460 }}>
              <div style={{ fontWeight: 900, fontSize: "1.02rem", marginBottom: 4 }}>
                Phòng thi đang mở — sẵn sàng làm bài
              </div>
              <div style={{ fontSize: "0.86rem", fontWeight: 700, color: "var(--ink-muted)" }}>
                Hệ thống sẽ đồng bộ đồng hồ server và tự động lưu từng câu trả lời của bạn.
              </div>
            </div>

            <button type="button" className="cute-btn cute-btn-primary" onClick={handleJoin} disabled={joining}>
              {joining ? "Đang vào phòng..." : "Vào làm bài →"}
            </button>
          </div>
        )}

        {room.status === "DONE" && room.attempt && (
          <div className={styles.scoreBanner}>
            <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
              <div className={styles.scoreCircle}>{room.attempt.score.toFixed(1)}</div>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
                  <span style={{ fontWeight: 900, fontSize: "1.15rem" }}>
                    {room.attempt.passed ? "Đạt yêu cầu! Giỏi quá 🎉" : "Chưa đạt — cố gắng lần sau nhé!"}
                  </span>
                </div>
                <p style={{ margin: 0, fontWeight: 700, color: "var(--ink-muted)", fontSize: "0.9rem" }}>
                  Đúng {room.attempt.correctCount}/{room.attempt.totalQuestions} câu · Nộp lúc {room.attempt.submittedAt} · Thời gian làm: {room.attempt.durationUsedMin} phút
                </p>
              </div>
            </div>

            <Link href={`/student/exams/${room.attempt.attemptId}/result`} className="cute-btn cute-btn-blue">
              Xem chi tiết bài làm →
            </Link>
          </div>
        )}

        {room.status === "UPCOMING" && (
          <div className={styles.sectionBox}>
            <p className={styles.sectionLabel}>Phòng thi chưa mở</p>
            <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Bạn có thể quay lại vào lúc <strong>{room.openAt}</strong>. Đề thi được niêm phong trên server cho đến đúng giờ bắt đầu.
            </p>
          </div>
        )}

        {room.status === "ENDED" && (
          <div className={styles.sectionBox}>
            <p className={styles.sectionLabel}>Phòng thi đã kết thúc</p>
            <p style={{ margin: 0, fontSize: "0.9rem", fontWeight: 700, color: "var(--ink-muted)" }}>
              Phòng đã đóng lúc <strong>{room.closeAt}</strong>. Nếu bạn có tham gia thi, kết quả sẽ xuất hiện sau khi giảng viên công bố.
            </p>
          </div>
        )}
      </article>
    </div>
  );
}

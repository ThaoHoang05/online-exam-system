"use client";

import { useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import cardStyles from "./cards.module.css";
import tStyles from "@/features/teacher/teacher.module.css";

export type ExamScorePoint = {
  id: string;
  roomName: string;
  date: string;
  score: number;
  passed: boolean;
};

export type TopicAccuracyItem = {
  topicName: string;
  correctCount: number;
  totalCount: number;
};

export type PracticeScorePoint = {
  id: string;
  topicName: string;
  date: string;
  score: number;
  totalQuestions: number;
};

const MOCK_EXAM_HISTORY: ExamScorePoint[] = [
  { id: "e1", roomName: "Giữa kỳ MMT · Ca 1", date: "10/12", score: 6.5, passed: true },
  { id: "e2", roomName: "Kiểm tra TCP/UDP", date: "14/12", score: 7.5, passed: true },
  { id: "e3", roomName: "Thực hành Socket", date: "18/12", score: 4.5, passed: false },
  { id: "e4", roomName: "Tổng hợp Chương 1–3", date: "22/12", score: 8.0, passed: true },
  { id: "e5", roomName: "Thi thử cuối kỳ", date: "27/12", score: 8.75, passed: true },
];

const MOCK_TOPIC_ACCURACY: TopicAccuracyItem[] = [
  { topicName: "Tổng quan Socket & Giao thức", correctCount: 18, totalCount: 20 },
  { topicName: "Lập trình TCP (poll / select)", correctCount: 14, totalCount: 20 },
  { topicName: "Đóng gói Frame & Byte Order", correctCount: 17, totalCount: 20 },
  { topicName: "Định tuyến & Địa chỉ IP", correctCount: 11, totalCount: 20 },
  { topicName: "UDP & Xử lý mất gói", correctCount: 15, totalCount: 20 },
];

const MOCK_PRACTICE_HISTORY: PracticeScorePoint[] = [
  { id: "p1", topicName: "Socket TCP cơ bản", date: "12/12", score: 7.0, totalQuestions: 10 },
  { id: "p2", topicName: "Multiplexing poll/select", date: "16/12", score: 8.0, totalQuestions: 15 },
  { id: "p3", topicName: "Frame nhị phân & JSON", date: "21/12", score: 9.0, totalQuestions: 10 },
  { id: "p4", topicName: "Tổng ôn Mạng máy tính", date: "26/12", score: 8.5, totalQuestions: 20 },
];

function ScoreLineChart({
  points,
  strokeColor,
  fillColor,
}: {
  points: Array<{ label: string; subLabel: string; score: number }>;
  strokeColor: string;
  fillColor: string;
}) {
  const width = 640;
  const height = 220;
  const padX = 44;
  const padY = 24;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const coords = points.map((pt, i) => {
    const x = points.length === 1 ? padX + plotW / 2 : padX + (i / (points.length - 1)) * plotW;
    const y = padY + ((10 - Math.max(0, Math.min(10, pt.score))) / 10) * plotH;
    return { ...pt, x, y };
  });

  const linePath = coords.map((c, i) => `${i === 0 ? "M" : "L"} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`).join(" ");
  const areaPath =
    coords.length > 0
      ? `${linePath} L ${coords[coords.length - 1].x.toFixed(1)} ${(padY + plotH).toFixed(1)} L ${coords[0].x.toFixed(1)} ${(padY + plotH).toFixed(1)} Z`
      : "";

  return (
    <div style={{ width: "100%", overflowX: "auto" }}>
      <svg viewBox={`0 0 ${width} ${height}`} style={{ width: "100%", minWidth: 420, height: "auto", display: "block" }}>
        {[0, 2.5, 5, 7.5, 10].map((tick) => {
          const y = padY + ((10 - tick) / 10) * plotH;
          return (
            <g key={tick}>
              <line x1={padX} y1={y} x2={width - padX} y2={y} stroke="#eadfd8" strokeDasharray="4 4" strokeWidth="1.2" />
              <text x={padX - 10} y={y + 4} textAnchor="end" fontSize="11" fontWeight="700" fill="#8b776e">
                {tick}
              </text>
            </g>
          );
        })}

        {areaPath && <path d={areaPath} fill={fillColor} opacity="0.28" />}
        {linePath && <path d={linePath} fill="none" stroke={strokeColor} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />}

        {coords.map((c, idx) => (
          <g key={idx}>
            <circle cx={c.x} cy={c.y} r="6" fill="#fff" stroke={strokeColor} strokeWidth="3.2" />
            <text x={c.x} y={c.y - 12} textAnchor="middle" fontSize="12" fontWeight="900" fill="#3d312d">
              {c.score.toFixed(2).replace(/\.00$/, "")}
            </text>
            <text x={c.x} y={height - 4} textAnchor="middle" fontSize="11" fontWeight="700" fill="#76635b">
              {c.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}

export function StudentStatsView() {
  const [tab, setTab] = useState<"EXAM" | "PRACTICE">("EXAM");

  const avgExam =
    MOCK_EXAM_HISTORY.reduce((s, x) => s + x.score, 0) / Math.max(1, MOCK_EXAM_HISTORY.length);
  const maxExam = Math.max(...MOCK_EXAM_HISTORY.map((x) => x.score));
  const passCount = MOCK_EXAM_HISTORY.filter((x) => x.passed).length;
  const passRate = Math.round((passCount / Math.max(1, MOCK_EXAM_HISTORY.length)) * 100);

  const avgPractice =
    MOCK_PRACTICE_HISTORY.reduce((s, x) => s + x.score, 0) / Math.max(1, MOCK_PRACTICE_HISTORY.length);

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <div>
          <h1 className={cardStyles.pageTitle}>Thống kê kết quả cá nhân</h1>
          <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.94rem" }}>
            Theo dõi điểm qua các lần thi và tỷ lệ đúng theo chủ đề (dữ liệu mẫu chờ nối CV-29/CV-35)
          </p>
        </div>
        {tab === "EXAM" ? <ChiiBear size={54} mood="cheer" /> : <HachiCat size={54} />}
      </div>

      {/* Tách riêng Thi chính thức & Luyện tập theo FR-38 */}
      <div className={cardStyles.detailTabs} role="tablist" aria-label="Loại thống kê">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "EXAM"}
          onClick={() => setTab("EXAM")}
          className={`${cardStyles.detailTab} ${tab === "EXAM" ? cardStyles.detailTabActive : ""}`}
        >
          Thi chính thức ({MOCK_EXAM_HISTORY.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "PRACTICE"}
          onClick={() => setTab("PRACTICE")}
          className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${tab === "PRACTICE" ? cardStyles.detailTabActiveBlue : ""}`}
        >
          Luyện tập ({MOCK_PRACTICE_HISTORY.length})
        </button>
      </div>

      {tab === "EXAM" ? (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className={tStyles.kpiGrid}>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Bài thi đã công bố</p>
              <p className={tStyles.kpiValue}>{MOCK_EXAM_HISTORY.length}</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Điểm trung bình</p>
              <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>{avgExam.toFixed(2)} / 10</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Điểm cao nhất</p>
              <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>{maxExam.toFixed(2)}</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Tỷ lệ Đạt</p>
              <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>{passRate}%</p>
            </div>
          </div>

          <section className={tStyles.formCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
                Biểu đồ đường: Điểm qua các lần thi
              </h2>
              <span className="cute-badge" style={{ background: "var(--pink-soft)", color: "var(--pink-dark)", borderColor: "#f7c7d5" }}>
                FR-38 · Thi chính thức
              </span>
            </div>

            <ScoreLineChart
              points={MOCK_EXAM_HISTORY.map((e) => ({ label: e.date, subLabel: e.roomName, score: e.score }))}
              strokeColor="#e86f8c"
              fillColor="#ffd3df"
            />
          </section>

          <section className={tStyles.formCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
                Biểu đồ cột: Tỷ lệ câu đúng theo chủ đề
              </h2>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                Theo chủ đề
              </span>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {MOCK_TOPIC_ACCURACY.map((t) => {
                const pct = Math.round((t.correctCount / Math.max(1, t.totalCount)) * 100);
                const color = pct >= 80 ? "#5cc696" : pct >= 60 ? "#57add9" : "#f0838f";
                return (
                  <div key={t.topicName} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.94rem", fontWeight: 800 }}>
                      <span>{t.topicName}</span>
                      <span>
                        {t.correctCount}/{t.totalCount} câu ({pct}%)
                      </span>
                    </div>
                    <div className={tStyles.barTrack} style={{ height: 14 }}>
                      <div className={tStyles.barFill} style={{ width: `${pct}%`, background: color }} />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className={tStyles.kpiGrid}>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Lượt luyện tập đã nộp</p>
              <p className={tStyles.kpiValue}>{MOCK_PRACTICE_HISTORY.length}</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Điểm trung bình luyện tập</p>
              <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>{avgPractice.toFixed(2)} / 10</p>
            </div>
          </div>

          <section className={tStyles.formCard}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
              <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
                Tiến bộ điểm qua các lượt luyện tập
              </h2>
              <span className="cute-badge" style={{ background: "var(--blue-soft)", color: "#165d84", borderColor: "#9fd4e8" }}>
                Tách riêng khỏi kết quả thi
              </span>
            </div>

            <ScoreLineChart
              points={MOCK_PRACTICE_HISTORY.map((p) => ({ label: p.date, subLabel: p.topicName, score: p.score }))}
              strokeColor="#2f96cc"
              fillColor="#b8e4f7"
            />
          </section>
        </div>
      )}
    </div>
  );
}

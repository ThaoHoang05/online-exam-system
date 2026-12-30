"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ChiiBear, HachiCat } from "@/components/mascot/Mascots";
import { PageLoading } from "@/components/ui/PageLoading";
import { getStudentStats, type StudentStatsResponse, type TopicAccuracyStat } from "@/lib/statsApi";
import cardStyles from "./cards.module.css";
import tStyles from "@/features/teacher/teacher.module.css";

function shortDate(iso: string | null): string {
  if (!iso) return "--";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "--";
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}`;
}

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

function TopicAccuracyList({ items }: { items: TopicAccuracyStat[] }) {
  if (items.length === 0) {
    return (
      <p style={{ margin: 0, color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.94rem" }}>
        Chưa có dữ liệu trả lời theo chủ đề.
      </p>
    );
  }
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {items.map((t) => {
        const color = t.accuracyPct >= 80 ? "#5cc696" : t.accuracyPct >= 60 ? "#57add9" : "#f0838f";
        return (
          <div key={t.topicId} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ display: "flex", justifyContent: "space-between", fontSize: "0.94rem", fontWeight: 800, gap: 12 }}>
              <span>
                {t.topicName}{" "}
                <span style={{ color: "var(--ink-muted)", fontSize: "0.82rem", fontWeight: 700 }}>
                  ({t.subjectName})
                </span>
              </span>
              <span style={{ whiteSpace: "nowrap" }}>
                {t.correctCount}/{t.totalCount} câu ({t.accuracyPct}%)
              </span>
            </div>
            <div className={tStyles.barTrack} style={{ height: 14 }}>
              <div className={tStyles.barFill} style={{ width: `${t.accuracyPct}%`, background: color }} />
            </div>
          </div>
        );
      })}
    </div>
  );
}

export function StudentStatsView() {
  const [tab, setTab] = useState<"EXAM" | "PRACTICE">("EXAM");
  const [subjectFilter, setSubjectFilter] = useState<string>("ALL");
  const [stats, setStats] = useState<StudentStatsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadStats = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await getStudentStats();
      setStats(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải thống kê cá nhân.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStats();
  }, [loadStats]);

  const subjectOptions = useMemo(() => {
    if (!stats) return [];
    const map = new Map<string, string>();
    const list = tab === "EXAM" ? stats.exam.timeline : stats.practice.timeline;
    for (const item of list) {
      if (item.subjectId) map.set(item.subjectId, item.subjectName);
    }
    return [...map.entries()];
  }, [stats, tab]);

  if (loading) return <PageLoading />;

  if (error || !stats) {
    return (
      <div className={cardStyles.emptyState} role="alert">
        <ChiiBear size={72} mood="worried" />
        <p style={{ margin: 0, fontWeight: 700, color: "#9b3342" }}>{error || "Không thể tải thống kê."}</p>
        <button type="button" className="cute-btn cute-btn-blue" onClick={() => void loadStats()}>
          Thử lại
        </button>
      </div>
    );
  }

  const filteredExam = stats.exam.timeline.filter((x) => subjectFilter === "ALL" || x.subjectId === subjectFilter);
  const filteredExamTopics = stats.exam.topicAccuracy.filter((x) => subjectFilter === "ALL" || x.subjectId === subjectFilter);
  const examScores = filteredExam.map((x) => x.score);
  const examPassCount = filteredExam.filter((x) => x.passed).length;
  const examAvg = examScores.length ? examScores.reduce((s, x) => s + x, 0) / examScores.length : 0;
  const examMax = examScores.length ? Math.max(...examScores) : 0;
  const examPassRate = filteredExam.length ? Math.round((examPassCount / filteredExam.length) * 100) : 0;

  const filteredPractice = stats.practice.timeline.filter((x) => subjectFilter === "ALL" || x.subjectId === subjectFilter);
  const filteredPracticeTopics = stats.practice.topicAccuracy.filter((x) => subjectFilter === "ALL" || x.subjectId === subjectFilter);
  const practiceScores = filteredPractice.map((x) => x.score);
  const practiceAvg = practiceScores.length ? practiceScores.reduce((s, x) => s + x, 0) / practiceScores.length : 0;

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <div>
          <h1 className={cardStyles.pageTitle}>Thống kê kết quả cá nhân</h1>
          <p style={{ margin: "4px 0 0", color: "var(--ink-muted)", fontWeight: 700, fontSize: "0.94rem" }}>
            Dữ liệu trực tiếp từ các bài đã nộp (phòng thi đã kết thúc tách riêng khỏi Luyện tập).
          </p>
        </div>
        {tab === "EXAM" ? <ChiiBear size={54} mood="cheer" /> : <HachiCat size={54} />}
      </div>

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 12 }}>
        <div className={cardStyles.detailTabs} role="tablist" aria-label="Loại thống kê">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "EXAM"}
            onClick={() => {
              setTab("EXAM");
              setSubjectFilter("ALL");
            }}
            className={`${cardStyles.detailTab} ${tab === "EXAM" ? cardStyles.detailTabActive : ""}`}
          >
            Thi chính thức ({stats.exam.kpi.attemptCount})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "PRACTICE"}
            onClick={() => {
              setTab("PRACTICE");
              setSubjectFilter("ALL");
            }}
            className={`${cardStyles.detailTab} ${cardStyles.detailTabBlue} ${tab === "PRACTICE" ? cardStyles.detailTabActiveBlue : ""}`}
          >
            Luyện tập ({stats.practice.kpi.attemptCount})
          </button>
        </div>

        {subjectOptions.length > 0 && (
          <select
            className={tStyles.select}
            style={{ minWidth: 200 }}
            value={subjectFilter}
            onChange={(e) => setSubjectFilter(e.target.value)}
            aria-label="Lọc theo môn học"
          >
            <option value="ALL">Tất cả môn học</option>
            {subjectOptions.map(([id, name]) => (
              <option key={id} value={id}>
                {name}
              </option>
            ))}
          </select>
        )}
      </div>

      {tab === "EXAM" ? (
        filteredExam.length === 0 ? (
          <div className={cardStyles.emptyState}>
            <ChiiBear size={68} mood="sleepy" />
            <p style={{ margin: 0, fontWeight: 700 }}>
              Chưa có bài thi chính thức nào được công bố điểm.
            </p>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
            <div className={tStyles.kpiGrid}>
              <div className={tStyles.kpiCard}>
                <p className={tStyles.kpiLabel}>Bài thi đã công bố</p>
                <p className={tStyles.kpiValue}>{filteredExam.length}</p>
              </div>
              <div className={tStyles.kpiCard}>
                <p className={tStyles.kpiLabel}>Điểm trung bình</p>
                <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>
                  {examAvg.toFixed(2)} / 10
                </p>
              </div>
              <div className={tStyles.kpiCard}>
                <p className={tStyles.kpiLabel}>Điểm cao nhất</p>
                <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>
                  {examMax.toFixed(2)}
                </p>
              </div>
              <div className={tStyles.kpiCard}>
                <p className={tStyles.kpiLabel}>Tỷ lệ Đạt</p>
                <p className={tStyles.kpiValue} style={{ color: "#1d7a52" }}>
                  {examPassRate}%
                </p>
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
                points={filteredExam.map((e) => ({
                  label: shortDate(e.submittedAt),
                  subLabel: e.roomTitle,
                  score: e.score,
                }))}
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
              <TopicAccuracyList items={filteredExamTopics} />
            </section>
          </div>
        )
      ) : filteredPractice.length === 0 ? (
        <div className={cardStyles.emptyState}>
          <HachiCat size={68} />
          <p style={{ margin: 0, fontWeight: 700 }}>
            Bạn chưa nộp lượt luyện tập nào.
          </p>
        </div>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 20 }}>
          <div className={tStyles.kpiGrid}>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Lượt luyện tập đã nộp</p>
              <p className={tStyles.kpiValue}>{filteredPractice.length}</p>
            </div>
            <div className={tStyles.kpiCard}>
              <p className={tStyles.kpiLabel}>Điểm trung bình luyện tập</p>
              <p className={tStyles.kpiValue} style={{ color: "#1e78a8" }}>
                {practiceAvg.toFixed(2)} / 10
              </p>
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
              points={filteredPractice.map((p) => ({
                label: shortDate(p.submittedAt),
                subLabel: p.title,
                score: p.score,
              }))}
              strokeColor="#2f96cc"
              fillColor="#bce5f8"
            />
          </section>

          <section className={tStyles.formCard}>
            <h2 style={{ margin: 0, fontSize: "1.18rem", fontWeight: 900 }}>
              Tỷ lệ câu đúng theo chủ đề (Luyện tập)
            </h2>
            <TopicAccuracyList items={filteredPracticeTopics} />
          </section>
        </div>
      )}
    </div>
  );
}

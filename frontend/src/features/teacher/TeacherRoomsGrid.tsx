"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/Mascots";
import { Dropdown, type DropdownOption } from "@/features/student/Dropdown";
import cardStyles from "@/features/student/cards.module.css";
import {
  countActiveSlots,
  formatRoomDurationMin,
  formatViDateTime,
  listRooms,
  ROOM_LIMITS,
  ROOM_STATUS_META,
  useRoomsRealtime,
  type RoomStatus,
  type RoomSummary,
} from "@/lib/roomApi";

const PAGE_SIZE = 10;

const FILTER_OPTIONS: DropdownOption<"ALL" | RoomStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "WAITING", label: "Chờ thi", dotColor: "#ffd966" },
  { value: "RUNNING", label: "Đang thi", dotColor: "#6fd3a6" },
  { value: "PAUSED", label: "Tạm dừng", dotColor: "#f29d4b" },
  { value: "FINISHED", label: "Đã kết thúc", dotColor: "#79c7e6" },
  { value: "CLOSED", label: "Đã đóng", dotColor: "#d96b7a" },
];

const ACCENT_CYCLE = [
  { bg: "#fff2f6", text: "#c7486c", mascot: "bear" },
  { bg: "#eaf7fd", text: "#1e78a8", mascot: "cat" },
  { bg: "#fff8de", text: "#8f6706", mascot: "bunny" },
  { bg: "#e9faf2", text: "#1d7a52", mascot: "cat" },
] as const;

function ThumbMascot({ index }: { index: number }) {
  const kind = ACCENT_CYCLE[index % ACCENT_CYCLE.length].mascot;
  if (kind === "cat") return <HachiCat size={66} />;
  if (kind === "bunny") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="study" />;
}

export function TeacherRoomsGrid({
  scope = "MINE",
  basePath = "/teacher/rooms",
  title = "Phòng thi của tôi",
}: {
  scope?: "MINE" | "ALL";
  basePath?: string;
  title?: string;
} = {}) {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [systemActiveSlots, setSystemActiveSlots] = useState(0);
  const [maxRunningRooms, setMaxRunningRooms] = useState<number>(ROOM_LIMITS.MAX_CONCURRENT_ROOMS);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [filter, setFilter] = useState<"ALL" | RoomStatus>("ALL");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const fetchRooms = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await listRooms({ scope });
      setRooms(res.rooms);
      setSystemActiveSlots(res.systemActiveSlots);
      setMaxRunningRooms(res.maxRunningRooms || ROOM_LIMITS.MAX_CONCURRENT_ROOMS);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải danh sách phòng thi từ máy chủ.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, [scope]);

  useEffect(() => {
    void fetchRooms(false);
  }, [fetchRooms]);

  // Tự cập nhật <= 2 giây qua Gateway NOTICE + polling fallback
  useRoomsRealtime(() => {
    void fetchRooms(true);
  }, true);

  // RUNNING + PAUSED đều chiếm suất phòng thi (CV-22 mục 2.1)
  const myActiveSlots = useMemo(() => countActiveSlots(rooms), [rooms]);

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms
      .filter((room) => {
        const matchStatus = filter === "ALL" || room.status === filter;
        const matchQuery =
          !q ||
          room.title.toLowerCase().includes(q) ||
          room.subjectName.toLowerCase().includes(q) ||
          room.roomCode.toLowerCase().includes(q);
        return matchStatus && matchQuery;
      })
      .sort((a, b) => {
        const ta = a.scheduledStartAt ? new Date(a.scheduledStartAt).getTime() : 0;
        const tb = b.scheduledStartAt ? new Date(b.scheduledStartAt).getTime() : 0;
        return ta - tb;
      });
  }, [rooms, filter, query]);

  const displayedRooms = filteredRooms.slice(0, visibleCount);
  const hasMore = visibleCount < filteredRooms.length;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, query]);

  useEffect(() => {
    if (!hasMore) return;
    const node = sentinelRef.current;
    if (!node) return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredRooms.length));
        }
      },
      { rootMargin: "120px" }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, filteredRooms.length]);

  return (
    <div className={cardStyles.page}>
      <div className={cardStyles.pageTitleRow}>
        <h1 className={cardStyles.pageTitle}>{title}</h1>
        <Link href={`${basePath}/create`} className="cute-btn cute-btn-primary">
          + Tạo phòng thi
        </Link>
      </div>

      <div className={cardStyles.contentLayout}>
        <div>
          {loading ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={64} mood="study" />
              <p style={{ margin: 0 }}>Đang tải danh sách phòng thi từ máy chủ...</p>
            </div>
          ) : error ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="worried" />
              <p style={{ margin: 0, color: "#9b3342", fontWeight: 800 }}>{error}</p>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => void fetchRooms(false)}>
                Thử tải lại
              </button>
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy phòng thi phù hợp.</p>
            </div>
          ) : (
            <>
              <div className={cardStyles.list}>
                {displayedRooms.map((room, idx) => {
                  const accent = ACCENT_CYCLE[idx % ACCENT_CYCLE.length];
                  const status = ROOM_STATUS_META[room.status];
                  const durationMin = formatRoomDurationMin(room.durationSeconds);

                  return (
                    <Link
                      key={room.id}
                      href={`${basePath}/${room.id}`}
                      className={`${cardStyles.rowCard} animate-pop`}
                    >
                      <div className={cardStyles.rowThumb} style={{ background: accent.bg }}>
                        <ThumbMascot index={idx} />
                      </div>

                      <div className={cardStyles.rowBody}>
                        <div className={cardStyles.rowTitleLine}>
                          <h2 className={cardStyles.rowTitle}>
                            {room.roomCode} · {room.title}
                          </h2>
                          <div style={{ display: "inline-flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
                            {room.batchId && (
                              <span
                                className="cute-badge"
                                style={{ background: "#f2f0ff", color: "#533d9e", borderColor: "#cfc6f7" }}
                              >
                                Đợt {room.batchIndex ? `· Phòng ${room.batchIndex}` : ""}
                              </span>
                            )}
                            {room.prepareError && (
                              <span
                                className="cute-badge"
                                style={{ background: "var(--danger-soft)", color: "#a93241", borderColor: "#f2adb6" }}
                              >
                                Thiếu câu hỏi
                              </span>
                            )}
                            <span
                              className="cute-badge"
                              style={{ background: status.bg, color: status.color, borderColor: status.border }}
                            >
                              {status.label}
                            </span>
                          </div>
                        </div>

                        <p className={cardStyles.rowSubjectLine} style={{ color: accent.text }}>
                          {room.subjectName} · GV: {room.ownerName}
                        </p>

                        <p className={cardStyles.rowInfoLine}>
                          {room.questionCount} câu · {durationMin} phút · {room.participantCount}/{room.maxParticipants} thí sinh
                        </p>

                        <p className={cardStyles.rowInfoLine}>
                          Mở: {formatViDateTime(room.scheduledStartAt)} → Kết thúc: {formatViDateTime(room.scheduledCloseAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {hasMore && (
                <div ref={sentinelRef} className={cardStyles.loadMore} role="status" aria-live="polite">
                  <div className={cardStyles.loadDots} aria-hidden="true">
                    <span className={cardStyles.loadDot} />
                    <span className={cardStyles.loadDot} />
                    <span className={cardStyles.loadDot} />
                  </div>
                  <span>Đang tải thêm phòng thi...</span>
                </div>
              )}
            </>
          )}
        </div>

        <aside className={cardStyles.filterSidebar} aria-label="Tìm kiếm và lọc phòng thi">
          <h2 className={cardStyles.sidebarHeading}>Bộ lọc</h2>

          <div className={cardStyles.sidebarField}>
            <label htmlFor="teacher-room-search" className={cardStyles.sidebarLabel}>
              Tìm kiếm
            </label>
            <div className={cardStyles.searchWrap}>
              <span className={cardStyles.searchIcon} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="teacher-room-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Mã phòng, tên phòng, môn học..."
                className={cardStyles.searchInput}
              />
              {query && (
                <button
                  type="button"
                  className={cardStyles.searchClear}
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className={cardStyles.sidebarField}>
            <span className={cardStyles.sidebarLabel}>Trạng thái</span>
            <Dropdown
              value={filter}
              options={FILTER_OPTIONS}
              onChange={setFilter}
              ariaLabel="Lọc theo trạng thái phòng thi"
            />
          </div>

          <div
            style={{
              padding: "14px",
              borderRadius: 16,
              background: "var(--bg-cream)",
              border: "2px solid var(--border)",
              fontSize: "0.92rem",
              fontWeight: 700,
              color: "var(--ink)",
              display: "flex",
              flexDirection: "column",
              gap: 8,
            }}
          >
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span>Phòng của tôi</span>
              <strong style={{ color: "#1e78a8" }}>{myActiveSlots} / {maxRunningRooms}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 6, borderTop: "1.5px dashed var(--border-strong)" }}>
              <span>Toàn hệ thống</span>
              <strong style={{ color: systemActiveSlots >= maxRunningRooms ? "#b93b4b" : "#1d7a52" }}>
                {systemActiveSlots} / {maxRunningRooms}
              </strong>
            </div>
            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--ink-muted)", lineHeight: 1.45 }}>
              Tính cả <strong>Đang thi + Tạm dừng</strong>. Tối đa {ROOM_LIMITS.MAX_STUDENTS_PER_ROOM} SV/phòng · cách nhau ≥ {ROOM_LIMITS.MIN_ROOM_GAP_MINUTES} phút.
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

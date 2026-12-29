"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/Mascots";
import {
  formatRoomDurationMin,
  formatViDateTime,
  listRooms,
  ROOM_STATUS_META,
  useRoomsRealtime,
  type RoomStatus,
  type RoomSummary,
} from "@/lib/roomApi";
import { Dropdown, type DropdownOption } from "./Dropdown";
import styles from "./cards.module.css";

const PAGE_SIZE = 10;

const FILTER_OPTIONS: DropdownOption<"ALL" | RoomStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "RUNNING", label: "Đang thi", dotColor: "#6fd3a6" },
  { value: "PAUSED", label: "Tạm dừng", dotColor: "#f29d4b" },
  { value: "WAITING", label: "Chờ thi", dotColor: "#ffd966" },
  { value: "FINISHED", label: "Đã kết thúc", dotColor: "#79c7e6" },
  { value: "CLOSED", label: "Đã đóng", dotColor: "#d96b7a" },
];

const ACCENT_CYCLE = [
  { bg: "#fff2f6", text: "#c7486c", kind: "bear" },
  { bg: "#eaf7fd", text: "#1e78a8", kind: "cat" },
  { bg: "#fff8de", text: "#8f6706", kind: "bunny" },
  { bg: "#e9faf2", text: "#1d7a52", kind: "cat" },
] as const;

function ThumbMascot({ index }: { index: number }) {
  const kind = ACCENT_CYCLE[index % ACCENT_CYCLE.length].kind;
  if (kind === "cat") return <HachiCat size={66} />;
  if (kind === "bunny") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="happy" />;
}

export function RoomsGrid() {
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | RoomStatus>("ALL");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  const fetchRooms = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await listRooms({ scope: "STUDENT" });
      setRooms(res.rooms);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể tải danh sách phòng thi từ máy chủ.");
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchRooms(false);
  }, [fetchRooms]);

  useRoomsRealtime(() => {
    void fetchRooms(true);
  }, true);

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
    <div className={styles.page}>
      <div className={styles.pageTitleRow}>
        <h1 className={styles.pageTitle}>Phòng thi của bạn</h1>
      </div>

      <div className={styles.contentLayout}>
        <div>
          {loading ? (
            <div className={styles.emptyState}>
              <ChiiBear size={64} mood="study" />
              <p style={{ margin: 0 }}>Đang tải danh sách phòng thi...</p>
            </div>
          ) : error ? (
            <div className={styles.emptyState}>
              <ChiiBear size={68} mood="worried" />
              <p style={{ margin: 0, color: "#9b3342", fontWeight: 800 }}>{error}</p>
              <button type="button" className="cute-btn cute-btn-soft" onClick={() => void fetchRooms(false)}>
                Thử tải lại
              </button>
            </div>
          ) : filteredRooms.length === 0 ? (
            <div className={styles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy phòng thi phù hợp.</p>
            </div>
          ) : (
            <>
              <div className={styles.list}>
                {displayedRooms.map((room, idx) => {
                  const accent = ACCENT_CYCLE[idx % ACCENT_CYCLE.length];
                  const status = ROOM_STATUS_META[room.status];
                  const durationMin = formatRoomDurationMin(room.durationSeconds);

                  return (
                    <Link key={room.id} href={`/student/rooms/${room.id}`} className={`${styles.rowCard} animate-pop`}>
                      <div className={styles.rowThumb} style={{ background: accent.bg }}>
                        <ThumbMascot index={idx} />
                      </div>

                      <div className={styles.rowBody}>
                        <div className={styles.rowTitleLine}>
                          <h2 className={styles.rowTitle}>{room.title}</h2>
                          <span
                            className="cute-badge"
                            style={{ background: status.bg, color: status.color, borderColor: status.border }}
                          >
                            {status.label}
                          </span>
                        </div>

                        <p className={styles.rowSubjectLine} style={{ color: accent.text }}>
                          {room.subjectName}
                        </p>

                        <p className={styles.rowInfoLine}>
                          {room.questionCount} câu · {durationMin} phút
                          {room.myAttemptStatus === "SUBMITTED" || room.myAttemptStatus === "AUTO_SUBMITTED"
                            ? " · Đã nộp bài"
                            : ""}
                        </p>

                        <p className={styles.rowInfoLine}>
                          Mở: {formatViDateTime(room.scheduledStartAt)} → Kết thúc: {formatViDateTime(room.scheduledCloseAt)}
                        </p>
                      </div>
                    </Link>
                  );
                })}
              </div>

              {hasMore && (
                <div ref={sentinelRef} className={styles.loadMore} role="status" aria-live="polite">
                  <div className={styles.loadDots} aria-hidden="true">
                    <span className={styles.loadDot} />
                    <span className={styles.loadDot} />
                    <span className={styles.loadDot} />
                  </div>
                  <span>Đang tải thêm phòng thi...</span>
                </div>
              )}
            </>
          )}
        </div>

        <aside className={styles.filterSidebar} aria-label="Tìm kiếm và lọc phòng thi">
          <h2 className={styles.sidebarHeading}>Bộ lọc</h2>

          <div className={styles.sidebarField}>
            <label htmlFor="room-search" className={styles.sidebarLabel}>
              Tìm kiếm
            </label>
            <div className={styles.searchWrap}>
              <span className={styles.searchIcon} aria-hidden="true">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                  <circle cx="11" cy="11" r="8" />
                  <line x1="21" y1="21" x2="16.65" y2="16.65" />
                </svg>
              </span>
              <input
                id="room-search"
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Tên bài thi, môn học..."
                className={styles.searchInput}
              />
              {query && (
                <button
                  type="button"
                  className={styles.searchClear}
                  onClick={() => setQuery("")}
                  aria-label="Xóa từ khóa tìm kiếm"
                >
                  ✕
                </button>
              )}
            </div>
          </div>

          <div className={styles.sidebarField}>
            <span className={styles.sidebarLabel}>Trạng thái</span>
            <Dropdown
              value={filter}
              options={FILTER_OPTIONS}
              onChange={setFilter}
              ariaLabel="Lọc theo trạng thái phòng thi"
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

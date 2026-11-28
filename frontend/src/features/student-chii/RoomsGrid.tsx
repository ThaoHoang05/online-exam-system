"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ChiiDropdown, type DropdownOption } from "./ChiiDropdown";
import { ACCENT_STYLES, ROOM_STATUS_META, STUDENT_ROOMS, type RoomStatus } from "./data";
import styles from "./chii-cards.module.css";

const PAGE_SIZE = 10;

const FILTER_OPTIONS: DropdownOption<"ALL" | RoomStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "OPEN", label: "Đang mở", dotColor: "#6fd3a6" },
  { value: "UPCOMING", label: "Sắp diễn ra", dotColor: "#ffd966" },
  { value: "DONE", label: "Đã nộp bài", dotColor: "#79c7e6" },
  { value: "ENDED", label: "Đã kết thúc", dotColor: "#b8a39c" },
];

function ThumbMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={66} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="happy" />;
}

export function RoomsGrid() {
  const [filter, setFilter] = useState<"ALL" | RoomStatus>("ALL");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loadingMore, setLoadingMore] = useState(false);
  const sentinelRef = useRef<HTMLDivElement>(null);

  // Filter & sort strictly oldest -> newest by openAtTs
  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return STUDENT_ROOMS.filter((room) => {
      const matchStatus = filter === "ALL" || room.status === filter;
      const matchQuery =
        !q ||
        room.name.toLowerCase().includes(q) ||
        room.subject.toLowerCase().includes(q);
      return matchStatus && matchQuery;
    }).sort((a, b) => a.openAtTs - b.openAtTs);
  }, [filter, query]);

  const displayedRooms = filteredRooms.slice(0, visibleCount);
  const hasMore = visibleCount < filteredRooms.length;

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [filter, query]);

  useEffect(() => {
    if (!hasMore || loadingMore) return;
    const node = sentinelRef.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          setLoadingMore(true);
          window.setTimeout(() => {
            setVisibleCount((prev) => Math.min(prev + PAGE_SIZE, filteredRooms.length));
            setLoadingMore(false);
          }, 360);
        }
      },
      { rootMargin: "120px" }
    );

    observer.observe(node);
    return () => observer.disconnect();
  }, [hasMore, loadingMore, filteredRooms.length]);

  return (
    <div className={styles.page}>
      <div className={styles.pageTitleRow}>
        <h1 className={styles.pageTitle}>Phòng thi của bạn</h1>
      </div>

      <div className={styles.contentLayout}>
        <div>
          {filteredRooms.length === 0 ? (
            <div className={styles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy phòng thi phù hợp.</p>
            </div>
          ) : (
            <>
              <div className={styles.list}>
                {displayedRooms.map((room) => {
                  const accent = ACCENT_STYLES[room.accent];
                  const status = ROOM_STATUS_META[room.status];

                  return (
                    <Link key={room.id} href={`/student/rooms/${room.id}`} className={`${styles.rowCard} animate-pop`}>
                      <div className={styles.rowThumb} style={{ background: accent.bg }}>
                        <ThumbMascot accent={room.accent} />
                      </div>

                      <div className={styles.rowBody}>
                        <div className={styles.rowTitleLine}>
                          <h2 className={styles.rowTitle}>{room.name}</h2>
                          <span
                            className="cute-badge"
                            style={{ background: status.bg, color: status.color, borderColor: status.border }}
                          >
                            {status.label}
                          </span>
                        </div>

                        <p className={styles.rowSubjectLine} style={{ color: accent.text }}>
                          {room.subject}
                        </p>

                        <p className={styles.rowInfoLine}>
                          {room.numQuestions} câu · {room.durationMin} phút
                        </p>

                        <p className={styles.rowInfoLine}>
                          Thời gian mở: {room.openAt}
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
            <ChiiDropdown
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

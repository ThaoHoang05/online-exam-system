"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ChiiBear, HachiCat, UsaBunny } from "@/components/mascot/ChiikawaMascots";
import { ChiiDropdown, type DropdownOption } from "@/features/student-chii/ChiiDropdown";
import { ACCENT_STYLES } from "@/features/student-chii/data";
import cardStyles from "@/features/student-chii/chii-cards.module.css";
import {
  INITIAL_TEACHER_ROOMS,
  loadTeacherRooms,
  OTHER_LECTURERS_RUNNING_ROOMS,
  SYSTEM_MAX_RUNNING_ROOMS,
  TEACHER_ROOM_STATUS_META,
  type TeacherRoom,
  type TeacherRoomStatus,
} from "./teacherData";

const PAGE_SIZE = 10;

const FILTER_OPTIONS: DropdownOption<"ALL" | TeacherRoomStatus>[] = [
  { value: "ALL", label: "Tất cả trạng thái", dotColor: "#c9b5ae" },
  { value: "RUNNING", label: "Đang thi", dotColor: "#6fd3a6" },
  { value: "WAITING", label: "Chờ mở", dotColor: "#ffd966" },
  { value: "CLOSED", label: "Đã kết thúc", dotColor: "#79c7e6" },
];

function ThumbMascot({ accent }: { accent: string }) {
  if (accent === "blue" || accent === "mint") return <HachiCat size={66} />;
  if (accent === "yellow" || accent === "lavender") return <UsaBunny size={66} />;
  return <ChiiBear size={66} mood="study" />;
}

export function TeacherRoomsGrid() {
  const [rooms, setRooms] = useState<TeacherRoom[]>(INITIAL_TEACHER_ROOMS);
  const [filter, setFilter] = useState<"ALL" | TeacherRoomStatus>("ALL");
  const [query, setQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setRooms(loadTeacherRooms());
  }, []);

  const myRunningCount = useMemo(
    () => rooms.filter((r) => r.status === "RUNNING").length,
    [rooms]
  );
  const systemRunningCount = myRunningCount + OTHER_LECTURERS_RUNNING_ROOMS;

  const filteredRooms = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rooms
      .filter((room) => {
        const matchStatus = filter === "ALL" || room.status === filter;
        const matchQuery =
          !q ||
          room.name.toLowerCase().includes(q) ||
          room.subjectName.toLowerCase().includes(q) ||
          room.code.toLowerCase().includes(q);
        return matchStatus && matchQuery;
      })
      .sort((a, b) => a.openAtTs - b.openAtTs);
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
        <h1 className={cardStyles.pageTitle}>Phòng thi của tôi</h1>
        <Link href="/teacher/rooms/create" className="cute-btn cute-btn-primary">
          + Tạo phòng thi
        </Link>
      </div>

      <div className={cardStyles.contentLayout}>
        <div>
          {filteredRooms.length === 0 ? (
            <div className={cardStyles.emptyState}>
              <ChiiBear size={68} mood="sleepy" />
              <p style={{ margin: 0 }}>Không tìm thấy phòng thi phù hợp.</p>
            </div>
          ) : (
            <>
              <div className={cardStyles.list}>
                {displayedRooms.map((room) => {
                  const accent = ACCENT_STYLES[room.accent];
                  const status = TEACHER_ROOM_STATUS_META[room.status];
                  const activeStudents = room.students.filter((s) => !s.kicked).length;

                  return (
                    <Link
                      key={room.id}
                      href={`/teacher/rooms/${room.id}`}
                      className={`${cardStyles.rowCard} animate-pop`}
                    >
                      <div className={cardStyles.rowThumb} style={{ background: accent.bg }}>
                        <ThumbMascot accent={room.accent} />
                      </div>

                      <div className={cardStyles.rowBody}>
                        <div className={cardStyles.rowTitleLine}>
                          <h2 className={cardStyles.rowTitle}>{room.name}</h2>
                          <span
                            className="cute-badge"
                            style={{ background: status.bg, color: status.color, borderColor: status.border }}
                          >
                            {status.label}
                          </span>
                        </div>

                        <p className={cardStyles.rowSubjectLine} style={{ color: accent.text }}>
                          {room.subjectName}
                        </p>

                        <p className={cardStyles.rowInfoLine}>
                          {room.numQuestions} câu · {room.durationMin} phút · {activeStudents}/{room.maxParticipants} thí sinh
                        </p>

                        <p className={cardStyles.rowInfoLine}>
                          Thời gian mở: {room.openAt}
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
                placeholder="Tên phòng, môn học..."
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
            <ChiiDropdown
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
              <strong style={{ color: "#1e78a8" }}>{myRunningCount} / {SYSTEM_MAX_RUNNING_ROOMS}</strong>
            </div>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", paddingTop: 6, borderTop: "1.5px dashed var(--border-strong)" }}>
              <span>Toàn hệ thống</span>
              <strong style={{ color: systemRunningCount >= SYSTEM_MAX_RUNNING_ROOMS ? "#b93b4b" : "#1d7a52" }}>
                {systemRunningCount} / {SYSTEM_MAX_RUNNING_ROOMS}
              </strong>
            </div>
            <div style={{ fontSize: "0.8rem", fontWeight: 600, color: "var(--ink-muted)" }}>
              Đang thi · Tối đa 50 SV / phòng
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}

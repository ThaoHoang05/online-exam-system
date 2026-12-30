"use client";

import { useEffect, useState } from "react";
import { manageCatalog, type CatalogChapter, type CatalogSubject, type CatalogTopic } from "@/lib/questionBankApi";
import tStyles from "@/features/teacher/teacher.module.css";

function moveItem<T>(list: T[], fromIdx: number, toIdx: number): T[] {
  if (fromIdx === toIdx || fromIdx < 0 || toIdx < 0 || fromIdx >= list.length || toIdx >= list.length) return list;
  const copy = list.slice();
  const [item] = copy.splice(fromIdx, 1);
  copy.splice(toIdx, 0, item);
  return copy;
}

export function SubjectEditModal({
  subject,
  onClose,
  onChanged,
}: {
  subject: CatalogSubject;
  onClose: () => void;
  onChanged: () => Promise<void>;
}) {
  const [subjectName, setSubjectName] = useState(subject.name);
  const [chapters, setChapters] = useState<CatalogChapter[]>(subject.chapters);

  useEffect(() => {
    setSubjectName(subject.name);
    setChapters(subject.chapters);
  }, [subject.name, subject.chapters]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  // Double-click inline rename state
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingValue, setEditingValue] = useState("");

  // Add chapter / topic inputs
  const [addingChapter, setAddingChapter] = useState(false);
  const [newChapterName, setNewChapterName] = useState("");
  const [addingTopicFor, setAddingTopicFor] = useState<string | null>(null);
  const [newTopicName, setNewTopicName] = useState("");

  // Drag & drop state
  const [dragChapterIdx, setDragChapterIdx] = useState<number | null>(null);
  const [dragTopic, setDragTopic] = useState<{ chapterId: string; idx: number } | null>(null);

  const flash = (msg: string) => {
    setError(null);
    setToast(msg);
    window.setTimeout(() => setToast(null), 2600);
  };

  async function saveSubjectName() {
    const trimmed = subjectName.trim();
    if (!trimmed || trimmed === subject.name) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({ op: "update", topicId: subject.id, name: trimmed });
      await onChanged();
      flash("Đã cập nhật tên môn học.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể đổi tên môn học.");
    } finally {
      setBusy(false);
    }
  }

  async function commitRename(id: string, currentName: string) {
    const trimmed = editingValue.trim();
    setEditingId(null);
    if (!trimmed || trimmed === currentName) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({ op: "update", topicId: id, name: trimmed });
      setChapters((prev) =>
        prev.map((ch) =>
          ch.id === id
            ? { ...ch, name: trimmed }
            : { ...ch, topics: ch.topics.map((t) => (t.id === id ? { ...t, name: trimmed } : t)) }
        )
      );
      await onChanged();
      flash("Đã đổi tên.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể đổi tên.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddChapter() {
    const trimmed = newChapterName.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({
        op: "create",
        kind: "CHAPTER",
        parentId: subject.id,
        name: trimmed,
        sortOrder: chapters.length + 1,
      });
      setNewChapterName("");
      setAddingChapter(false);
      await onChanged();
      flash("Đã thêm chương mới.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể thêm chương.");
    } finally {
      setBusy(false);
    }
  }

  async function handleAddTopic(chapterId: string, existingCount: number) {
    const trimmed = newTopicName.trim();
    if (!trimmed) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({
        op: "create",
        kind: "TOPIC",
        parentId: chapterId,
        name: trimmed,
        sortOrder: existingCount + 1,
      });
      setNewTopicName("");
      setAddingTopicFor(null);
      await onChanged();
      flash("Đã thêm chủ đề mới.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể thêm chủ đề.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteChapter(ch: CatalogChapter) {
    if (!window.confirm(`Xóa chương "${ch.name}"? Không thể khôi phục.`)) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({ op: "delete", topicId: ch.id });
      setChapters((prev) => prev.filter((c) => c.id !== ch.id));
      await onChanged();
      flash(`Đã xóa "${ch.name}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể xóa chương đang có chủ đề/câu hỏi.");
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTopic(chapterId: string, tp: CatalogTopic) {
    if (!window.confirm(`Xóa chủ đề "${tp.name}"? Không thể khôi phục.`)) return;
    setBusy(true);
    setError(null);
    try {
      await manageCatalog({ op: "delete", topicId: tp.id });
      setChapters((prev) =>
        prev.map((c) => (c.id === chapterId ? { ...c, topics: c.topics.filter((t) => t.id !== tp.id) } : c))
      );
      await onChanged();
      flash(`Đã xóa "${tp.name}".`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể xóa chủ đề đang có câu hỏi.");
    } finally {
      setBusy(false);
    }
  }

  async function persistChapterOrder(next: CatalogChapter[]) {
    setChapters(next);
    setError(null);
    try {
      await Promise.all(
        next.map((ch, idx) =>
          manageCatalog({ op: "update", topicId: ch.id, name: ch.name, sortOrder: idx + 1 })
        )
      );
      await onChanged();
      flash("Đã lưu thứ tự chương.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu thứ tự chương.");
    }
  }

  async function persistTopicOrder(chapterId: string, nextTopics: CatalogTopic[]) {
    setChapters((prev) => prev.map((c) => (c.id === chapterId ? { ...c, topics: nextTopics } : c)));
    setError(null);
    try {
      await Promise.all(
        nextTopics.map((tp, idx) =>
          manageCatalog({ op: "update", topicId: tp.id, name: tp.name, sortOrder: idx + 1 })
        )
      );
      await onChanged();
      flash("Đã lưu thứ tự chủ đề.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Không thể lưu thứ tự chủ đề.");
    }
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Chỉnh sửa môn học ${subject.name}`}
      style={{
        position: "fixed",
        inset: 0,
        background: "rgba(38, 25, 22, 0.5)",
        display: "grid",
        placeItems: "center",
        zIndex: 92,
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div
        className={`${tStyles.formCard} animate-pop`}
        style={{ width: "100%", maxWidth: 820, maxHeight: "90dvh", overflowY: "auto", gap: 14 }}
      >
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12 }}>
          <h2 style={{ margin: 0, fontSize: "1.25rem", fontWeight: 900 }}>Chỉnh sửa môn học</h2>
          <button type="button" className={tStyles.smallBtn} onClick={onClose} disabled={busy}>
            ✕ Đóng
          </button>
        </div>

        <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
          <label className={tStyles.field} style={{ flex: 1, minWidth: 240 }}>
            <span className={tStyles.label}>Tên môn học</span>
            <input
              className={tStyles.input}
              value={subjectName}
              onChange={(e) => setSubjectName(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") void saveSubjectName();
              }}
            />
          </label>
          <button
            type="button"
            className="cute-btn cute-btn-blue"
            disabled={busy || !subjectName.trim() || subjectName.trim() === subject.name}
            onClick={() => void saveSubjectName()}
          >
            Đổi tên môn
          </button>
          <button
            type="button"
            className="cute-btn cute-btn-primary"
            disabled={busy}
            onClick={() => setAddingChapter((v) => !v)}
          >
            + Thêm chương
          </button>
        </div>

        <p style={{ margin: 0, fontSize: "0.84rem", fontWeight: 700, color: "var(--ink-muted)" }}>
          Mẹo: Kéo thả tay cầm <strong>⋮⋮</strong> để sắp xếp thứ tự chương / chủ đề · <strong>Nhấp đúp vào tên</strong> để sửa nhanh (Enter để lưu, Esc để hủy).
        </p>

        {toast && <div className={tStyles.alertSuccess}>{toast}</div>}
        {error && (
          <div className={tStyles.alertWarn} role="alert">
            <span>{error}</span>
          </div>
        )}

        {addingChapter && (
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              className={tStyles.input}
              style={{ flex: 1 }}
              value={newChapterName}
              onChange={(e) => setNewChapterName(e.target.value)}
              placeholder="Nhập tên chương mới..."
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") void handleAddChapter();
                if (e.key === "Escape") setAddingChapter(false);
              }}
            />
            <button type="button" className="cute-btn cute-btn-primary" disabled={busy} onClick={() => void handleAddChapter()}>
              Lưu
            </button>
          </div>
        )}

        <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          {chapters.map((ch, chIdx) => (
            <div
              key={ch.id}
              draggable
              onDragStart={(e) => {
                if (dragTopic) return;
                setDragChapterIdx(chIdx);
                e.dataTransfer.effectAllowed = "move";
              }}
              onDragOver={(e) => {
                if (dragChapterIdx === null || dragTopic) return;
                e.preventDefault();
              }}
              onDrop={(e) => {
                if (dragChapterIdx === null || dragTopic) return;
                e.preventDefault();
                const from = dragChapterIdx;
                setDragChapterIdx(null);
                if (from !== chIdx) {
                  void persistChapterOrder(moveItem(chapters, from, chIdx));
                }
              }}
              onDragEnd={() => setDragChapterIdx(null)}
              style={{
                borderRadius: 16,
                background: "#fcf8f4",
                border: `1.5px solid ${dragChapterIdx === chIdx ? "#79c7e6" : "#e6d8cf"}`,
                padding: 14,
                display: "flex",
                flexDirection: "column",
                gap: 10,
                opacity: dragChapterIdx === chIdx ? 0.65 : 1,
              }}
            >
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                  <span
                    title="Kéo thả để đổi thứ tự chương"
                    style={{ cursor: "grab", color: "#9c877e", fontWeight: 900, userSelect: "none", fontSize: "1.1rem" }}
                  >
                    ⋮⋮
                  </span>
                  {editingId === ch.id ? (
                    <input
                      className={tStyles.input}
                      style={{ flex: 1, padding: "5px 10px" }}
                      value={editingValue}
                      autoFocus
                      onChange={(e) => setEditingValue(e.target.value)}
                      onBlur={() => void commitRename(ch.id, ch.name)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") void commitRename(ch.id, ch.name);
                        if (e.key === "Escape") setEditingId(null);
                      }}
                    />
                  ) : (
                    <span
                      title="Nhấp đúp để đổi tên chương"
                      onDoubleClick={() => {
                        setEditingId(ch.id);
                        setEditingValue(ch.name);
                      }}
                      style={{ fontWeight: 900, fontSize: "1rem", cursor: "text", overflowWrap: "anywhere" }}
                    >
                      {ch.name}
                    </span>
                  )}
                </div>

                <div style={{ display: "inline-flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                    style={{ padding: "4px 12px", fontSize: "0.82rem" }}
                    onClick={() => {
                      setAddingTopicFor(addingTopicFor === ch.id ? null : ch.id);
                      setNewTopicName("");
                    }}
                  >
                    + Thêm chủ đề
                  </button>
                  <button
                    type="button"
                    className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                    style={{ padding: "4px 10px", fontSize: "0.82rem" }}
                    title="Xóa chương"
                    disabled={busy}
                    onClick={() => void handleDeleteChapter(ch)}
                  >
                    ✕
                  </button>
                </div>
              </div>

              {addingTopicFor === ch.id && (
                <div style={{ display: "flex", gap: 8, paddingLeft: 24 }}>
                  <input
                    className={tStyles.input}
                    style={{ flex: 1, padding: "6px 10px" }}
                    value={newTopicName}
                    onChange={(e) => setNewTopicName(e.target.value)}
                    placeholder="Tên chủ đề mới..."
                    autoFocus
                    onKeyDown={(e) => {
                      if (e.key === "Enter") void handleAddTopic(ch.id, ch.topics.length);
                      if (e.key === "Escape") setAddingTopicFor(null);
                    }}
                  />
                  <button
                    type="button"
                    className={`${tStyles.smallBtn} ${tStyles.smallBtnBlue}`}
                    disabled={busy}
                    onClick={() => void handleAddTopic(ch.id, ch.topics.length)}
                  >
                    Lưu
                  </button>
                </div>
              )}

              <div style={{ display: "flex", flexDirection: "column", gap: 6, paddingLeft: 24 }}>
                {ch.topics.map((tp, tIdx) => (
                  <div
                    key={tp.id}
                    draggable
                    onDragStart={(e) => {
                      e.stopPropagation();
                      setDragTopic({ chapterId: ch.id, idx: tIdx });
                      e.dataTransfer.effectAllowed = "move";
                    }}
                    onDragOver={(e) => {
                      if (!dragTopic || dragTopic.chapterId !== ch.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                    }}
                    onDrop={(e) => {
                      if (!dragTopic || dragTopic.chapterId !== ch.id) return;
                      e.preventDefault();
                      e.stopPropagation();
                      const from = dragTopic.idx;
                      setDragTopic(null);
                      if (from !== tIdx) {
                        void persistTopicOrder(ch.id, moveItem(ch.topics, from, tIdx));
                      }
                    }}
                    onDragEnd={() => setDragTopic(null)}
                    style={{
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      gap: 8,
                      padding: "7px 12px",
                      borderRadius: 12,
                      background: "#fff",
                      border: `1.5px solid ${dragTopic?.chapterId === ch.id && dragTopic.idx === tIdx ? "#79c7e6" : "#eadfd8"}`,
                    }}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 8, flex: 1, minWidth: 0 }}>
                      <span
                        title="Kéo thả để đổi thứ tự chủ đề"
                        style={{ cursor: "grab", color: "#b39f97", fontWeight: 900, userSelect: "none" }}
                      >
                        ⋮⋮
                      </span>
                      {editingId === tp.id ? (
                        <input
                          className={tStyles.input}
                          style={{ flex: 1, padding: "4px 8px", fontSize: "0.9rem" }}
                          value={editingValue}
                          autoFocus
                          onChange={(e) => setEditingValue(e.target.value)}
                          onBlur={() => void commitRename(tp.id, tp.name)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") void commitRename(tp.id, tp.name);
                            if (e.key === "Escape") setEditingId(null);
                          }}
                        />
                      ) : (
                        <span
                          title="Nhấp đúp để đổi tên chủ đề"
                          onDoubleClick={() => {
                            setEditingId(tp.id);
                            setEditingValue(tp.name);
                          }}
                          style={{ fontWeight: 700, fontSize: "0.92rem", cursor: "text", overflowWrap: "anywhere" }}
                        >
                          {tp.name}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      className={`${tStyles.smallBtn} ${tStyles.smallBtnDanger}`}
                      style={{ padding: "2px 8px", fontSize: "0.78rem" }}
                      title="Xóa chủ đề"
                      disabled={busy}
                      onClick={() => void handleDeleteTopic(ch.id, tp)}
                    >
                      ✕
                    </button>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

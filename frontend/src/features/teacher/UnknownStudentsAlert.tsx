"use client";

import { useEffect, useState } from "react";
import { checkRosterCodes, ROOM_LIMITS } from "@/lib/roomApi";
import styles from "./teacher.module.css";

/** Báo MSSV nhập sai ngay khi giảng viên vừa nhập hoặc chọn file, không đợi bấm gửi. */
export function UnknownStudentsAlert({
  rows,
  fromFile,
}: {
  rows: Array<{ studentCode: string; row?: number }>;
  fromFile: boolean;
}) {
  const [unknown, setUnknown] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (rows.length === 0 || rows.length > ROOM_LIMITS.MAX_STUDENTS_PER_BATCH) return;
    let stale = false;
    const timer = setTimeout(() => {
      checkRosterCodes(rows.map((r) => r.studentCode))
        .then((codes) => {
          if (!stale) setUnknown(new Set(codes));
        })
        // Kiểm tra sớm lỗi thì bỏ qua: máy chủ vẫn kiểm tra lại khi gửi
        .catch(() => {});
    }, 500);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [rows]);

  // Lọc theo danh sách hiện tại để MSSV vừa sửa biến mất ngay
  const wrong = rows.filter((r) => unknown.has(r.studentCode));
  if (wrong.length === 0) return null;

  return (
    <div className={styles.alertWarn} role="alert">
      <span>
        Có {wrong.length} MSSV không tồn tại hoặc tài khoản chưa hoạt động:{" "}
        <strong>
          {wrong.map((r) => (fromFile && r.row ? `${r.studentCode} (dòng ${r.row})` : r.studentCode)).join(", ")}
        </strong>
        . Hãy sửa lại trước khi gửi.
      </span>
    </div>
  );
}

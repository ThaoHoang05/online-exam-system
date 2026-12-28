# Cơ sở dữ liệu mới — `database/new_migrations`

Bộ migration này thay thế thiết kế cũ **21 bảng → 10 bảng** cho hệ thống thi trắc nghiệm trực tuyến **ChiiExam** (PostgreSQL 13+, tương thích Supabase).

Mục tiêu thiết kế:
- **Gọn & chịu tải tốt**: giảm mạnh số bảng và phép `JOIN` khi phát đề / chấm bài cho 5 phòng × 50 sinh viên (~250 thí sinh đồng thời).
- **Khớp 100% nghiệp vụ & giao diện ChiiExam** đã chốt (3 vai trò: `STUDENT`, `TEACHER` / *Giảng viên*, `ADMIN`).
- **Tương thích ngược với `backend/auth.js` & `backend/test/harness.js`**: không phải sửa mã nguồn xác thực/phiên đã hoàn thiện.
- **Sẵn chỗ cho câu hỏi tham số hóa theo MSSV** (`param_spec` ở bảng `questions` và `param_values` ở bảng `attempts`).

> [!CAUTION]
> File `000_drop_old_schema.sql` là **phá hủy dữ liệu** (`DROP TABLE ... CASCADE` toàn bộ 21 bảng cũ và `DROP SCHEMA private CASCADE`). Chỉ chạy trên môi trường dev/staging hoặc sau khi đã sao lưu bằng `pg_dump`.

---

## 1. Thứ tự các file migration

| File | Mục đích | Bảng / Đối tượng tạo |
|---|---|---|
| `000_drop_old_schema.sql` | Xóa sạch toàn bộ schema cũ (`public` & `private`) | *(chỉ `DROP`, không tạo bảng)* |
| `001_identity_and_catalog.sql` | Danh tính, phiên, cây môn học, cấu hình hệ thống | `users`, `user_sessions`, `topics`, `system_settings` |
| `002_questions_and_rooms.sql` | Ngân hàng câu hỏi (2 kho riêng), phòng thi & danh sách thí sinh | `questions`, `exam_rooms`, `room_participants` |
| `003_attempts_and_answers.sql` | Lượt thi/luyện tập, bản chụp đề & đáp án từng câu | `attempts`, `attempt_answers` |
| `004_audit_and_security.sql` | Nhật ký hoạt động (chuỗi HMAC) & khóa quyền RLS | `audit_logs`, RLS + `REVOKE ALL` |
| `005_seed_admin.sql` | Tạo tài khoản `ADMIN` đầu tiên qua biến môi trường `psql` | 1 dòng `public.users` (`role = 'ADMIN'`) |

---

## 2. Cách chạy migration bằng `psql` (Windows PowerShell)

```powershell
# 1. Đặt thông tin kết nối & tài khoản admin đầu tiên
$env:PGPASSWORD = "<database-password>"
$env:ADMIN_LOGIN = "admin"
$env:ADMIN_PASSWORD = "<strong-admin-password>"

# 2. (Tùy chọn) Sao lưu DB cũ trước khi drop
pg_dump -h <host> -p <port> -U <user> -d <database> -Fc -f backup_before_new_schema.dump

# 3. Xóa schema cũ
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 -f database/new_migrations/000_drop_old_schema.sql

# 4. Tạo schema mới (từng file trong một transaction)
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 --single-transaction -f database/new_migrations/001_identity_and_catalog.sql
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 --single-transaction -f database/new_migrations/002_questions_and_rooms.sql
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 --single-transaction -f database/new_migrations/003_attempts_and_answers.sql
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 --single-transaction -f database/new_migrations/004_audit_and_security.sql
psql -h <host> -p <port> -U <user> -d <database> -v ON_ERROR_STOP=1 --single-transaction -f database/new_migrations/005_seed_admin.sql

# 5. Xóa biến môi trường chứa mật khẩu
Remove-Item Env:PGPASSWORD, Env:ADMIN_LOGIN, Env:ADMIN_PASSWORD
```

### Kiểm tra nhanh sau khi chạy
```sql
SELECT tablename
FROM pg_tables
WHERE schemaname = 'public'
ORDER BY tablename;
```
Kết quả mong đợi đúng **10 bảng**: `attempt_answers`, `attempts`, `audit_logs`, `exam_rooms`, `questions`, `room_participants`, `system_settings`, `topics`, `user_sessions`, `users`.

---

## 3. Sơ đồ quan hệ giữa 10 bảng

```
users ──┬──< user_sessions
        ├──< exam_rooms (owner_id) ──< room_participants >── users
        ├──< questions (author_id)
        ├──< attempts (user_id) ──< attempt_answers
        └──< audit_logs (actor_user_id)

topics (cây tự tham chiếu parent_id: SUBJECT -> CHAPTER -> TOPIC)
        ├──< questions (topic_id)
        ├──< exam_rooms (subject_id)
        └──< attempts (topic_id, dùng cho PRACTICE)

system_settings (key-value độc lập cho cấu hình Admin)
```

---

## 4. Từ điển chi tiết 10 bảng

### 4.1. `users`
Lưu tài khoản Sinh viên, Giảng viên và Admin. Đã gộp sẵn toàn bộ cột từ `007_auth.sql`.
- `login_name` (`text`, UNIQUE không phân biệt hoa thường): tên đăng nhập.
- `email` (`text`, UNIQUE nếu `NOT NULL`, không phân biệt hoa thường).
- `student_no` (`text`, UNIQUE nếu `NOT NULL`): MSSV cho sinh viên, `NULL` với Giảng viên/Admin.
- `display_name` (`text`): họ và tên hiển thị.
- `password_hash` (`text`): chuỗi băm `bcrypt` (tuyệt đối không lưu mật khẩu rõ).
- `role` (`'ADMIN' | 'TEACHER' | 'STUDENT'`).
- `status`:
  - `'ACTIVE'`: hoạt động bình thường.
  - `'PENDING'`: Giảng viên mới đăng ký chờ Admin duyệt.
  - `'LOCKED'`: bị Admin khóa tài khoản.
  - `'DISABLED'`: ngừng sử dụng.
- `failed_login_count`, `first_failed_at`, `locked_until`: bộ đếm khóa tạm 15 phút sau 5 lần sai mật khẩu.
- `must_change_password`, `password_changed_at`: ép đổi mật khẩu lần đầu và vô hiệu hóa phiên cũ khi đổi.

### 4.2. `user_sessions`
Mỗi tài khoản chỉ có **tối đa 1 phiên chưa bị thu hồi** (`UNIQUE (user_id) WHERE revoked_at IS NULL`).
- `token_hash` (`bytea`, UNIQUE): chỉ lưu `SHA-256(token)`, không lưu token gốc.
- `expires_at`, `last_seen_at`, `revoked_at`, `revoke_reason` (`NEW_LOGIN`, `LOGOUT`, `EXPIRED`, `PASSWORD_CHANGED`, `ACCOUNT_LOCKED`), `client_ip`.

### 4.3. `topics`
Cây danh mục 3 cấp trong một bảng duy nhất:
- `kind = 'SUBJECT'` (`parent_id IS NULL`): Môn học (vd: *Lập trình mạng*).
- `kind = 'CHAPTER'` (`parent_id -> SUBJECT`): Chương (vd: *Chương 1: Tổng quan Socket*).
- `kind = 'TOPIC'` (`parent_id -> CHAPTER`): Chủ đề nhỏ (vd: *1. Khái niệm socket*).
- `sort_order`: giữ đúng thứ tự chương/chủ đề trên giao diện.

### 4.4. `questions`
Tách biệt rõ **2 ngân hàng đề** bằng cột `bank`:
- `bank = 'EXAM'`: kho **Đề thi (riêng tư)**, chỉ dùng để rút đề cho các phòng thi chính thức.
- `bank = 'PRACTICE'`: kho **Luyện tập (công khai)**, hiển thị cho sinh viên tự ôn theo chủ đề.
- `difficulty`: `'EASY' | 'MEDIUM' | 'HARD'`.
- `question_type`: `'SINGLE_CHOICE' | 'MULTIPLE_CHOICE' | 'NUMERIC'`.
- `content_blocks` (`jsonb`): mảng khối nội dung trộn văn bản, code, ảnh:
  ```json
  [
    { "type": "text", "value": "Đoạn code sau trả về gì khi peer đóng kết nối?" },
    { "type": "code", "lang": "c", "value": "ssize_t n = recv(fd, buf, sizeof(buf), 0);" }
  ]
  ```
- `options` (`jsonb`): mảng động **từ 2 đến 8+ phương án (`A–H`)**:
  ```json
  [
    { "id": "o1", "content": [{ "type": "text", "value": "0 (EOF / FIN)" }] },
    { "id": "o2", "content": [{ "type": "text", "value": "-1 với errno = EAGAIN" }] },
    { "id": "o3", "content": [{ "type": "text", "value": "Ném ngoại lệ EOFException" }] },
    { "id": "o4", "content": [{ "type": "text", "value": "Tự đóng listening socket" }] },
    { "id": "o5", "content": [{ "type": "text", "value": "Chờ vô hạn" }] }
  ]
  ```
  *Không lưu chữ cái cố định `A/B/C/D` trong `options` — thứ tự & chữ cái sẽ được gán sau khi tráo đề cho từng sinh viên.*
- `answer_key` (`jsonb`, chỉ backend đọc):
  - Trắc nghiệm: `{ "optionIds": ["o1"] }`
  - Điền số: `{ "value": 62, "tolerance": 0 }`
- `param_spec` (`jsonb`): cấu hình **câu hỏi tham số hóa theo MSSV** (mặc định `'{}'` nếu là câu thường):
  ```json
  {
    "mode": "MSSV",
    "vars": {
      "a": { "source": "mssv_last2", "mod": 200, "add": 10 },
      "p": { "source": "mssv_digit_sum", "min": 22, "max": 29 }
    },
    "answer_expr": "2^(32 - p) - 2",
    "tolerance": 0
  }
  ```
- `visibility`: `'VISIBLE' | 'HIDDEN'`. Câu có `used_in_exam = true` **chỉ được ẩn (`HIDDEN`), không xóa hẳn** để bảo toàn lịch sử thi.

### 4.5. `exam_rooms`
- `room_code` (UNIQUE), `title`, `owner_id`, `subject_id` (nullable để giữ tương thích với `harness.js`).
- `status`: `'WAITING' | 'RUNNING' | 'PAUSED' | 'FINISHED' | 'CLOSED'`.
- `scheduled_start_at`, `scheduled_close_at`, `started_at`, `ends_at`, `duration_seconds`, `extra_seconds`.
- `draw_lead_minutes`: thời điểm rút & niêm phong đề trước giờ mở (`5`–`15`, mặc định `10`).
- `shuffle_questions`: đảo thứ tự câu hỏi và đáp án.
- `allow_review`: cho phép sinh viên xem lại chi tiết bài làm sau khi nộp hay không.
- `max_participants`: tối đa `50` thí sinh / phòng.
- `matrix_config` (`jsonb`): ma trận chủ đề × độ khó:
  ```json
  [
    { "topicId": "<uuid>", "easy": 2, "medium": 2, "hard": 1 }
  ]
  ```

### 4.6. `room_participants`
Danh sách thí sinh được Giảng viên thêm vào phòng (thủ công hoặc import Excel `Tên | MSSV | Email`).
- Ràng buộc `UNIQUE (room_id, user_id)` chống thêm trùng.
- Đối chiếu **MSSV + Họ tên** với bảng `users`; email trong file Excel có thể trống hoặc khác.
- `status`: `'REGISTERED' | 'JOINED' | 'KICKED'`.
- `extra_seconds`: thời gian cộng bù riêng cho 1 thí sinh (nếu có sự cố cá nhân).

### 4.7. `attempts`
Lưu chung cả **Thi chính thức (`kind = 'EXAM'`)** và **Luyện tập (`kind = 'PRACTICE'`)**:
- Ràng buộc FK kép `(room_id, user_id) -> room_participants` đảm bảo chỉ thí sinh có trong danh sách phòng mới có lượt thi `EXAM`.
- `UNIQUE (room_id, user_id) WHERE kind = 'EXAM'`: mỗi SV chỉ có 1 bài thi / phòng.
- `status`:
  - `'READY'`: đề đã được rút & tráo sẵn trước giờ thi.
  - `'IN_PROGRESS'`: đang làm bài (không hết hạn phiên trong `auth.js`).
  - `'SUBMITTED' | 'AUTO_SUBMITTED' | 'CANCELLED'`.
- `paper_fingerprint`: `SHA-256` danh sách câu hỏi + giá trị tham số để kiểm tra không trùng đề.
- `param_values` (`jsonb`): giá trị biến đã sinh từ MSSV của thí sinh đó (vd: `{"<qid>": {"a": 111, "p": 26}}`).
- `paper_questions` (`jsonb`): **bản chụp đề đã tráo câu & tráo đáp án, đã thay số** — gửi thẳng cho client khi `EXAM_START`, **tuyệt đối không chứa đáp án đúng**.
- `grading_keys` (`jsonb`): đáp án đúng tương ứng riêng cho từng câu trong `paper_questions` (chỉ backend đọc để chấm).
- `answered_count`, `correct_count`, `total_count`, `score`, `passed`.
- `result_enc`, `result_iv`, `result_tag`, `key_version`: cột niêm phong kết quả bằng `AES-256-GCM` (khóa chỉ nằm trong RAM của gateway).

### 4.8. `attempt_answers`
Thiết kế tối ưu cho thao tác **bấm nút Lưu đáp án** và **gắn cờ xem lại** khi nhiều thí sinh lưu đồng thời:
- PK kép `(attempt_id, question_id)` → mỗi lần lưu chỉ khóa đúng 1 dòng nhỏ.
- `answer_value` (`jsonb`): mã phương án đã chọn (hoặc giá trị số), có thể `NULL` nếu SV mới gắn cờ xem lại.
- `flagged` (`boolean`): trạng thái cờ vàng xem lại.
- `last_seq` (`bigint`): số thứ tự cập nhật tăng dần để chặn gói tin cũ đến muộn ghi đè.
- `change_count` (`integer`): số lần sinh viên thay đổi và bấm lưu câu này.

### 4.9. `system_settings`
Cấu hình toàn hệ thống cho Admin (`max_running_rooms = 5`, `max_waiting_rooms = 10`, `max_students_per_room = 50`, `default_pass_score = 5.0`, `practice_enabled = true`, `network_incident_pct = 30`, `session_idle_minutes = 30`).

### 4.10. `audit_logs`
Ghi lại mọi hành động quan trọng (đăng nhập, thu hồi phiên, cộng giờ > 2 phút, mở niêm phong điểm, ngắt IP...).
- Giữ nguyên toàn bộ cột `backend/auth.js` đang `INSERT`.
- Bổ sung `prev_hmac` và `row_hmac` (`bytea`, nullable) để hỗ trợ kiểm tra chuỗi chữ ký chống sửa/xóa dòng log ở tab **Admin → Log & Bảo mật**.

---

## 5. Ma trận tương thích với `backend/` hiện có

| Module / File | Bảng & cột sử dụng | Tình trạng với `new_migrations` |
|---|---|---|
| `backend/auth.js` | `users` (toàn bộ cột kể cả `007_auth.sql`), `user_sessions`, `attempts` (`user_id`, `kind`, `status`, `submitted_at`), `audit_logs` | **Tương thích 100%, không cần sửa code** |
| `backend/test/harness.js` | `exam_rooms` (`room_code`, `title`, `owner_id`, `duration_seconds`), `room_participants`, `attempts` | **Tương thích 100%, không cần sửa code** |
| `backend/test/auth.test.js` & `frame.test.js` | Không phụ thuộc DB (riêng `auth.test.js` cần cài `npm install` trong `backend/` để có `bcrypt`) | **Chạy bình thường** |

> Lưu ý trong `backend/test/harness.js`: đang dùng thư mục `database/migrations/`. Nếu bạn muốn chạy integration test trên bộ mới, hãy trỏ tạm `migrations` sang `database/new_migrations/` (bỏ qua `000_drop_old_schema.sql` và `005_seed_admin.sql`).

---

## 6. Bảo mật & Quyền truy cập

- `004_audit_and_security.sql` bật **Row Level Security (RLS)** trên cả 10 bảng `public` và `REVOKE ALL` khỏi `PUBLIC`, `anon`, `authenticated` (phòng trường hợp dự án chạy trên Supabase).
- Mọi kiểm tra quyền (`STUDENT` / `TEACHER` / `ADMIN` + quyền sở hữu phòng/bài làm) do backend Node.js thực hiện bằng tài khoản DB riêng; Electron/trình duyệt **không bao giờ** kết nối trực tiếp vào PostgreSQL.

# ChiiExam Seed Toolkit (`database/seed`)

Bộ dữ liệu mẫu cho schema 10 bảng mới trong [`database/new_migrations/`](../new_migrations/README.md), dùng được cho **cả PostgreSQL Local/Docker và Supabase**.

## Quy mô dữ liệu được seed

| Hạng mục | Số lượng | Chi tiết |
|---|---:|---|
| Giảng viên (`TEACHER`) | **10** | `gv01`–`gv08` (`ACTIVE`), `gv09`–`gv10` (`PENDING` để demo Admin duyệt) |
| Sinh viên (`STUDENT`) | **200** | `sv001`–`sv200` (`195 ACTIVE`, `5 LOCKED`), MSSV random duy nhất trong khoảng `20220000`–`20229999` |
| Môn học (`SUBJECT`) | **6** | Mạng máy tính, Cơ sở dữ liệu, Hệ điều hành, CTDL & Giải thuật, Kiến trúc máy tính, Công nghệ phần mềm *(không gồm Lập trình mạng)* |
| Chương / Chủ đề | **34 / 101** | MMT (6/18), CSDL (6/18), HĐH (6/18), CTDL (6/18), KTMT (5/15), CNPM (5/14) |
| Câu hỏi (`questions`) | **2.020** | **20 câu/chủ đề**: **10 `EASY` · 6 `MEDIUM` · 4 `HARD`** (tổng: `1.010 EASY`, `606 MEDIUM`, `404 HARD`) |
| Phân tách ngân hàng đề | **1.212 / 808** | Mỗi chủ đề: **12 `EXAM`** (`6E / 4M / 2H`) và **8 `PRACTICE`** (`4E / 2M / 2H`) |
| Phòng thi mẫu | **8** | `3 CLOSED` (kèm bài đã nộp), `3 RUNNING` (≤ giới hạn 5 phòng toàn hệ thống), `2 WAITING`; mỗi phòng 32–45 SV |

Mật khẩu mặc định của toàn bộ tài khoản demo lấy từ biến `DEMO_PASSWORD` trong `.env` (mặc định: `ExamDemo123`).

## Cấu trúc thư mục

- [`subjects.json`](./subjects.json): Cây 3 cấp (`6 môn · 34 chương · 101 chủ đề`).
- `banks/`: 6 gói kiến thức chuẩn giáo trình cho từng môn (`mmt.js`, `csdl.js`, `hdh.js`, `ctdl.js`, `ktmt.js`, `cnpm.js`).
- [`question_bank_builder.js`](./question_bank_builder.js): Sinh đúng **20 câu/chủ đề** gồm `SINGLE_CHOICE` (4–6 đáp án A–F), `MULTIPLE_CHOICE`, khối `code`/`sql`/`http`, và `NUMERIC` tham số hóa theo MSSV (`param_spec`).
- [`run_seed.js`](./run_seed.js): Script nạp dữ liệu theo batch (250 dòng/lần), idempotent với `users`, `topics`, `exam_rooms`, `room_participants`, `attempts` và kiểm tra tránh nhân đôi bảng `questions`.

## Cách chạy (PowerShell)

1. Đảm bảo đã chạy migration `000`–`005` trong [`database/new_migrations/`](../new_migrations/README.md) và đã cấu hình `DATABASE_URL` trong `.env`.
2. Cài package của backend (chỉ cần 1 lần để có `pg` và `bcrypt`):

```powershell
npm --prefix backend install
```

3. Chạy seed:

```powershell
node --env-file=backend/.env database/seed/run_seed.js
```

> **Lưu ý:** Nếu dùng Supabase, hãy dùng chuỗi **Session pooler** hoặc **Direct connection** có `?sslmode=require` như trong [`.env.example`](../../.env.example).

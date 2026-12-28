# Cơ sở dữ liệu

PostgreSQL chạy trên máy, thư viện `pg`, kết nối qua `DATABASE_URL`. Mọi lệnh dưới đây chạy ở **thư mục gốc của repo**.

## Chạy CSDL

**1. Chuẩn bị** (một lần): cài Node.js ≥ 20.12, rồi

```bash
cd backend && npm ci && cd ..
cp .env.example .env        # PowerShell: Copy-Item .env.example .env
```

Mở `.env`, đổi các mật khẩu, chỉ dùng chữ và số.

**2. Có PostgreSQL**, chọn một trong hai cách:

| | Lệnh |
|---|---|
| **Cài trên máy, Ubuntu** | `sudo apt install postgresql`<br>`sudo -u postgres psql < database/create.sql` |
| **Cài trên máy, Windows** | Cài từ postgresql.org, rồi mở "SQL Shell" hoặc PowerShell có `psql`:<br>`psql -U postgres -f database/create.sql` |
| **Docker, để demo nhanh** | `docker compose up -d --wait` |

`create.sql` hỏi mật khẩu cho role `exam`: nhập đúng mật khẩu trong `DATABASE_URL`. Không chạy cả hai cách trên cùng một cổng; muốn dùng song song thì đổi `POSTGRES_PORT` và cổng trong `DATABASE_URL`.

**3. Tạo bảng và tài khoản** (cách nào cũng dùng chung):

```bash
node --env-file=.env backend/scripts/migrate.js
node --env-file=.env backend/scripts/seed.js
```

Seed tạo ADMIN từ `ADMIN_LOGIN` / `ADMIN_PASSWORD` và 5 thí sinh mẫu `sv01`–`sv05` với mật khẩu `DEMO_PASSWORD`, phải đổi ở lần đăng nhập đầu. Cả hai lệnh chạy lại bao nhiêu lần cũng được: không tạo trùng, không đổi mật khẩu đã có. Trong `backend/` có lệnh tắt `npm run db:migrate`, `npm run db:seed`.

Backend chỉ chạy trên Linux hoặc WSL, vì nối với gateway qua Unix socket. PostgreSQL cài bên Windows thì từ WSL có thể không tới được qua `127.0.0.1`; đơn giản nhất là cài PostgreSQL ngay trong WSL.

## Thêm migration

Tạo file `database/migrations/008_ten.sql` rồi chạy lại `migrate.js`. Mỗi file chạy trong một transaction và chỉ một lần; tên file đã chạy nằm trong bảng `schema_migrations`. **Không sửa file đã chạy**, vì máy khác sẽ không chạy lại nó. Số 006 bỏ trống: file cũ tạo admin, nay là `seed.js`.

CSDL đã tạo bằng tay trước khi có `migrate.js` (đã chạy tới 007) thì đánh dấu một lần:

```bash
node --env-file=.env backend/scripts/migrate.js --baseline 007_auth.sql
```

## Lỗi hay gặp

| Lỗi | Cách sửa |
|---|---|
| `password authentication failed for user "exam"` | Mật khẩu của role khác `DATABASE_URL`. Ubuntu: `sudo -u postgres psql -c '\password exam'` |
| `ECONNREFUSED` | PostgreSQL chưa chạy. Ubuntu: `sudo systemctl start postgresql`. Docker: `docker compose up -d` |
| `Tables are missing` | Chưa chạy `migrate.js` |
| `permission denied to create database` khi chạy kiểm thử | Kiểm thử tự tạo database tạm. Máy phát triển: `sudo -u postgres psql -c 'ALTER ROLE exam CREATEDB'` |

Làm lại từ đầu, **mất hết dữ liệu**: Docker dùng `docker compose down -v`; cài trên máy dùng `sudo -u postgres dropdb exam` rồi chạy lại `create.sql`.

## Model notes

- A question is a stable identity; edits create immutable `question_versions`.
  Used versions and their options are retained for historical attempts.
- `exam_blueprints` describe question selection rules. `exam_room_rules` and
  `config_snapshot` freeze the effective configuration for a room. A student's pre-generated fixed paper is an
  `attempt` in `READY` state, with its ordered `attempt_questions` and
  `attempt_options`; starting the room activates it and does not redraw it.
- `generation_spec` describes a versioned question generator. The generated
  parameters and rendered content are snapshotted on each attempt question so
  an MSSV-specific form can be reproduced exactly without depending on a future
  generator implementation.
- An answer becomes current only after the student confirms it. Store current
  state in `attempt_answers`; record accepted, idempotent saves in
  `answer_events`. The backend must lock/check the attempt and compare
  `client_seq` before updating, then ACK only after commit. `answer_value` is a
  validated JSON value (for example, one option ID, a list of option IDs, or a
  numeric response); its shape must match the question type.
- Correct answers for generated exam questions live in
  `private.attempt_answer_keys`. The renderer must never receive these values
  before the room's result-release policy allows it.
- `exam_rooms.ends_at` is the current room deadline and `attempts.ends_at` is
  the student's effective deadline. Every pause, resume, extension, or recovery
  adjustment is appended to `room_time_events` in the same transaction that
  updates the room and its active attempts.
- `room_participants` and `attempts` have uniqueness constraints to make room
  joins and exam-form creation idempotent. Capacity limits (50 students per
  room, 5 running rooms, 10 waiting rooms) still require a transaction that
  locks a shared room/configuration row while checking and changing capacity.
- `updated_at`, business authorization, allowed state transitions, “exactly one
  correct option” validation, selecting enough eligible questions, and
  enforcing immutable question versions are backend responsibilities. The
  migration provides the relational keys and row-level access boundary.
- The final migration enables RLS with no client-facing policies and revokes
  access from Supabase's `anon`/`authenticated` roles when those roles exist.
  Use a backend-only database role/secret; never expose it to Electron.


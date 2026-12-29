# Cơ sở dữ liệu

PostgreSQL chạy trên máy, thư viện `pg`, kết nối qua `DATABASE_URL`. Mọi lệnh dưới đây chạy ở **thư mục gốc của repo**.

Trang này hướng dẫn chế độ **demo** (`.env.demo`). Với Supabase (`.env`), chỉ cần đổi tên file trong lệnh `node`; `psql` và `pg_dump` không hiểu `sslmode=no-verify` nên phải đổi thành `sslmode=require`.

## Chạy CSDL

**1. Chuẩn bị** (một lần): cài Node.js ≥ 20.12, rồi

```bash
cd backend && npm ci && cd ..
cp backend/.env.demo.example .env.demo      # PowerShell: Copy-Item backend/.env.demo.example .env.demo
```

Mở `.env.demo`, đổi các mật khẩu, chỉ dùng chữ và số.

**2. Có PostgreSQL**, chọn một trong hai cách:

| | Lệnh |
|---|---|
| **Cài trên máy, Ubuntu** | `sudo apt install postgresql`<br>`sudo -u postgres psql < database/create.sql` |
| **Cài trên máy, Windows** | Cài từ postgresql.org, rồi mở "SQL Shell" hoặc PowerShell có `psql`:<br>`psql -U postgres -f database/create.sql` |
| **Docker, để demo nhanh** | `docker compose --env-file .env.demo up -d --wait` |

`create.sql` hỏi mật khẩu cho role `exam`: nhập đúng mật khẩu trong `DATABASE_URL`. Không chạy cả hai cách trên cùng một cổng; muốn dùng song song thì đổi `POSTGRES_PORT` và cổng trong `DATABASE_URL`.

**3. Tạo bảng và tài khoản** (cách nào cũng dùng chung):

```bash
node --env-file=.env.demo backend/scripts/migrate.js
node --env-file=.env.demo backend/scripts/seed.js
```

Seed tạo ADMIN từ `ADMIN_LOGIN` / `ADMIN_PASSWORD` và 5 thí sinh mẫu `sv01`–`sv05` với mật khẩu `DEMO_PASSWORD`, phải đổi ở lần đăng nhập đầu. Cả hai lệnh chạy lại bao nhiêu lần cũng được: không tạo trùng, không đổi mật khẩu đã có. Trong `backend/` có lệnh tắt `npm run db:migrate`, `npm run db:seed`, chạy với `.env` (Supabase).

Backend chỉ chạy trên Linux hoặc WSL, vì nối với gateway qua Unix socket. PostgreSQL cài bên Windows thì từ WSL có thể không tới được qua `127.0.0.1`; đơn giản nhất là cài PostgreSQL ngay trong WSL.

## Thêm migration

Tạo file `database/new_migrations/006_ten.sql` rồi chạy lại `migrate.js`. Mỗi file chạy trong một transaction và chỉ một lần; tên file đã chạy nằm trong bảng `schema_migrations`. **Không sửa file đã chạy**, vì máy khác sẽ không chạy lại nó.

`migrate.js` không bao giờ tự chạy `000_drop_old_schema.sql` (xóa sạch dữ liệu) và `005_seed_admin.sql` (đã có `seed.js` làm thay).

Đã tự chạy `001`–`004` bằng `psql` thì đánh dấu một lần:

```bash
node --env-file=.env.demo backend/scripts/migrate.js --baseline 004_audit_and_security.sql
```

## Chuyển từ bộ 21 bảng cũ (`database/migrations`)

Không có bước chuyển dữ liệu: **mọi dữ liệu cũ bị xóa**. Dừng backend, sao lưu nếu cần, rồi:

```bash
set -a; . ./.env.demo; set +a
pg_dump "$DATABASE_URL" -Fc -f backup_truoc_khi_doi.dump
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f database/new_migrations/000_drop_old_schema.sql
node --env-file=.env.demo backend/scripts/migrate.js
node --env-file=.env.demo backend/scripts/seed.js
```

## Lỗi hay gặp

| Lỗi | Cách sửa |
|---|---|
| `password authentication failed for user "exam"` | Mật khẩu của role khác `DATABASE_URL`. Ubuntu: `sudo -u postgres psql -c '\password exam'` |
| `ECONNREFUSED` | PostgreSQL chưa chạy. Ubuntu: `sudo systemctl start postgresql`. Docker: `docker compose --env-file .env.demo up -d` |
| `Tables are missing` | Chưa chạy `migrate.js` |
| `still has the old 21-table schema` | Xem mục chuyển từ bộ cũ ở trên |
| `permission denied to create database` khi chạy kiểm thử | Kiểm thử tự tạo database tạm. Máy phát triển: `sudo -u postgres psql -c 'ALTER ROLE exam CREATEDB'` |

Làm lại từ đầu, **mất hết dữ liệu**: Docker dùng `docker compose --env-file .env.demo down -v`; cài trên máy dùng `sudo -u postgres dropdb exam` rồi chạy lại `create.sql`.

## Mô hình dữ liệu

10 bảng, mô tả từng cột ở [new_migrations/README.md](new_migrations/README.md).

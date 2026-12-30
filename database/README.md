# Cơ sở dữ liệu

PostgreSQL (local, Docker hoặc Supabase), thư viện `pg`, kết nối qua `DATABASE_URL`. Mọi lệnh dưới đây chạy ở **thư mục gốc của repo**.

Trang này hướng dẫn chế độ **demo** (`.env.demo`). Với Supabase (`.env`), chỉ cần đổi tên file trong lệnh `node`; `psql` và `pg_dump` không hiểu `sslmode=no-verify` nên phải đổi thành `sslmode=require`.

## Chạy CSDL

**1. Chuẩn bị** (một lần): cài Node.js ≥ 20.12, rồi

```bash
cd backend && npm ci && cd ..
cp backend/.env.demo.example .env.demo      # PowerShell: Copy-Item backend/.env.demo.example .env.demo
```

Mở `.env.demo`, đổi các mật khẩu, chỉ dùng chữ và số, và đặt `RESULT_KEY` bằng kết quả của `openssl rand -hex 32`.

**2. Chuẩn bị PostgreSQL**, chọn một trong các cách:

| | Lệnh |
|---|---|
| **Cài trên máy, Ubuntu** | `sudo apt install postgresql`<br>`sudo -u postgres psql < database/create.sql` |
| **Cài trên máy, Windows** | Cài từ postgresql.org, rồi mở "SQL Shell" hoặc PowerShell có `psql`:<br>`psql -U postgres -f database/create.sql` |
| **Docker, để demo nhanh** | `docker compose up -d --wait` |
| **Supabase** | Làm theo mục [Dùng Supabase](#dùng-supabase) bên dưới |

`database/create.sql` chỉ dùng cho PostgreSQL cài trên máy; Docker tự tạo database. Hai cách này không áp dụng cho Supabase.

**3. Tạo bảng và tài khoản** (cách nào cũng dùng chung):

```bash
node --env-file=.env.demo backend/scripts/migrate.js
node --env-file=.env.demo backend/scripts/seed.js
```

Seed tạo ADMIN từ `ADMIN_LOGIN` / `ADMIN_PASSWORD` và 5 thí sinh mẫu `sv01`–`sv05` với mật khẩu `DEMO_PASSWORD`, phải đổi ở lần đăng nhập đầu. Cả hai lệnh chạy lại bao nhiêu lần cũng được: không tạo trùng, không đổi mật khẩu đã có. Trong `backend/` có lệnh tắt `npm run db:migrate`, `npm run db:seed`, chạy với `.env` (Supabase).

Backend chỉ chạy trên Linux hoặc WSL, vì nối với gateway qua Unix socket. PostgreSQL cài bên Windows thì từ WSL có thể không tới được qua `127.0.0.1`; đơn giản nhất là cài PostgreSQL ngay trong WSL.

## Dùng Supabase

1. Tạo project Supabase và đặt mật khẩu database mạnh. Mở **Connect** trên Dashboard, chọn **Session pooler** rồi sao chép URI PostgreSQL. Session pooler phù hợp với backend giữ kết nối lâu dài; không dùng URI `Transaction pooler` cho cấu hình này.
2. Trong file `.env` ở thư mục gốc, thay giá trị `DATABASE_URL` local bằng URI vừa lấy. Đảm bảo URI có `sslmode=require` (thêm `?sslmode=require` nếu chưa có) và URL-encode ký tự đặc biệt trong mật khẩu. Dạng thường gặp:

   ```text
   postgresql://postgres.<PROJECT_REF>:<URL_ENCODED_PASSWORD>@<POOLER_HOST>:5432/postgres?sslmode=require
   ```

   Chọn thông tin từ Dashboard, không dùng các giá trị ví dụ nguyên văn. `DATABASE_URL` chứa thông tin đăng nhập database: chỉ lưu ở `.env` phía backend, không đưa vào frontend, Git, log hoặc chia sẻ công khai. Không cần Supabase `anon` key hay `service_role` key; ứng dụng truy cập PostgreSQL trực tiếp từ backend qua `pg`.
3. Chạy migration và seed từ thư mục gốc:

   ```bash
   node --env-file=.env backend/scripts/migrate.js
   node --env-file=.env backend/scripts/seed.js
   ```

   Các lệnh này tạo schema và tài khoản quản trị trên project đang trỏ tới. Dùng database role `postgres` do Supabase cung cấp để có quyền tạo extension, bảng, index và chính sách bảo vệ. `migrate.js` bỏ qua migration phá hủy `000_drop_old_schema.sql`; **không chạy file đó** trừ khi chủ ý xóa schema cũ và đã sao lưu.

4. Chạy backend và gateway như hướng dẫn ở README gốc. Giữ `DATABASE_URL` chỉ trong môi trường backend; trình duyệt/Electron không kết nối trực tiếp tới database.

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
| `password authentication failed` | Kiểm tra user/password trong `DATABASE_URL`; với Supabase, sao chép lại URI từ **Connect** và URL-encode mật khẩu nếu cần. |
| `ECONNREFUSED` | PostgreSQL chưa chạy. Ubuntu: `sudo systemctl start postgresql`. Docker: `docker compose up -d` |
| `Tables are missing` | Chưa chạy `migrate.js` |
| `still has the old 21-table schema` | Xem mục chuyển từ bộ cũ ở trên |
| `permission denied to create database` khi chạy kiểm thử | Integration test tự tạo/xóa database tạm. Chạy chúng trên PostgreSQL local có quyền `CREATEDB`, không chạy bằng URI Supabase. |

Làm lại từ đầu, **mất hết dữ liệu**: Docker dùng `docker compose --env-file .env.demo down -v`; cài trên máy dùng `sudo -u postgres dropdb exam` rồi chạy lại `create.sql`.

## Mô hình dữ liệu

10 bảng, mô tả từng cột ở [new_migrations/README.md](new_migrations/README.md).

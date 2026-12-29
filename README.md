# Hệ thống thi trắc nghiệm trực tuyến

Đồ án môn Lập trình mạng, Nhóm 12. Giảng viên tổ chức thi trắc nghiệm trên mạng LAN, tối đa **5 phòng cùng lúc, mỗi phòng 50 thí sinh**. Có ba vai trò: thí sinh, giảng viên, quản trị viên.

```
App (Electron + Next.js) ──TCP──► Gateway (C) ◄──Unix socket──► Backend (Node.js) ──► PostgreSQL
```

| Thư mục | Nhiệm vụ | Tài liệu |
|---|---|---|
| `frontend/` | Giao diện cho cả ba vai trò | [Chạy web và Electron](frontend/electron/README.md) |
| `gateway/` | Giữ kết nối TCP, cắt gói tin, chặn client xấu, chuyển yêu cầu cho backend | [Giao thức, mã lỗi](gateway/README.md) |
| `backend/` | Xử lý nghiệp vụ: đăng nhập, phân quyền, tài khoản, log, cấu hình | [Cách thêm một lệnh](backend/README.md) |
| `database/` | Các file tạo bảng | [Cài đặt, sửa lỗi](database/README.md) |

## Tình trạng

- **Chạy được:** gateway; đăng nhập và phiên, phân quyền, quản lý tài khoản, log hoạt động, cấu hình hệ thống ở backend.
- **Chưa có ở backend:** ngân hàng câu hỏi, phòng thi, làm bài, luyện tập.
- **Giao diện chưa nối với server:** các màn hình đang dùng dữ liệu mẫu.

## Chạy server

Gateway và backend chỉ chạy trên **Linux hoặc WSL**. Cần có:

- `gcc`, `make`
- Node.js ≥ 20.12 kèm `npm` (trong WSL phải là bản cài cho Linux)
- PostgreSQL ≥ 13, hoặc Docker
- Python 3, nếu muốn chạy kiểm thử

Mọi lệnh bắt đầu từ thư mục gốc của repo.

Có hai chế độ, khác nhau ở file cấu hình đưa vào lệnh:

| Chế độ | CSDL | File cấu hình |
|---|---|---|
| **Code** hằng ngày | Supabase, cần Internet | `.env` |
| **Demo** và chạy kiểm thử | PostgreSQL trên máy hoặc Docker | `.env.demo` |

**1. Cài đặt** (một lần)

```bash
cp backend/.env.example .env                # chế độ code: điền chuỗi kết nối Supabase
cp backend/.env.demo.example .env.demo      # chế độ demo: đổi mật khẩu
(cd backend && npm ci)
(cd gateway && make)
```

**2. Tạo cơ sở dữ liệu cho chế độ demo** (một lần)

```bash
docker compose --env-file .env.demo up -d --wait
node --env-file=.env.demo backend/scripts/migrate.js     # tạo bảng
node --env-file=.env.demo backend/scripts/seed.js        # tạo admin và 5 thí sinh mẫu
```

Không dùng Docker thì thay dòng đầu bằng cách cài PostgreSQL trên máy, xem [database/README.md](database/README.md). CSDL đang có bảng bản cũ (21 bảng) cũng xem ở đó trước khi chạy `migrate.js`.

Supabase dùng chung cho cả nhóm nên chỉ **một người** chạy hai lệnh `node` trên với `--env-file=.env`, khi dự án Supabase còn trống hoặc có migration mới.

**3. Chạy**, mỗi lệnh một terminal

```bash
node --env-file=.env backend/backend.js     # terminal 1. Demo: đổi .env thành .env.demo
./gateway/server 5500                       # terminal 2
```

Thử kết nối: chạy `./gateway/client 127.0.0.1 5500` rồi gõ `/ping`.

Tài khoản có sẵn: admin theo `ADMIN_LOGIN` / `ADMIN_PASSWORD` trong file cấu hình; thí sinh `sv01`–`sv05` với mật khẩu `DEMO_PASSWORD`, phải đổi ở lần đăng nhập đầu.

## Xem giao diện

Chạy riêng được, không cần server:

```bash
cd frontend
npm ci
npm run dev
```

Mở http://localhost:3000.

## Kiểm thử

```bash
(cd gateway && make && make test)
(cd backend && node --env-file=../.env.demo --test test/*.test.js)
```

Kiểm thử backend cần gateway đã build và PostgreSQL của chế độ demo đang chạy (không chạy với Supabase). Nó tự tạo rồi xóa CSDL tạm, không đụng dữ liệu của bạn.

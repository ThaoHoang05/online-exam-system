# Chạy ChiiExam trên Web (localhost) và Electron

Cả 3 vai trò (**Student**, **Teacher**, **Admin**) dùng chung cùng một mã nguồn Next.js và đi qua adapter `src/lib/examClient.ts`:
- Trên trình duyệt thường (`localhost:3000`): tự chạy ở chế độ web/mock để thiết kế UI nhanh.
- Trong **Electron**: giao diện gọi `window.examAPI` → IPC nội bộ → main process (`electron/main.cjs`) nối TCP socket tới C gateway (`127.0.0.1:5500`).

## 1. Xem & thiết kế bằng Web (localhost)

```powershell
cd frontend
npm run dev
```

Mở `http://localhost:3000`.

## 2. Chạy bọc trong Electron

Cài Electron devDependency một lần:

```powershell
cd frontend
npm install -D electron
```

Sau đó mở 2 terminal (giữ `npm run dev` chạy ở terminal 1):

```powershell
# Terminal 1
cd frontend
npm run dev

# Terminal 2
cd frontend
npm run electron:dev
```

## 3. Biến môi trường tùy chọn cho Electron

- `EXAM_WEB_URL` (mặc định `http://localhost:3000`)
- `EXAM_GATEWAY_HOST` (mặc định `127.0.0.1`)
- `EXAM_GATEWAY_PORT` (mặc định `5500`)

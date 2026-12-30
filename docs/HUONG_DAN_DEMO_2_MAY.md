# Hướng dẫn chạy và demo trên 2 máy

```
        MÁY 1 (Windows + WSL): server + giảng viên              MÁY 2 (Windows): thí sinh
┌───────────────────────────────────────────────────────┐    ┌────────────────────────────┐
│ App giảng viên ─► Gateway :5500 ◄─► Backend ─► CSDL    │◄───│ App thí sinh 1, thí sinh 2 │
└───────────────────────────────────────────────────────┘ TCP└────────────────────────────┘
```

Hai máy chỉ nói chuyện với nhau qua **một cổng TCP: 5500**. Backend và CSDL không mở ra mạng. Mỗi máy tự chạy phần giao diện (Next.js + Electron) của mình.

Trong tài liệu này, `<IP_MÁY_1>` là địa chỉ Wi-Fi của máy 1, ví dụ `192.168.1.10`.

## 1. Chuẩn bị (làm trước hôm demo)

**Cả hai máy dùng cùng một phiên bản code.** Commit và push từ máy 1 trước, rồi máy 2 lấy đúng nhánh đó. Kiểm tra: `git log -1 --oneline` ở hai máy phải giống nhau.

### Máy 1 (trong WSL, từ thư mục gốc của repo)

```bash
(cd backend && npm ci)
(cd gateway && make)
(cd frontend && npm ci && npm run build)
```

Tạo CSDL demo. Chưa có file `.env.demo` hoặc chưa cài PostgreSQL thì làm mục "Chạy CSDL" trong [database/README.md](../database/README.md) trước.

```bash
sudo service postgresql start
node --env-file=.env.demo backend/scripts/migrate.js     # tạo bảng
node --env-file=.env.demo backend/scripts/seed.js        # tạo admin
node --env-file=.env.demo database/seed/run_seed.js      # 10 giảng viên, 200 thí sinh, 2.020 câu hỏi
node --env-file=.env.demo backend/scripts/encrypt-results.js   # mã hóa điểm của các bài thi mẫu
```

> Chỉ chạy `run_seed.js` **một lần**. Chạy lại sẽ đưa các phòng mẫu về trạng thái ban đầu.

### Máy 2 (PowerShell)

Cần Git và Node.js từ 20.12. Không cần WSL, PostgreSQL hay file `.env`.

```powershell
git clone https://github.com/ThaoHoang05/online-exam-system.git
cd online-exam-system
git checkout Thao          # hoặc nhánh nhóm dùng để demo
cd frontend
npm ci
npm run build
```

Phải lấy **cả repo**, vì app Electron dùng chung file `backend/frame.js`. PowerShell báo không cho chạy `npm.ps1` thì gõ `npm.cmd` thay cho `npm`.

### Tài khoản

| Vai trò | Tài khoản | Mật khẩu |
|---|---|---|
| Admin | `ADMIN_LOGIN` trong `.env.demo` | `ADMIN_PASSWORD` trong `.env.demo` |
| Giảng viên | `gv01` đến `gv08` | `DEMO_PASSWORD` trong `.env.demo`; nếu bỏ trống là `ExamDemo123` |
| Thí sinh | `sv001`, `sv002`, `sv003`... | như giảng viên |

Tránh `gv09`, `gv10` (chưa duyệt) và `sv040`, `sv080`, `sv120`, `sv160`, `sv200` (bị khóa), trừ khi muốn demo admin mở khóa.

Khi tạo phòng, giảng viên nhập **MSSV** chứ không nhập tên đăng nhập. Ghi sẵn MSSV của `sv001`, `sv002`: đăng nhập admin, vào **Người dùng** và tìm tên.

## 2. Mở cổng cho máy 2 (trên máy 1)

WSL có mạng riêng nên máy khác không vào thẳng được. Cần cho Windows chuyển tiếp cổng 5500 vào WSL.

**Bước 1.** Lấy IP của WSL (gõ trong WSL), ví dụ `172.29.234.40`:

```bash
hostname -I | awk '{print $1}'
```

**Bước 2.** Mở PowerShell bằng **Run as administrator**, thay `<IP_WSL>` rồi chạy:

```powershell
netsh interface portproxy add v4tov4 listenaddress=0.0.0.0 listenport=5500 connectaddress=<IP_WSL> connectport=5500
New-NetFirewallRule -DisplayName "Exam gateway 5500" -Direction Inbound -Protocol TCP -LocalPort 5500 -Action Allow
```

**Bước 3.** Lấy `<IP_MÁY_1>`: gõ `ipconfig`, xem dòng *IPv4 Address* của card Wi-Fi. Đừng lấy nhầm dòng `vEthernet (WSL)`.

> IP của WSL có thể đổi sau khi khởi động lại máy. Khi đó chạy lại bước 1 và lệnh `netsh`; lệnh tường lửa chỉ cần chạy một lần.

Nếu máy 1 chạy Linux thật thì bỏ qua cả mục này, chỉ cần mở cổng 5500 nếu có tường lửa.

## 3. Chạy

### Máy 1: mỗi lệnh một terminal WSL, đúng thứ tự

```bash
sudo service postgresql start                            # nếu CSDL chưa chạy
node --env-file=.env.demo backend/backend.js             # terminal 1
./gateway/server 5500                                    # terminal 2
cd frontend && npm start                                 # terminal 3, đợi hiện "Ready"
cd frontend && npm run electron:dev                      # terminal 4: app giảng viên
```

### Máy 2: thử đường mạng trước

```powershell
Test-NetConnection <IP_MÁY_1> -Port 5500
```

Phải thấy `TcpTestSucceeded : True` rồi mới làm tiếp. Nếu là `False`, xem mục 5.

```powershell
# Cửa sổ 1
cd online-exam-system\frontend
npm start

# Cửa sổ 2: thí sinh 1
cd online-exam-system\frontend
$env:EXAM_GATEWAY_HOST = "<IP_MÁY_1>"
npx electron --user-data-dir="$env:TEMP\thi-sinh-1" electron/main.cjs

# Cửa sổ 3: thí sinh 2
cd online-exam-system\frontend
$env:EXAM_GATEWAY_HOST = "<IP_MÁY_1>"
npx electron --user-data-dir="$env:TEMP\thi-sinh-2" electron/main.cjs
```

`$env:...` chỉ có tác dụng trong cửa sổ PowerShell đó, nên cửa sổ nào mở app cũng phải gõ. Quên dòng này thì app tìm gateway ngay trên máy 2 và báo mất kết nối.

Khi app máy 2 mở lên, terminal gateway ở máy 1 hiện thêm dòng `CLIENT`. Đó là dấu hiệu hai máy đã nối được với nhau.

## 4. Kịch bản demo (khoảng 10 phút)

Để terminal của gateway và backend lên màn hình lớn, cạnh app giảng viên.

| # | Ai làm | Thao tác | Điều cần chỉ ra |
|---|---|---|---|
| 1 | Máy 2 | Đăng nhập `sv001`, `sv002` | Gateway hiện kết nối mới; máy 2 đăng nhập qua mạng thật |
| 2 | Máy 1 | Đăng nhập `gv01`, **Tạo phòng thi** (thông số bên dưới) | Hệ thống kiểm tra đủ câu hỏi rồi mới cho tạo |
| 3 | Máy 2 | Vào phòng, chờ tới giờ, bấm **Bắt đầu thi** | Phòng tự mở đúng giờ; câu và thứ tự đáp án của mỗi thí sinh được trộn riêng |
| 4 | Máy 2 | Chọn đáp án, bấm **Lưu đáp án** | Đáp án chỉ gửi khi bấm Lưu, và chỉ báo "Đã lưu" khi server đã trả lời |
| 5 | Máy 1 | Tab **Giám sát & Điều hành** → **Tạm dừng phòng**, rồi **Tiếp tục phòng** | Màn thí sinh khóa lại, đồng hồ đứng yên rồi chạy tiếp |
| 6 | Máy 2 | **Tắt Wi-Fi**, chọn đáp án và bấm Lưu, rồi **bật lại** | App báo mất kết nối, sau đó tự nối lại và tự gửi đáp án |
| 7 | Máy 1 | Mở thêm một app, đăng nhập `sv001` | App cũ trên máy 2 bị đưa về trang đăng nhập. Vào lại bài ở máy 1: đáp án đã lưu còn nguyên, đồng hồ không chạy lại từ đầu |
| 8 | Cả hai | Hai thí sinh tự **Nộp bài** | Có điểm ngay |
| 9 | Máy 1 | Tab **Kết quả & Thống kê** → **Xuất bảng điểm CSV** | Phân bố điểm, tỷ lệ đạt |
| 10 | Máy 1 | Đăng nhập admin, mở **Log & Bảo mật** | Đăng nhập, nộp bài đều có ghi lại |

**Thông số tạo phòng ở bước 2:**

- **Thời gian mở phòng:** hiện tại + 3 phút. **Kết thúc:** sau giờ mở 1 tiếng. Form điền sẵn giờ mở là hiện tại + 1 tiếng, nên cần sửa cả hai ô. Giờ theo kiểu 24 giờ.
- **Thời lượng:** 15 phút. Ma trận đề để mặc định (5 câu).
- **Danh sách thí sinh:** MSSV của `sv001` và `sv002`, mỗi dòng một mã.

**App thứ hai trên máy 1 ở bước 7** (terminal WSL mới):

```bash
cd frontend && npx electron --user-data-dir=/tmp/app-2 electron/main.cjs
```

**Muốn cho xem gói tin:** mở Wireshark trên máy 2, chọn card Wi-Fi, lọc `tcp.port == 5500`. Sẽ thấy frame gồm độ dài, loại lệnh, mã yêu cầu, mã băm SHA-256, rồi tới nội dung JSON. SHA-256 chỉ phát hiện gói bị hỏng, **không mã hóa**: mật khẩu và đáp án đọc được trong gói tin. Vì vậy đừng mở gói đăng nhập có mật khẩu thật.

### Lưu ý khi demo

- **Đừng kết thúc hoặc đóng phòng khi còn thí sinh đang thi.** Bản hiện tại có lỗi: bài đã được nộp trên server nhưng màn thí sinh vẫn đứng ở câu hỏi. Người cuối cùng hết giờ cũng bị như vậy. Hãy cho thí sinh tự nộp. Lỡ gặp thì bấm **Ctrl+R**, rồi **Quay lại phòng thi**.
- Tối đa 5 phòng trùng giờ, tính cả 30 phút đệm sau mỗi ca. Dữ liệu mẫu có sẵn 3 phòng đang chạy trong khoảng 2 giờ sau khi chạy `run_seed.js`, nên lúc đó chỉ tạo thêm được 2 phòng.
- Đã xóa thí sinh sau khi hệ thống sinh đề (5–15 phút trước giờ thi) thì không thêm lại được. Với phòng mở sau 3 phút, đề được sinh ngay sau khi tạo.
- Qua chuyển tiếp cổng của Windows, gateway thấy mọi máy ngoài là một IP, nên tối đa 10 kết nối cùng lúc. Cần nhiều hơn thì chạy `./gateway/server -i 0 5500`.

## 5. Khi gặp lỗi

| Hiện tượng | Nguyên nhân thường gặp | Cách xử lý |
|---|---|---|
| `TcpTestSucceeded : False` | Gateway chưa chạy, IP WSL đã đổi, hoặc tường lửa | Kiểm tra gateway; chạy lại mục 2; xem bằng `netsh interface portproxy show all` |
| Vẫn không nối được dù mục 2 đúng | Wi-Fi trường chặn các máy thấy nhau | Cho cả hai máy vào cùng một điểm phát từ điện thoại, rồi lấy lại `<IP_MÁY_1>` |
| App máy 2 báo mất kết nối | Quên đặt `EXAM_GATEWAY_HOST` | Đóng app, gõ lại dòng `$env:...` rồi mở lại |
| "Dịch vụ tạm thời gián đoạn" | Backend hoặc CSDL chưa chạy | Xem terminal 1; gateway tự nối lại backend mỗi giây |
| Cửa sổ app trắng | Chưa chạy `npm start`, hoặc nó chưa sẵn sàng | Đợi hiện "Ready" rồi bấm Ctrl+R |
| "Dữ liệu gửi lên chưa hợp lệ" khi tạo phòng | Giờ mở phòng đã qua | Chọn giờ sau thời điểm hiện tại |
| Nút của thí sinh ghi "Chưa mở" | Chưa tới giờ mở phòng | Đợi tới giờ, nút đổi thành "Bắt đầu thi" |

**Phương án dự phòng:** nếu mạng ở phòng demo không dùng được, chạy cả app thí sinh trên máy 1 bằng lệnh ở bước 7, đổi `/tmp/app-2` thành tên khác cho mỗi app. Không cần đặt `EXAM_GATEWAY_HOST`.

## 6. Sau khi demo

Bấm Ctrl+C ở các terminal, rồi đóng cổng trên máy 1 (PowerShell quyền admin):

```powershell
netsh interface portproxy delete v4tov4 listenaddress=0.0.0.0 listenport=5500
Remove-NetFirewallRule -DisplayName "Exam gateway 5500"
```

## Danh sách kiểm tra trước giờ demo

- [ ] Hai máy cùng commit, đã `npm ci` và `npm run build` lại sau lần lấy code cuối
- [ ] Hai máy cùng một mạng, `Test-NetConnection` trả `True`
- [ ] Đăng nhập thử được một giảng viên và hai thí sinh
- [ ] Đã ghi sẵn MSSV của hai thí sinh
- [ ] Đã chạy thử trọn kịch bản một lần trên đúng mạng sẽ dùng
- [ ] Có sẵn điểm phát Wi-Fi từ điện thoại

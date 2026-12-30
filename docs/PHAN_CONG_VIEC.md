# Phân công việc còn lại (Nhóm 12)

Cập nhật 29/12/2026, theo code ở commit `9d7f1c0` (nhánh `main`).

Mỗi việc được giao cho người đã viết phần code đó, đối chiếu theo lịch sử git và bảng CV. Ai xong việc nào thì đánh dấu `[x]` việc đó.

**Mục tiêu gần nhất:** thi trọn một ca trên app: thí sinh nhận đề thật, lưu, nộp, và giảng viên thấy điểm. Hiện chưa làm được vì các việc có nhãn **Chặn** bên dưới.

## 1. Mỗi người đã làm gì

| Người | Phần đã làm | Việc đã xong |
|---|---|---|
| **Thảo** | Gateway C, đăng nhập, phiên, phân quyền, tài khoản, log, cấu hình | CV-01 → 05, 09, 13, 14, 15, 19 (backend), 33, 34, 38 |
| **Nhi** | Toàn bộ giao diện, danh mục và câu hỏi, chọn câu theo ma trận, bảng phòng thi trong CSDL, khung bot | CV-19 (màn hình), 20, 21 |
| **Ngân** | Kết nối Electron với gateway, backend phòng thi, sinh đề, lưu, nộp, chấm | CV-16, 22 |

## 2. Thứ tự làm

1. **Ngân** sửa N1 → N4. **Nhi** làm H1 cùng lúc, theo định dạng dữ liệu ở mục 6.
2. Mọi người chạy lại bộ test sau mỗi thay đổi; hiện đạt hết, nên test nào hỏng là do thay đổi mới.
3. Cả nhóm chạy thử một ca thi trên app (mục 7).
4. Làm các việc còn lại.

## 3. Ngân: phòng thi và làm bài

### Chặn

- [x] **N1. Bớt thí sinh sau khi đã sinh đề thì phòng không bao giờ mở** (CV-25)
  - Ở đâu: `removeRosterStudent` trong [rooms.js](../backend/rooms.js), bước mở phòng trong [room-scheduler.js](../backend/room-scheduler.js).
  - Vì sao: bài `READY` của người bị bớt vẫn còn, nên số bài lệch với số thí sinh và lần mở phòng nào cũng bị hủy.
  - Xong khi: bớt một người sau khi sinh đề, đến giờ phòng vẫn chuyển sang `RUNNING`.
  - Đã chốt: người bị bớt từ lúc sinh đề trở đi thì không thêm lại được vào phòng đó (`STUDENT_REMOVED_AFTER_DRAW`). Có test ở [rooms.integration.test.js](../backend/test/rooms.integration.test.js).
- [ ] **N2. Đổi trạng thái phòng trả thiếu dữ liệu** (CV-32)
  - Ở đâu: `changeRoomStatus` trong [rooms.js](../backend/rooms.js).
  - Hiện tại: giảng viên bấm Tạm dừng, phòng có dừng nhưng màn hình bị sập vì không có `participants`.
  - Xong khi: trả về cùng dạng với `ROOM_DETAIL`; bốn nút Tạm dừng, Tiếp tục, Kết thúc, Đóng đều không làm sập màn hình.
- [x] **N3. Bảng kết quả luôn trống** (CV-29)
  - Ở đâu: `getRoomDetail` trong [rooms.js](../backend/rooms.js).
  - Hiện tại: thiếu trường `submission`, nên giảng viên thấy "Chưa nộp" dù CSDL đã có điểm.
  - Xong khi: thí sinh đã nộp có đủ `submission` theo mục 6.
- [ ] **N4. Đổi máy không nhận lại đáp án đã lưu** (CV-31)
  - Ở đâu: `startAttempt` và `getAttemptState` trong [attempts.js](../backend/attempts.js).
  - Xong khi: trả kèm đáp án đã lưu theo mục 6.

### Cần sửa

- [ ] **N5.** Nộp bài không được ghi log: đổi `'success'` thành `'SUCCESS'` ở [attempts.js](../backend/attempts.js) và [attempt-expiry-worker.js](../backend/attempt-expiry-worker.js) (CV-28).
- [ ] **N6.** Sửa ma trận sau khi đã sinh đề thì server báo thành công nhưng đề vẫn theo ma trận cũ. Chọn một: từ chối sửa, hoặc sinh lại đề (CV-25).
- [ ] **N7.** Phòng tự chuyển sang `FINISHED` khi mọi bài đã nộp (CV-28).
- [ ] **N8.** Câu một đáp án phải từ chối khi nhận hai lựa chọn (CV-26).
- [ ] **N9.** Từ chối tạo phòng có lịch đã qua; bỏ đuôi "(1/1)" bị thêm vào tên phòng sau khi sửa (CV-22).
- [ ] **N10.** Giảng viên luôn thấy mọi thí sinh "mất kết nối", vì `online` đang ghi cứng là `false` (CV-32).
- [ ] **N11.** Ghi trạng thái `JOINED` khi thí sinh mở phòng, để biết ai đã có mặt (CV-23).
- [ ] **N12.** Đóng khẩn cấp phải bắt buộc có lý do ở server, không chỉ ở giao diện (CV-32).
- [x] **N13.** Mỗi app chỉ còn 1 kết nối tới gateway: đã bỏ bộ kết nối cũ trong [main.cjs](../frontend/electron/main.cjs); `GatewayClient` phát `CONNECTION_UP` và `CONNECTION_DOWN` (CV-16). Thảo làm thay.
- [x] **N14.** Không trả token đăng nhập ra giao diện, chỉ giữ ở main process. Làm cùng H5 (CV-16).
- [ ] **N15.** Gỡ file sao lưu trong `database/backups/` khỏi git và thêm thư mục này vào `.gitignore`. File có mật khẩu đã băm và vẫn còn trong lịch sử git, nên hãy đổi các mật khẩu đó nếu còn dùng.
- [ ] **N16.** Viết test cho phòng thi và làm bài. Hiện chưa có test nào; nên bắt đầu từ N1 → N4.

### Tính năng còn thiếu

- [ ] **N17.** Gia hạn giờ thi; tự tạm dừng khi nhiều thí sinh mất kết nối (CV-32).
- [ ] **N18.** Trả đáp án đúng và giải thích sau khi được phép xem lại; giờ công bố điểm (CV-29).
- [ ] **N19.** Ghi log khi thí sinh đổi máy giữa giờ thi (CV-31).

## 4. Nhi: giao diện, câu hỏi, bot

### Chặn

- [x] **H1. Nối màn làm bài với server** (CV-27)
  - Ở đâu: [ExamWorkspace.tsx](../frontend/src/features/student/ExamWorkspace.tsx).
  - Hiện tại: màn thi hiện 6 câu mẫu, báo "Đã lưu" và cho nộp, nhưng không gửi gì về server.
  - Cần nối: lấy đề (`ATTEMPT_START`), lưu (`ATTEMPT_SAVE_ANSWER`), nộp (`ATTEMPT_SUBMIT`).
  - Đã chốt (FR-28): chỉ gửi khi thí sinh bấm **Lưu đáp án**, không tự lưu khi chọn. Nút đã có sẵn, cần thay `setTimeout` giả trong `commitSave` bằng lệnh thật, và cảnh báo khi nộp mà còn câu chọn rồi nhưng chưa bấm lưu.
  - Xong khi: "Đã lưu" chỉ hiện sau khi server trả lời; thoát ra vào lại vẫn còn đáp án; nộp xong thì CSDL có điểm.
- [x] **H2. Nối màn kết quả của thí sinh** (`ATTEMPT_RESULT`), thay dữ liệu mẫu trong [ResultView.tsx](../frontend/src/features/student/ResultView.tsx) (CV-29). Cần `attemptId` từ N3.

### Cần sửa

- [x] **H3.** Hiện lỗi bằng tiếng Việt trong [examClient.ts](../frontend/src/lib/examClient.ts): server gửi `INVALID_CREDENTIALS`, giao diện lại chờ `BAD_CREDENTIALS`. Bổ sung `SERVICE_UNAVAILABLE` và các mã lỗi mới của phòng thi (CV-17).
- [x] **H4.** Bỏ trang `/register` và liên kết tới nó ở màn đăng nhập, vì tài khoản do admin cấp (CV-17).
- [x] **H5.** Không lưu token vào `sessionStorage`. Làm cùng N14 (CV-17).
- [x] **H6.** Bỏ nút "Bắt đầu ca thi": nút gửi lệnh `START` mà server không có, phòng tự mở theo lịch (CV-32).
- [x] **H7.** Đồng hồ thi lấy giờ server qua `getServerTime`. Lệnh PING hiện tại bị `main.cjs` chặn (CV-27).
- [x] **H8.** Hỏi lại trước khi đăng xuất lúc đang thi (CV-27).
- [x] **H9.** Lưu danh sách mật khẩu ra file sau khi nhập thí sinh từ CSV (CV-19).
- [x] **H10.** Thêm lọc log theo người dùng (CV-34).
- [x] **H11.** Gỡ `gateway/test/__pycache__` khỏi git và thêm vào `.gitignore`.

### Tính năng còn thiếu

- [x] **H12.** Màn quản lý phòng cho admin (`/admin/rooms`), tái sử dụng `TeacherRoomsGrid`/`TeacherRoomForm`/`TeacherRoomDetailView`.
- [x] **H13.** Bot tự vào phòng, làm bài, nộp bài trong `gateway/test/load_bot.py` (CV-24).
- [x] **H14.** Thống kê bằng dữ liệu thật, gồm cả phần backend (CV-35).
- [ ] **H15.** Chạy tải 250 bot (CV-37).
- [ ] **H16.** File cài đặt (CV-40), Server Console (CV-41).

## 5. Thảo: gateway, đăng nhập, tài liệu

### Cần sửa

- [x] **T1. Cập nhật bộ test backend**: nay đạt 116/116 (gồm test mới của T4). Test phân quyền đang theo code hiện tại, tức admin được quản lý phòng; nếu câu 1 ở mục 7 chốt khác thì sửa lại.
- [x] **T2.** Sửa đặc tả theo các điểm đã chốt (CV-12): tài khoản do admin cấp; giảng viên thêm thí sinh theo MSSV, không vào bằng mã phòng.
- [x] **T3.** Gateway nhận kết nối bằng `accept4()` với `SOCK_NONBLOCK | SOCK_CLOEXEC` trong [clients.c](../gateway/src/clients.c).

### Tính năng còn thiếu

- [x] **T4.** Luyện tập: tạo lượt, làm, chấm, lịch sử (CV-33). Backend ở [practice.js](../backend/practice.js), lệnh `0x70`–`0x79`.
  - **Cho Nhi (H1, H2):** [PracticeWorkspace.tsx](../frontend/src/features/student/PracticeWorkspace.tsx) và [PracticeResultView.tsx](../frontend/src/features/student/PracticeResultView.tsx) đã lưu thật khi bấm nút, tự gửi lại lần lưu bị lỗi, và dùng đúng định dạng ở mục 6, nên có thể lấy làm mẫu. `mode="practice"` trong `ExamWorkspace` và `ResultView` không còn ai dùng, bỏ được.
  - **Cho Ngân:** cách chấm điểm đã tách thành `gradePaper` trong [grading.js](../backend/grading.js). `attempts.js` và `attempt-expiry-worker.js` vẫn có bản riêng, nên chuyển sang dùng chung.
- [x] **T5.** Đo `poll` ở 10 và 300 kết nối; thử mất mạng thật và thấy `ETIMEDOUT` (CV-38). Kết quả ở [gateway/README.md](../gateway/README.md) mục 8.

## 6. Dữ liệu Ngân và Nhi cần thống nhất

Đây là **đề xuất**, để N3, N4 và H1, H2 làm song song được. Hai người sửa lại nếu cần, trước khi code.

**Đáp án đã lưu**, trả kèm trong `ATTEMPT_START` và `ATTEMPT_STATE`:

```json
"savedAnswers": [
  { "questionId": "...", "answerValue": { "optionIds": ["o1"] }, "flagged": false, "seq": 3 }
]
```

App phải gửi tiếp từ `seq` lớn hơn số đã nhận. Nếu đếm lại từ 1, server coi là bản cũ và bỏ qua.

**Bài đã nộp**, trong từng phần tử `participants` của `ROOM_DETAIL`, đúng kiểu đã khai báo ở [roomApi.ts](../frontend/src/lib/roomApi.ts):

```json
"submission": {
  "attemptId": "...", "status": "SUBMITTED",
  "startedAt": "...", "submittedAt": "...", "durationSeconds": 540,
  "answeredCount": 4, "correctCount": 3, "totalCount": 4,
  "score": 7.5, "passed": true
}
```

`score` phải là số. Hiện server trả chuỗi `"7.50"`, làm hỏng phép tính điểm trung bình.

## 7. Việc chung

**Đã chốt (30/12/2026)**

1. **Admin được tạo và sửa phòng thi** (khớp `permissions.js`).
2. **Hai giảng viên được tổ chức thi cùng giờ**, miễn tổng số phòng giao nhau trên khoảng đệm **`[scheduled_start_at, scheduled_close_at + 30 phút)`** không vượt quá **5** (`max_running_rooms`). Đã sửa lại `validateSchedule` trong [rooms.js](../backend/rooms.js) theo sweep-line trên khoảng đệm `+30 phút`.

**Chưa có người nhận (PM/BA)**

- [ ] CV-10: viết quy tắc nhánh và review. Hạn T1, 03/01.
- [ ] CV-11: cập nhật sheet F03, F04, F21. Hạn T1, 03/01.

**Kịch bản chạy thử một ca thi**

- [ ] Giảng viên tạo phòng, thêm 2 thí sinh; phòng tự mở đúng giờ.
- [ ] Hai thí sinh thấy đề thật và khác nhau.
- [ ] Lưu đáp án, thoát ra vào lại vẫn còn.
- [ ] Đăng nhập máy khác giữa giờ: đúng bài, đúng đáp án, đồng hồ không chạy lại từ đầu.
- [ ] Giảng viên tạm dừng rồi tiếp tục: đồng hồ đứng yên, màn hình không sập.
- [ ] Một người tự nộp, một người để hết giờ.
- [ ] Giảng viên thấy đủ điểm và xuất được CSV.

## 8. Tình trạng 44 việc

| Tình trạng | Số việc | Mã |
|---|---:|---|
| Xong | 15 | 01, 02, 03, 04, 05, 09, 13, 14, 15, 16, 19, 20, 21, 22, 34 |
| Đang làm | 13 | 10, 12, 17, 23, 24, 25, 26, 27, 28, 29, 31, 32, 35 |
| Chưa bắt đầu | 5 | 33, 37, 38, 40, 41 |
| Nhóm tự xác nhận | 11 | 06, 07, 08, 11, 18, 30, 36, 39, 42, 43, 44 |

"Xong" nghĩa là chức năng chính đã chạy. Một số việc vẫn còn lỗi nhỏ ghi ở mục 3 → 5.

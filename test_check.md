# ONLINE EXAM SYSTEM – FULL TEST CHECKLIST

> Checklist kiểm thử giao diện và nghiệp vụ cho 3 vai trò: Student, Teacher, Admin.
>
> Phạm vi: kiểm thử hệ thống hiện tại. Không tự thay đổi nghiệp vụ backend đã thống nhất.
>
> Quy ước:
> - [ ] Chưa kiểm thử
> - [x] Đã kiểm thử thành công
> - [!] Có lỗi hoặc kết quả không đúng mong đợi
> - [N/A] Không áp dụng

---

## 0. Chuẩn bị môi trường kiểm thử

### 0.1. Khởi động hệ thống

- [ ] PostgreSQL đang hoạt động.
- [ ] Database đã chạy migrations.
- [ ] Backend khởi động thành công.
- [ ] Gateway khởi động thành công.
- [ ] Frontend khởi động thành công.
- [ ] Truy cập được trang web.
- [ ] Backend kết nối được PostgreSQL.
- [ ] Gateway kết nối được Backend qua Unix socket.
- [ ] Không có lỗi nghiêm trọng trong terminal.

### 0.2. Chuẩn bị tài khoản

- [ ] Tài khoản Admin.
- [ ] Tài khoản Teacher A.
- [ ] Tài khoản Teacher B.
- [ ] Tài khoản Student 01.
- [ ] Tài khoản Student 02.
- [ ] Tài khoản Student 03.
- [ ] Các tài khoản sinh viên có mã sinh viên hợp lệ.
- [ ] Có môn học, chương, chủ đề và câu hỏi phục vụ tạo đề.
- [ ] Có câu hỏi đủ điều kiện theo ma trận đề thi.

### 0.3. Kiểm tra đăng nhập chung

- [ ] Đăng nhập bằng tài khoản hợp lệ.
- [ ] Đăng nhập bằng mật khẩu sai.
- [ ] Đăng nhập bằng tài khoản không tồn tại.
- [ ] Đăng xuất.
- [ ] Tải lại trang sau đăng nhập.
- [ ] Thử truy cập trang cần đăng nhập khi chưa đăng nhập.
- [ ] Kiểm tra session sau khi tải lại trang.
- [ ] Kiểm tra thông báo lỗi khi đăng nhập thất bại.

---

# 1. STUDENT – SINH VIÊN

## 1.1. Đăng nhập và tài khoản

- [ ] Đăng nhập thành công.
- [ ] Hiển thị đúng thông tin cá nhân.
- [ ] Hiển thị đúng vai trò Student.
- [ ] Không truy cập được chức năng dành cho Teacher.
- [ ] Không truy cập được chức năng dành cho Admin.
- [ ] Đăng xuất thành công.
- [ ] Session được khôi phục khi tải lại trang.

## 1.2. Danh sách phòng thi

- [ ] Xem được danh sách phòng thi của mình.
- [ ] Hiển thị đúng tên phòng.
- [ ] Hiển thị đúng môn học.
- [ ] Hiển thị đúng thời gian bắt đầu.
- [ ] Hiển thị đúng thời gian kết thúc.
- [ ] Hiển thị đúng trạng thái WAITING.
- [ ] Hiển thị đúng trạng thái RUNNING.
- [ ] Hiển thị đúng trạng thái PAUSED.
- [ ] Hiển thị đúng trạng thái FINISHED.
- [ ] Hiển thị đúng trạng thái CLOSED.
- [ ] Không xem được dữ liệu riêng của sinh viên khác.

## 1.3. Trước giờ thi – WAITING

- [ ] Sinh viên thuộc roster của phòng.
- [ ] Sinh viên không thuộc roster không thể truy cập bài thi.
- [ ] Chưa đến thời gian chuẩn bị đề thì chưa xem được đề.
- [ ] Trong thời gian draw lead, sinh viên chưa xem được đề.
- [ ] Trong thời gian draw lead, sinh viên chưa thể thao tác làm bài.
- [ ] Tải lại trang không làm lộ đề trước giờ thi.
- [ ] Thử truy cập API bài thi trước giờ bắt đầu.
- [ ] Backend từ chối yêu cầu truy cập bài thi không đúng thời điểm.

## 1.4. Làm bài thi – RUNNING

- [ ] Phòng tự chuyển sang RUNNING đúng lịch.
- [ ] Sinh viên mở được bài thi khi phòng RUNNING.
- [ ] Hiển thị đúng danh sách câu hỏi.
- [ ] Hiển thị đúng nội dung câu hỏi.
- [ ] Hiển thị đúng các lựa chọn.
- [ ] Câu hỏi được phân bổ theo cấu hình đề.
- [ ] Đề của các sinh viên được tạo riêng.
- [ ] Thứ tự câu hỏi được giữ ổn định khi tải lại trang.
- [ ] Không bị tạo đề mới khi reconnect.
- [ ] Hiển thị thời gian làm bài còn lại.
- [ ] Timer hiển thị theo thời gian backend.
- [ ] Không thể tự ý kéo dài thời gian bằng cách chỉnh đồng hồ máy tính.
- [ ] Chọn một đáp án.
- [ ] Chọn nhiều đáp án cho câu MULTIPLE_CHOICE.
- [ ] Thay đổi đáp án trước khi Save.
- [ ] Save đáp án thành công.
- [ ] Hiển thị trạng thái SAVED sau khi lưu thành công.
- [ ] Câu chưa từng Save hiển thị UNSAVED.
- [ ] Thay đổi draft sau khi đã Save không làm mất trạng thái SAVED.
- [ ] Save thất bại không làm mất đáp án đã lưu trước đó.
- [ ] Request cũ không ghi đè đáp án mới.
- [ ] Chỉ đáp án đã lưu được sử dụng khi chấm điểm.

## 1.5. PAUSE và RESUME

- [ ] Khi giáo viên PAUSE, sinh viên không thể tiếp tục làm bài.
- [ ] Timer dừng khi phòng PAUSED.
- [ ] Thời gian còn lại được giữ nguyên.
- [ ] Khi RESUME, sinh viên tiếp tục làm bài.
- [ ] Timer tiếp tục từ thời gian còn lại.
- [ ] Thời gian PAUSE không bị trừ vào thời gian làm bài.
- [ ] Không vượt quá thời điểm đóng phòng theo lịch.

## 1.6. Nộp bài và kết thúc

- [ ] Sinh viên nộp bài thủ công thành công.
- [ ] Có xác nhận khi nộp bài.
- [ ] Không thể tiếp tục chỉnh sửa sau khi nộp.
- [ ] Không thể nộp lại để ghi đè kết quả đã chốt.
- [ ] Bài thi tự động nộp khi hết giờ.
- [ ] Bài thi được chốt khi phòng FINISH.
- [ ] Bài thi được chốt khi phòng CLOSE.
- [ ] Đáp án chưa Save không được tính điểm.
- [ ] Đáp án đã Save được chấm chính xác.
- [ ] Sinh viên xem được kết quả khi được phép.
- [ ] Không xem được đáp án đúng khi chưa được phép review.
- [ ] Không xem được bài thi của sinh viên khác.

## 1.7. Mất kết nối và khôi phục

- [ ] Ngắt kết nối khi đang làm bài.
- [ ] Kết nối lại bằng session cũ.
- [ ] Khôi phục được bài thi đang làm.
- [ ] Khôi phục được các đáp án đã Save.
- [ ] Timer không bị reset khi reconnect.
- [ ] Không tạo attempt mới khi reconnect.
- [ ] Thử đăng nhập lại trên thiết bị khác.
- [ ] Kiểm tra không có hai attempt độc lập cho cùng lượt thi.

---

# 2. TEACHER – GIÁO VIÊN

## 2.1. Đăng nhập và phân quyền

- [ ] Đăng nhập thành công.
- [ ] Hiển thị đúng thông tin giáo viên.
- [ ] Chỉ hiển thị chức năng dành cho Teacher.
- [ ] Không truy cập được chức năng quản trị Admin.
- [ ] Không truy cập được chức năng dành cho Student.
- [ ] Đăng xuất thành công.
- [ ] Session được khôi phục khi tải lại trang.

## 2.2. Quản lý danh sách phòng

- [ ] Xem danh sách phòng do mình quản lý.
- [ ] Xem đúng tên phòng.
- [ ] Xem đúng môn học.
- [ ] Xem đúng lịch thi.
- [ ] Xem đúng trạng thái phòng.
- [ ] Xem được số lượng sinh viên.
- [ ] Xem được chi tiết phòng.
- [ ] Tải lại trang không làm mất dữ liệu.
- [ ] Không quản lý được phòng của giáo viên khác.

## 2.3. Tạo phòng thi

- [ ] Tạo phòng thi thành công.
- [ ] Nhập tên phòng.
- [ ] Chọn môn học.
- [ ] Chọn thời gian bắt đầu.
- [ ] Chọn thời gian kết thúc.
- [ ] Nhập thời lượng thi.
- [ ] Nhập draw lead.
- [ ] Cấu hình ma trận đề.
- [ ] Cấu hình shuffle câu hỏi.
- [ ] Cấu hình allow review.
- [ ] Nhập danh sách sinh viên thủ công.
- [ ] Tạo phòng với nguồn danh sách EXCEL nếu giao diện hỗ trợ.
- [ ] Phòng được tạo có trạng thái WAITING.
- [ ] Dữ liệu phòng được lưu đúng trong database.

## 2.4. Kiểm tra dữ liệu đầu vào khi tạo phòng

- [ ] Không nhập tên phòng.
- [ ] Không chọn môn học.
- [ ] Thời gian kết thúc trước thời gian bắt đầu.
- [ ] Thời lượng nhỏ hơn giới hạn cho phép.
- [ ] Thời lượng lớn hơn giới hạn cho phép.
- [ ] Draw lead ngoài giới hạn cho phép.
- [ ] Ma trận đề không hợp lệ.
- [ ] Danh sách có mã sinh viên không tồn tại.
- [ ] Danh sách có sinh viên không ở trạng thái ACTIVE.
- [ ] Danh sách có mã sinh viên trùng.
- [ ] Tạo phòng với lịch xung đột.
- [ ] Tạo batch nhiều phòng.
- [ ] Kiểm tra rollback nếu batch không thể tạo đầy đủ.

## 2.5. Quản lý roster

- [ ] Thêm sinh viên vào phòng WAITING.
- [ ] Thêm nhiều sinh viên cùng lúc.
- [ ] Xóa sinh viên khỏi phòng WAITING.
- [ ] Thêm sinh viên đã tồn tại trong roster.
- [ ] Thêm sinh viên không tồn tại.
- [ ] Thêm sinh viên không ACTIVE.
- [ ] Kiểm tra số lượng sinh viên sau khi thêm.
- [ ] Kiểm tra số lượng sinh viên sau khi xóa.
- [ ] Không sửa roster khi phòng RUNNING.
- [ ] Không sửa roster khi phòng đã kết thúc.

## 2.6. Sửa cấu hình phòng

- [ ] Sửa tên phòng WAITING.
- [ ] Sửa thời gian thi WAITING.
- [ ] Sửa thời lượng thi WAITING.
- [ ] Sửa draw lead WAITING.
- [ ] Sửa ma trận đề WAITING.
- [ ] Sửa shuffle questions.
- [ ] Sửa allow review.
- [ ] Lưu thành công.
- [ ] Tải lại trang và kiểm tra dữ liệu.
- [ ] Không sửa cấu hình khi phòng RUNNING.
- [ ] Không sửa cấu hình khi phòng PAUSED.
- [ ] Không sửa cấu hình khi phòng FINISHED.
- [ ] Không sửa cấu hình khi phòng CLOSED.

## 2.7. Xóa phòng

- [ ] Xóa phòng WAITING chưa có dữ liệu thi.
- [ ] Xác nhận trước khi xóa.
- [ ] Hủy thao tác xóa.
- [ ] Không xóa được phòng đã có dữ liệu/lịch sử thi.
- [ ] Không xóa được phòng đang RUNNING.
- [ ] Không xóa được phòng PAUSED.
- [ ] Kiểm tra dữ liệu sau khi xóa.

## 2.8. Scheduler và bắt đầu thi

- [ ] Tạo phòng có giờ bắt đầu trong tương lai.
- [ ] Scheduler tự chạy khi đến thời điểm draw lead.
- [ ] Mỗi sinh viên được chuẩn bị một đề riêng.
- [ ] Attempt được tạo ở trạng thái READY.
- [ ] Sinh viên chưa thể xem đề trong thời gian chuẩn bị.
- [ ] Không tạo lại đề khi tải lại trang.
- [ ] Không tạo lại đề khi sinh viên reconnect.
- [ ] Phòng tự chuyển RUNNING đúng giờ.
- [ ] Tất cả attempt READY chuyển IN_PROGRESS đồng loạt.
- [ ] Timer bắt đầu theo lịch chung.
- [ ] Phòng không bắt đầu nếu chưa chuẩn bị đủ đề.
- [ ] Kiểm tra dữ liệu khi scheduler gặp lỗi.

## 2.9. Điều khiển phòng thi

- [ ] PAUSE phòng RUNNING.
- [ ] Kiểm tra trạng thái PAUSED.
- [ ] Kiểm tra thời gian còn lại của sinh viên.
- [ ] RESUME phòng PAUSED.
- [ ] Kiểm tra trạng thái RUNNING.
- [ ] Kiểm tra timer sau RESUME.
- [ ] FINISH phòng RUNNING.
- [ ] FINISH phòng PAUSED.
- [ ] CLOSE phòng WAITING.
- [ ] CLOSE phòng RUNNING.
- [ ] CLOSE phòng PAUSED.
- [ ] CLOSE phòng FINISHED.
- [ ] Kiểm tra lý do đóng phòng.
- [ ] Kiểm tra bài thi được chốt khi FINISH.
- [ ] Kiểm tra bài thi được chốt khi CLOSE.
- [ ] Kiểm tra không thể làm bài sau khi phòng kết thúc.

## 2.10. Xem kết quả

- [ ] Xem danh sách sinh viên trong phòng.
- [ ] Xem trạng thái attempt từng sinh viên.
- [ ] Xem trạng thái nộp bài.
- [ ] Xem điểm từng sinh viên.
- [ ] Xem thời điểm nộp bài.
- [ ] Xem chi tiết bài thi theo quyền được cấp.
- [ ] Không xem được dữ liệu phòng của giáo viên khác.

---

# 3. ADMIN – QUẢN TRỊ VIÊN

## 3.1. Đăng nhập và quyền Admin

- [ ] Đăng nhập Admin thành công.
- [ ] Hiển thị đúng vai trò Admin.
- [ ] Truy cập được khu vực quản trị.
- [ ] Không bị giới hạn như Teacher.
- [ ] Đăng xuất thành công.
- [ ] Session được khôi phục khi tải lại trang.

## 3.2. Quản lý tài khoản

- [ ] Xem danh sách tài khoản.
- [ ] Xem chi tiết tài khoản.
- [ ] Tạo tài khoản nếu giao diện hỗ trợ.
- [ ] Chỉnh sửa thông tin tài khoản nếu giao diện hỗ trợ.
- [ ] Thay đổi trạng thái tài khoản nếu giao diện hỗ trợ.
- [ ] Kiểm tra phân quyền STUDENT.
- [ ] Kiểm tra phân quyền TEACHER.
- [ ] Kiểm tra phân quyền ADMIN.
- [ ] Tài khoản không hợp lệ không thể đăng nhập.
- [ ] Kiểm tra quyền truy cập sau khi thay đổi vai trò.

## 3.3. Quản lý môn học và ngân hàng câu hỏi

- [ ] Xem danh sách môn học.
- [ ] Xem chương.
- [ ] Xem chủ đề.
- [ ] Xem ngân hàng câu hỏi.
- [ ] Tạo câu hỏi nếu giao diện hỗ trợ.
- [ ] Sửa câu hỏi nếu giao diện hỗ trợ.
- [ ] Xóa câu hỏi nếu giao diện hỗ trợ.
- [ ] Kiểm tra loại câu hỏi.
- [ ] Kiểm tra mức độ EASY/MEDIUM/HARD.
- [ ] Kiểm tra points.
- [ ] Kiểm tra options.
- [ ] Kiểm tra grading keys.
- [ ] Kiểm tra câu hỏi được dùng trong ma trận đề.
- [ ] Kiểm tra phiên bản câu hỏi nếu có.

## 3.4. Quản lý phòng thi toàn hệ thống

- [ ] Xem danh sách tất cả phòng thi.
- [ ] Xem phòng của nhiều giáo viên.
- [ ] Xem chi tiết phòng bất kỳ.
- [ ] Tạo phòng thi.
- [ ] Sửa phòng WAITING.
- [ ] Quản lý roster.
- [ ] Xóa phòng WAITING hợp lệ.
- [ ] Không xóa phòng có lịch sử thi.
- [ ] PAUSE phòng.
- [ ] RESUME phòng.
- [ ] FINISH phòng.
- [ ] CLOSE phòng.
- [ ] Kiểm tra quyền Admin không bị giới hạn bởi quyền sở hữu phòng.

## 3.5. Giám sát vận hành

- [ ] Xem trạng thái phòng trên toàn hệ thống.
- [ ] Kiểm tra số phòng RUNNING.
- [ ] Kiểm tra số phòng PAUSED.
- [ ] Kiểm tra giới hạn 5 phòng RUNNING/PAUSED.
- [ ] Kiểm tra lịch thi.
- [ ] Kiểm tra phòng có lịch xung đột.
- [ ] Kiểm tra phòng bị lỗi chuẩn bị đề.
- [ ] Kiểm tra trạng thái attempt.
- [ ] Kiểm tra log/audit nếu giao diện hỗ trợ.
- [ ] Kiểm tra các thao tác quản trị được ghi audit.

---

# 4. KIỂM THỬ PHÂN QUYỀN VÀ BẢO MẬT

## 4.1. Phân quyền theo vai trò

- [ ] Student không tạo phòng.
- [ ] Student không sửa cấu hình phòng.
- [ ] Student không thêm/xóa roster.
- [ ] Student không PAUSE/RESUME phòng.
- [ ] Student không FINISH/CLOSE phòng.
- [ ] Teacher không quản lý phòng của Teacher khác.
- [ ] Teacher không thực hiện thao tác Admin.
- [ ] Admin quản lý được phòng toàn hệ thống.
- [ ] Backend từ chối request không đủ quyền.
- [ ] Không chỉ dựa vào việc ẩn nút trên frontend để bảo vệ quyền.

## 4.2. Bảo vệ dữ liệu bài thi

- [ ] Student không xem đề trước thời điểm cho phép.
- [ ] Student không xem grading keys.
- [ ] Student không xem đáp án đúng trước khi được review.
- [ ] Student không xem bài thi của người khác.
- [ ] Student không sửa điểm.
- [ ] Student không tự thay đổi trạng thái attempt.
- [ ] Request sai attempt ID bị từ chối.
- [ ] Request sai room ID bị từ chối.
- [ ] Request hết hạn bị từ chối.

---

# 5. KIỂM THỬ TIMER, CHẤM ĐIỂM VÀ DỮ LIỆU

## 5.1. Timer

- [ ] Thời gian bắt đầu theo scheduled_start_at.
- [ ] Thời gian kết thúc không vượt scheduled_close_at.
- [ ] Timer không phụ thuộc đồng hồ frontend.
- [ ] Timer không reset khi reconnect.
- [ ] Timer dừng khi PAUSE.
- [ ] Timer tiếp tục khi RESUME.
- [ ] Timer hết hạn tự động nộp bài.
- [ ] Timer không âm.
- [ ] Phòng đóng thì attempt được chốt.

## 5.2. Chấm điểm

- [ ] Câu đúng được tính theo points.
- [ ] Câu sai được 0 điểm.
- [ ] Câu chưa Save được 0 điểm.
- [ ] MULTIPLE_CHOICE phải chọn đúng toàn bộ tập đáp án.
- [ ] Không có partial credit.
- [ ] Tổng điểm được quy đổi về thang 10.
- [ ] Điểm được làm tròn 2 chữ số.
- [ ] Pass/fail theo pass_score snapshot.
- [ ] Bài tự nộp được chấm đúng.
- [ ] Bài nộp thủ công được chấm đúng.
- [ ] Chấm lại không tạo kết quả mâu thuẫn.

## 5.3. Tính toàn vẹn dữ liệu

- [ ] Tạo phòng thành công thì dữ liệu được lưu đầy đủ.
- [ ] Tạo batch lỗi thì rollback toàn bộ.
- [ ] Thêm roster lỗi không để lại dữ liệu một phần.
- [ ] Sửa cấu hình lỗi không làm hỏng cấu hình cũ.
- [ ] Save đáp án lỗi không ghi đè đáp án cũ.
- [ ] CLOSE lỗi không làm thay đổi trạng thái phòng.
- [ ] Không xóa lịch sử thi.
- [ ] Không tạo attempt trùng.
- [ ] Không tạo đề mới khi reconnect.

---

# 6. KIỂM THỬ TÌNH HUỐNG ĐỒNG THỜI

- [ ] Hai request Save cùng một câu hỏi.
- [ ] Request Save cũ đến sau request mới.
- [ ] Sinh viên nộp bài đồng thời worker tự nộp.
- [ ] Giáo viên FINISH khi sinh viên đang Save.
- [ ] Admin CLOSE khi worker đang xử lý hết giờ.
- [ ] Scheduler chuẩn bị đề đồng thời với thao tác sửa roster.
- [ ] Scheduler chuẩn bị đề đồng thời với thao tác sửa lịch.
- [ ] Hai giáo viên thao tác cùng một phòng.
- [ ] Nhiều sinh viên reconnect cùng lúc.
- [ ] Kiểm tra không deadlock.
- [ ] Kiểm tra transaction rollback khi có lỗi.

---

# 7. KIỂM THỬ GIAO DIỆN CHUNG

- [ ] Giao diện hiển thị đúng trên desktop.
- [ ] Giao diện không bị vỡ khi thu nhỏ cửa sổ.
- [ ] Các nút có trạng thái loading.
- [ ] Các thao tác có thông báo thành công.
- [ ] Các thao tác có thông báo lỗi.
- [ ] Có xác nhận trước thao tác quan trọng.
- [ ] Không gửi request lặp khi nhấn nút nhiều lần.
- [ ] Không hiển thị dữ liệu cũ sau khi cập nhật.
- [ ] Không mất dữ liệu khi tải lại trang.
- [ ] Không có lỗi JavaScript nghiêm trọng.
- [ ] Không có lỗi API không được xử lý.
- [ ] Không có lỗi kết nối Gateway.

---

# 8. TỔNG KẾT KẾT QUẢ KIỂM THỬ

## 8.1. Thống kê

| Vai trò / Nhóm | Tổng số mục | Đã pass | Có lỗi | Chưa test |
|---|---:|---:|---:|---:|
| Student | | | | |
| Teacher | | | | |
| Admin | | | | |
| Phân quyền và bảo mật | | | | |
| Timer và chấm điểm | | | | |
| Đồng thời và dữ liệu | | | | |
| Giao diện chung | | | | |

## 8.2. Danh sách lỗi phát hiện

| STT | Vai trò | Chức năng | Các bước tái hiện | Kết quả thực tế | Kết quả mong đợi | Mức độ |
|---|---|---|---|---|---|---|
| 1 | | | | | | |
| 2 | | | | | | |
| 3 | | | | | | |

## 8.3. Thông tin môi trường

- Ngày kiểm thử:
- Người kiểm thử:
- Branch:
- Commit:
- Backend version:
- Frontend version:
- Browser:
- Database:
- Kết quả tổng thể: PASS / FAIL / NEEDS FIX

---

**Nguyên tắc:** Khi phát hiện lỗi, ghi nhận kết quả thực tế trước. Không tự ý thay đổi nghiệp vụ backend đã thống nhất chỉ để làm cho checklist pass. Phân loại lỗi thuộc Frontend, Gateway, Backend, Database hay cấu hình môi trường trước khi sửa.
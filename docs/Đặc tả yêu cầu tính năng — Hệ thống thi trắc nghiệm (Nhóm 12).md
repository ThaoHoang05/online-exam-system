# Đặc tả yêu cầu tính năng — Hệ thống thi trắc nghiệm (Nhóm 12)

Dec 18, 2026 · @ThaoHoang

## 1. Tổng quan và phạm vi

Hệ thống cho phép giảng viên tổ chức thi trắc nghiệm trên mạng LAN: **tối đa 5 phòng thi cùng lúc, mỗi phòng 50 thí sinh (250 người làm bài đồng thời)**, cùng chế độ luyện tập và xem kết quả. Thí sinh và giảng viên dùng một app desktop (Electron + React). Tài liệu này mô tả **hệ thống phải làm gì**, nhìn từ phía người dùng. Kiến trúc gateway, giao thức truyền và cách cài đặt mạng nằm ở tài liệu riêng.

Mỗi yêu cầu có mã `FR-xx`, ghi kèm mã chức năng `Fxx` trong kế hoạch và dòng tương ứng trong sheet của nhóm. Ưu tiên: **Must** = thiếu thì không tổ chức thi được; **Should** = cần cho demo đầy đủ; **Could** = làm nếu còn thời gian.

**Con số ràng buộc**

| Thông số | Giá trị | Ghi chú |
| --- | --- | --- |
| Phòng đang thi cùng lúc tối đa | 5 | Phòng thứ 6 không bắt đầu được cho tới khi một phòng kết thúc |
| Thí sinh tối đa mỗi phòng | 50 | Giảng viên đặt sức chứa từ 1 đến 50 |
| Phòng chờ (chưa bắt đầu) tối đa | 10 | Đề xuất, cần chốt (mục 11) |
| Thời lượng một bài thi | 5–180 phút | Đề xuất |
| Số câu một đề | 5–100 câu | Đề xuất |
| Lựa chọn mỗi câu | 2–6 | Có thể có nhiều đáp án đúng |
| Thang điểm | 10 | Làm tròn 2 chữ số thập phân |

**Ngoài phạm vi:** thi qua Internet; giám sát bằng webcam; khóa máy hay chặn ứng dụng khác trên máy thí sinh; câu hỏi tự luận, điền khuyết, có hình hoặc âm thanh; nhập điểm sang hệ thống đào tạo của trường.

## 2. Vai trò và phân quyền

Hệ thống có ba vai trò cố định; **giảng viên tạo câu hỏi, quản trị viên quản lý khung ngân hàng câu hỏi**, thí sinh không bao giờ thấy ngân hàng. Mỗi tài khoản có đúng một vai trò.

| Vai trò | Là ai | Có tài khoản bằng cách nào | Việc chính |
| --- | --- | --- | --- |
| Quản trị viên | Người vận hành hệ thống | Tạo sẵn khi cài đặt | Quản lý tài khoản và vai trò; quản lý chủ đề, mức độ; kiểm duyệt câu hỏi; cấu hình giới hạn; xem log; đóng khẩn cấp một phòng. Không soạn đề, không coi thi |
| Giảng viên | Người ra đề và coi thi; tạo phòng thì là **chủ phòng** | Quản trị viên tạo hoặc nâng quyền | Soạn câu hỏi vào ngân hàng chung; tạo, bắt đầu, giám sát phòng của mình; xem kết quả phòng của mình |
| Thí sinh | Sinh viên | Quản trị viên tạo, thường là nhập danh sách từ file CSV | Luyện tập, vào phòng, làm bài, nộp bài, xem kết quả của mình |

**FR-01 · Ma trận phân quyền** (F05, sheet dòng 7 · Must). Hệ thống kiểm tra quyền ở phía máy chủ cho từng thao tác; ẩn nút trên giao diện chỉ để dễ dùng, không thay cho kiểm tra. Không tin vai trò, mã người dùng hay danh sách người nhận do app gửi lên.

| Thao tác | Quản trị viên | Giảng viên | Thí sinh |
| --- | --- | --- | --- |
| Tạo tài khoản giảng viên, đổi vai trò, khóa / mở khóa tài khoản | Có | Không | Không |
| Tạo, sửa, xóa chủ đề và mức độ | Có (không xóa mục đang dùng) | Không | Không |
| Thêm câu hỏi | Không | Có | Không |
| Sửa câu hỏi | Không | Câu của mình | Không |
| Ẩn câu hỏi | Mọi câu | Câu của mình | Không |
| Xóa hẳn câu hỏi | Câu chưa dùng trong bài thi nào | Câu của mình, chưa dùng trong bài thi nào | Không |
| Xem ngân hàng kèm đáp án đúng | Có | Có | Không |
| Tạo, sửa, bắt đầu, tạm dừng, gia hạn phòng | Không | Phòng của mình | Không |
| Đóng khẩn cấp phòng đang thi | Mọi phòng | Phòng của mình | Không |
| Xem danh sách phòng | Tất cả | Tất cả | Phòng mình được thêm vào |
| Vào phòng, làm bài, nộp bài | Không | Không | Có |
| Luyện tập | Không | Có (để thử đề) | Có |
| Xem kết quả | Tất cả | Phòng của mình | Bài của mình |
| Xem thống kê | Toàn hệ thống | Phòng của mình | Của mình |
| Xem log hoạt động | Có | Không | Không |
| Đổi giới hạn hệ thống | Có | Không | Không |

**Tiêu chí chấp nhận**

- Thí sinh gửi yêu cầu bắt đầu phòng → bị từ chối với lỗi *Không có quyền*; trạng thái phòng không đổi.
- Giảng viên A sửa câu hỏi do giảng viên B tạo → bị từ chối.
- Hệ thống phân biệt ba lỗi: *Chưa đăng nhập*, *Phiên đã hết hiệu lực*, *Không có quyền*.
- Đổi vai trò hoặc khóa một tài khoản đang đăng nhập → phiên đó bị thu hồi ngay, app hiện lý do và về màn hình đăng nhập.

## 3. Vòng đời phòng thi và bài làm

Một phòng đi từ **Chờ** sang **Đang thi** rồi **Đã kết thúc**; bài làm của thí sinh chỉ được sinh ra khi phòng bắt đầu và đóng hẳn khi nộp.

*Diagram: Phòng nhận người khi Chờ; đề sinh lúc bắt đầu; bài nộp rồi là đóng (vòng đời phòng thi · 5 trạng thái; bài làm · 3 trạng thái)*

Chỉ ở trạng thái Chờ phòng mới nhận người, sửa cấu hình hoặc bị xóa. Khi Tạm dừng, hệ thống không nhận đáp án mới và giờ kết thúc lùi đúng bằng thời gian dừng. Đã kết thúc và Đã hủy là hai trạng thái cuối, không quay lại được.

## 4. Tài khoản, đăng nhập và phiên

Mỗi tài khoản chỉ có **một phiên đăng nhập còn hiệu lực**; đăng nhập ở máy mới thì phiên ở máy cũ bị thu hồi. Mật khẩu không bao giờ được lưu hay ghi log ở dạng rõ.

| Mã | Yêu cầu | Chức năng · Ưu tiên | Tiêu chí chấp nhận |
| --- | --- | --- | --- |
| FR-02 | **Cấp tài khoản.** Không có tự đăng ký. Quản trị viên nhập danh sách thí sinh từ file CSV và tạo từng giảng viên: tên đăng nhập (3–32 ký tự `a–z 0–9 . _`, tự chuyển về chữ thường), họ tên (1–100 ký tự), mã số sinh viên (thí sinh), email (không bắt buộc). Hệ thống sinh mật khẩu tạm; người dùng phải đổi ở lần đăng nhập đầu. Mật khẩu ≥ 8 ký tự, có cả chữ và số. | F01 · Must | Tên đăng nhập, email, mã số sinh viên không trùng; hai yêu cầu đồng thời cùng tên chỉ tạo được một tài khoản. File CSV được xem thử trước khi nhập, lỗi báo theo từng dòng và từng trường. Mật khẩu tạm chỉ hiện một lần cho quản trị viên. Chưa đổi mật khẩu tạm thì không dùng được chức năng nào khác. |
| FR-03 | **Đăng nhập.** Bằng tên đăng nhập hoặc email + mật khẩu. Thành công thì vào trang chủ theo vai trò. | F02 · Must | Sai tên và sai mật khẩu báo **cùng một** thông báo. Sai 5 lần trong 15 phút → tài khoản tạm khóa 15 phút, app hiện thời gian còn lại. Tài khoản bị khóa báo “Tài khoản đã bị khóa, liên hệ quản trị viên”. |
| FR-04 | **Một phiên mỗi tài khoản.** Đăng nhập mới thu hồi phiên cũ trong cùng một thao tác. | F02 · Must | Máy cũ nhận thông báo “Tài khoản vừa đăng nhập ở máy khác” trong ≤ 2 giây và về màn hình đăng nhập. Nếu đang thi, bài làm chuyển sang máy mới (FR-31). |
| FR-05 | **Thời hạn phiên.** Phiên hết sau 30 phút không hoạt động; không bao giờ hết khi đang làm bài thi. App nhớ phiên để mất mạng rồi nối lại không phải đăng nhập lại. | F02 · Must | Mất mạng 2 phút rồi nối lại → vẫn đăng nhập. Để app rảnh 31 phút ngoài giờ thi → thao tác kế tiếp báo “Phiên đã hết hiệu lực”. |
| FR-06 | **Đăng xuất.** Thu hồi phiên ngay. | F02 · Must | Đang thi mà bấm đăng xuất → hộp xác nhận nói rõ đồng hồ vẫn chạy và hết giờ thì bài tự nộp. |
| FR-07 | **Đổi mật khẩu.** Phải nhập đúng mật khẩu hiện tại; mật khẩu mới theo quy tắc FR-02 và khác mật khẩu cũ. | F01 · Must | Đổi xong, mọi phiên của tài khoản bị thu hồi và phải đăng nhập lại. Không đổi được khi đang trong bài thi. |
| FR-08 | **Quản lý tài khoản (quản trị viên).** Danh sách có tìm kiếm, lọc theo vai trò và trạng thái, phân trang 20 dòng. Tạo tài khoản giảng viên; đổi vai trò; khóa / mở khóa; đặt lại mật khẩu tạm. | F01 · Must | Mật khẩu tạm buộc đổi ở lần đăng nhập đầu. Tài khoản đã có bài thi không xóa được, chỉ khóa. Không hạ quyền hoặc khóa được quản trị viên cuối cùng. |

Các giới hạn số lần và thời gian trong bảng là đề xuất, lấy theo tài liệu phần mạng của Thảo; nhóm có thể chỉnh khi cài đặt.

## 5. Ngân hàng câu hỏi, phân loại và luyện tập

Có **một ngân hàng câu hỏi chung** cho mọi giảng viên; mỗi câu thuộc một chủ đề và một mức độ, và câu đã xuất hiện trong bài thi thì không bao giờ bị xóa hẳn hay sửa đè. Luyện tập lấy câu từ cùng ngân hàng nhưng lưu tách hẳn khỏi bài thi.

**Một câu hỏi gồm**

| Trường | Quy tắc |
| --- | --- |
| Nội dung | Bắt buộc, 1–2.000 ký tự, chữ thuần |
| Lựa chọn | 2–6 lựa chọn, mỗi lựa chọn 1–500 ký tự, không trùng nhau |
| Đáp án đúng | Ít nhất 1; có hơn 1 thì là câu **nhiều đáp án** |
| Chủ đề | Bắt buộc, chọn từ danh mục |
| Mức độ | Bắt buộc: Dễ, Trung bình, Khó |
| Giải thích | Tùy chọn, tối đa 2.000 ký tự; hiện khi công bố đáp án |
| Trạng thái | Hiển thị hoặc ẩn; câu ẩn không được chọn vào đề mới |
| Tác giả, ngày tạo, phiên bản | Hệ thống tự ghi |

| Mã | Yêu cầu | Chức năng · Ưu tiên | Tiêu chí chấp nhận |
| --- | --- | --- | --- |
| FR-09 | **Danh mục chủ đề và mức độ.** Quản trị viên thêm, đổi tên, xóa chủ đề. Mức độ cố định ba giá trị. | F07 · Must | Tên chủ đề không trùng (không phân biệt hoa thường). Xóa chủ đề đang có câu hỏi → bị từ chối, báo số câu đang dùng. |
| FR-10 | **Thêm câu hỏi.** Giảng viên nhập theo bảng trên. | F07 · Must | Thiếu trường bắt buộc hoặc không có đáp án đúng → không lưu, báo đúng trường lỗi. |
| FR-11 | **Sửa, ẩn, xóa câu hỏi.** Sửa câu **chưa** dùng trong bài thi thì sửa trực tiếp; sửa câu **đã** dùng thì tạo phiên bản mới. | F07, F16 · Must | Bài thi cũ vẫn hiển thị đúng nội dung và đáp án lúc thi. Xóa câu đã dùng → bị từ chối, gợi ý ẩn. Câu đang nằm trong một phòng chưa bắt đầu vẫn sửa được; đề sinh lúc bắt đầu dùng bản mới nhất. |
| FR-12 | **Tìm và lọc câu hỏi.** Theo từ khóa trong nội dung, chủ đề, mức độ, tác giả, trạng thái; phân trang 20 dòng. | F07 · Must | Mỗi trang hiện tổng số câu khớp bộ lọc. |
| FR-13 | **Kiểm tra đủ câu theo cơ cấu.** Khi tạo phòng hoặc lượt luyện tập, hệ thống đếm câu hiển thị theo từng ô *chủ đề × mức độ* được yêu cầu. | F07 · Must | Thiếu thì báo rõ ô nào thiếu bao nhiêu, ví dụ “Mạng máy tính · Khó: cần 10, có 7”. |
| FR-14 | **Tạo lượt luyện tập.** Chọn một hoặc nhiều chủ đề, mức độ (hoặc trộn) và số câu 5–50. Câu được chọn ngẫu nhiên, không trùng trong một lượt. | F08 · Should | Không đủ câu → báo như FR-13, không tạo lượt. |
| FR-15 | **Làm và chấm luyện tập.** Không tính giờ. Đáp án được lưu khi bấm **Lưu đáp án** ở từng câu, như bài thi (FR-28). Nộp xong hiện điểm, đáp án đúng và giải thích từng câu. | F08 · Should | Đóng app giữa chừng rồi mở lại → tiếp tục đúng lượt đang dở với các đáp án đã lưu. Chấm theo cùng quy tắc với bài thi (FR-34). |
| FR-16 | **Lịch sử luyện tập.** Danh sách các lượt đã nộp, mở lại để xem từng câu. | F08 · Should | Lượt luyện tập không xuất hiện trong kết quả thi và thống kê bài thi. |

## 6. Phòng thi và giám sát

Giảng viên tạo phòng ở trạng thái chờ, thêm thí sinh vào phòng theo MSSV, và **đề riêng cho từng thí sinh chỉ được sinh vào lúc bắt đầu**. Toàn hệ thống chỉ có tối đa 5 phòng đang thi; phòng chờ không chiếm suất này.

**Cấu hình một phòng**

| Trường | Quy tắc | Mặc định |
| --- | --- | --- |
| Tên phòng | 1–100 ký tự | — |
| Mã phòng | 6 ký tự chữ + số, hệ thống tự sinh, không trùng | Tự sinh |
| Thời lượng | 5–180 phút | 45 phút |
| Cơ cấu đề | Danh sách dòng *chủ đề · mức độ · số câu*; tổng 5–100 câu | — |
| Sức chứa | 1–50 thí sinh | 50 |
| Điểm đạt | 0–10, bước 0,5 | 5 |
| Xáo thứ tự câu / xáo lựa chọn | Bật hoặc tắt | Bật / Bật |
| Khi nào thí sinh xem điểm | Ngay sau khi nộp · Sau khi phòng kết thúc · Không cho xem | Ngay sau khi nộp |
| Khi nào thí sinh xem đáp án đúng | Sau khi phòng kết thúc · Không cho xem | Sau khi phòng kết thúc |

| Mã | Yêu cầu | Chức năng · Ưu tiên | Tiêu chí chấp nhận |
| --- | --- | --- | --- |
| FR-17 | **Tạo phòng.** Giảng viên nhập cấu hình trên; phòng tạo ra ở trạng thái **Chờ**. | F09 · Must | Ngân hàng thiếu câu cho cơ cấu → không tạo, báo như FR-13. Đã có 10 phòng chờ → báo “Đã đủ số phòng chờ”. Danh sách thí sinh nhập bằng MSSV hoặc từ file Excel (FR-20). Mã phòng chỉ để nhận biết phòng, không dùng để vào phòng. |
| FR-18 | **Sửa hoặc xóa phòng chờ.** Chỉ khi phòng còn ở trạng thái Chờ. | F09 · Should | Giảm sức chứa xuống dưới số người đã vào → bị từ chối. Xóa phòng có người → họ nhận thông báo “Phòng đã bị hủy” và về danh sách phòng. |
| FR-19 | **Danh sách phòng.** Mỗi dòng: tên, giảng viên, trạng thái, sĩ số (ví dụ `32/50`), thời lượng. Lọc theo trạng thái, phân trang 20 dòng. | F10 · Must | Danh sách tự cập nhật khi có người vào hoặc phòng đổi trạng thái, không cần tải lại (≤ 2 giây). Không bao giờ chứa đề hay đáp án. |
| FR-20 | **Thêm thí sinh vào phòng.** Chủ phòng thêm thí sinh theo MSSV, gõ tay hoặc từ file Excel, khi phòng còn ở trạng thái Chờ. Thí sinh không tự vào phòng bằng mã; phòng được thêm vào sẽ hiện trong danh sách phòng của thí sinh. | F11 · Must | MSSV không tồn tại, tài khoản bị khóa, trùng trong file hoặc đã có trong phòng → báo rõ MSSV nào, không thêm ai. Vượt sức chứa thì hệ thống tự tạo thêm phòng cùng cấu hình cho số thí sinh còn lại, tối đa 5 phòng và 250 thí sinh cho một đợt; quá mức đó → bị từ chối. Thí sinh không có trong danh sách không mở được phòng. Một thí sinh chỉ ở trong một phòng thi tại một thời điểm: tạo phòng, thêm thí sinh hoặc đổi lịch làm trùng giờ với phòng khác của họ → bị từ chối, báo rõ MSSV. |
| FR-21 | **Bớt thí sinh khỏi phòng chờ.** Chủ phòng bớt được thí sinh trước khi phòng bắt đầu. Hệ thống sinh đề trước giờ thi 5–15 phút (thí sinh chưa xem được); bớt thí sinh từ lúc đã sinh đề thì đề của họ bị hủy và **không thêm lại được** vào phòng đó. Thí sinh không tự rời phòng. | F11 · Should | Sĩ số giảm ngay trên màn hình của mọi người đang xem phòng. Thí sinh bị bớt không còn thấy phòng đó. Thêm lại thí sinh đã bớt sau khi sinh đề → bị từ chối, báo rõ MSSV; phòng vẫn mở đúng giờ với các thí sinh còn lại. |
| FR-22 | **Bắt đầu phòng.** Chỉ chủ phòng, chỉ khi phòng đang Chờ và có ít nhất 1 thí sinh. Danh sách thí sinh được chốt tại thời điểm này. | F12 · Must | Đã có 5 phòng đang thi → báo “Đã đủ 5 phòng đang thi, vui lòng chờ”, phòng vẫn Chờ. Bấm bắt đầu hai lần không sinh lại đề hay đặt lại đồng hồ. Mọi thí sinh trong phòng thấy đề trong ≤ 2 giây. |
| FR-23 | **Sinh đề riêng cho từng thí sinh.** Mỗi người nhận đúng cơ cấu của phòng (cùng số câu mỗi ô chủ đề × mức độ), nhưng câu cụ thể được chọn ngẫu nhiên và xáo theo cấu hình. | F11, F12 · Must | Đề được lưu lại nguyên vẹn (câu, phiên bản câu, thứ tự, thứ tự lựa chọn). Không câu nào lặp trong một đề. Hai thí sinh ngồi cạnh nhau nhìn chung được thứ tự câu khác nhau. Tới giờ sinh đề mà ngân hàng thiếu câu → phòng không mở, chủ phòng nhận thông báo kèm chủ đề và mức độ còn thiếu; đủ câu thì hệ thống tự sinh đề lại. |
| FR-24 | **Giám sát phòng.** Chủ phòng thấy từng thí sinh: trực tuyến / mất kết nối, số câu đã làm, đã nộp chưa; và thời gian còn lại của phòng. | F20 · Should | Thí sinh rút cáp mạng → hiện “Mất kết nối” trong ≤ 35 giây. Số câu đã làm cập nhật trong ≤ 5 giây. Chủ phòng **không** thấy thí sinh chọn đáp án nào. |
| FR-25 | **Tạm dừng, tiếp tục, gia hạn.** Chủ phòng tạm dừng và tiếp tục phòng; hệ thống tự tạm dừng khi ≥ 30% thí sinh chưa nộp bị mất kết nối trong 30 giây. Chủ phòng cộng thêm 1–60 phút cho cả phòng. | F20 · Should | Khi tạm dừng: đồng hồ của mọi người đứng yên, màn hình làm bài bị khóa với dòng “Phòng đang tạm dừng”. Tiếp tục thì giờ kết thúc lùi đúng bằng thời gian đã dừng. Phòng đang tạm dừng mà tới giờ đóng theo lịch thì tự kết thúc, mọi bài được nộp với các đáp án đã lưu. Tự tạm dừng thì chỉ chủ phòng mới cho tiếp tục. Mọi lần tạm dừng, gia hạn đều ghi log. |
| FR-26 | **Kết thúc và đóng khẩn cấp.** Phòng tự chuyển sang **Đã kết thúc** khi mọi bài đã nộp. Chủ phòng hoặc quản trị viên đóng khẩn cấp (bắt buộc nhập lý do). | F12, F14 · Must | Đóng khẩn cấp nộp ngay mọi bài với các đáp án đã lưu và chấm bình thường. Phòng kết thúc thì giải phóng một suất trong 5 phòng đang thi. |

## 7. Làm bài, nộp bài và chấm điểm

Thí sinh chọn đáp án rồi bấm **Lưu đáp án** thì app mới gửi lên máy chủ; lựa chọn chưa bấm lưu không được tính. **Đáp án đã báo “Đã lưu” thì không bao giờ bị mất**, kể cả khi mất mạng, đóng app hay đổi máy. Giờ thi do máy chủ quyết định, không phụ thuộc giờ máy thí sinh.

| Mã | Yêu cầu | Chức năng · Ưu tiên | Tiêu chí chấp nhận |
| --- | --- | --- | --- |
| FR-27 | **Nhận và hiển thị đề.** Mỗi màn hình một câu, kèm bảng số câu để nhảy nhanh (ô đã làm, chưa làm, đánh dấu khác màu và có ký hiệu). Câu nhiều đáp án ghi rõ “Chọn tất cả đáp án đúng”. | F12, F17 · Must | Dữ liệu gửi về máy thí sinh **không chứa** đáp án đúng hay giải thích. Mở lại app giữa giờ → thấy đúng đề, đúng thứ tự, đúng các đáp án đã lưu. |
| FR-28 | **Chọn, đổi và lưu đáp án.** Chọn hoặc bỏ chọn chỉ thay đổi trên máy; bấm **Lưu đáp án** mới gửi lên máy chủ. Mỗi câu hiện trạng thái **Chưa lưu đáp án** / **Đang lưu** / **Đã lưu** / **Lưu thất bại, đang thử lại**. | F13 · Must | Chọn mà chưa bấm lưu → máy chủ không nhận gì. Lưu lần lượt A → B → C → kết quả lưu là C, kể cả khi các lần lưu đến máy chủ sai thứ tự. Độ trễ từ lúc bấm lưu đến “Đã lưu” dưới 300 ms với 95% số lần khi đủ 250 người thi. |
| FR-29 | **Đánh dấu để xem lại.** Thí sinh gắn cờ cho câu muốn quay lại. | F17 · Should | Cờ được giữ khi mở lại app; không ảnh hưởng điểm. |
| FR-30 | **Đồng hồ đếm ngược.** Hiện thời gian còn lại tính theo giờ máy chủ; cảnh báo khi còn 5 phút và 1 phút. | F19 · Must | Đồng hồ của các máy trong phòng lệch nhau dưới 1 giây. Chỉnh giờ máy thí sinh lệch 5 phút → đồng hồ vẫn đúng. |
| FR-31 | **Mất kết nối và đổi máy.** Mất mạng: app hiện dải báo “Mất kết nối — đang thử lại”, thí sinh vẫn chọn đáp án được, app giữ các đáp án đã bấm lưu nhưng chưa gửi được và gửi khi có mạng lại. Đăng nhập ở máy khác: bài làm chuyển sang máy mới. | F18 · Must | Rút cáp 60 giây rồi cắm lại → mọi đáp án đã bấm lưu đều đến máy chủ, không ghi trùng. Máy cũ nhận “Bài làm đã chuyển sang máy khác” và ngừng gửi đáp án. Lần lưu sau giờ kết thúc không được tính. |
| FR-32 | **Nộp bài.** Nút Nộp bài mở hộp xác nhận ghi số câu chưa làm, số câu có lựa chọn chưa bấm lưu và số câu chưa lưu xong. | F14 · Must | Nộp xong không sửa được nữa. Bấm nộp hai lần hoặc từ hai máy chỉ tính một lần. Còn câu “Lưu thất bại” thì hộp xác nhận cảnh báo rõ. |
| FR-33 | **Tự nộp khi hết giờ.** Máy chủ nộp mọi bài còn mở khi quá giờ kết thúc, kể cả bài của thí sinh đang mất kết nối. | F14 · Must | Bài được nộp trong ≤ 60 giây sau giờ kết thúc. App hiện “Đã hết giờ, bài đã được nộp tự động”. Nhật ký ghi bài nào nộp tay, bài nào tự nộp. |
| FR-34 | **Chấm điểm.** Một câu đúng khi chọn **đúng và đủ** mọi đáp án đúng và không chọn đáp án sai; không có điểm từng phần; câu bỏ trống là sai. Đạt khi điểm ≥ điểm đạt của phòng. | F14 · Must | Chấm ngay khi nộp; điểm lưu trên máy chủ, không nhận điểm do app tính. 250 bài tự nộp cùng lúc được chấm xong trong ≤ 60 giây. |

Cách tính điểm, làm tròn 2 chữ số thập phân:

```latex
\text{Điểm} = \frac{\text{số câu đúng}}{\text{tổng số câu của đề}} \times 10
```

## 8. Kết quả, thống kê, log và quản trị

Mọi điểm và thống kê đều tính từ **bài đã nộp**, lưu trên máy chủ; bài đang làm và lượt luyện tập không bao giờ lẫn vào kết quả thi chính thức. Ai được xem gì theo ma trận ở mục 2.

| Mã | Yêu cầu | Chức năng · Ưu tiên | Tiêu chí chấp nhận |
| --- | --- | --- | --- |
| FR-35 | **Kết quả của thí sinh.** Danh sách bài đã nộp: phòng, ngày thi, điểm, Đạt / Không đạt, số câu đúng / tổng, giờ nộp, nộp tay hay tự nộp. Mở từng bài để xem lại đề và lựa chọn của mình. | F15 · Must | Điểm và đáp án đúng chỉ hiện đúng lúc cấu hình phòng cho phép; trước đó hiện “Kết quả sẽ công bố sau khi phòng kết thúc”. Phân trang 20 dòng. |
| FR-36 | **Kết quả của phòng (chủ phòng).** Bảng thí sinh: điểm, Đạt, thời gian làm, cách nộp, số lần mất kết nối; sắp xếp theo từng cột. Tóm tắt: điểm trung bình, cao nhất, thấp nhất, tỷ lệ đạt. | F15 · Must | Giảng viên khác không mở được kết quả phòng này. Số liệu tóm tắt khớp với bảng chi tiết. |
| FR-37 | **Xuất kết quả phòng ra file CSV.** Cột: MSSV, họ tên, điểm, Đạt, giờ nộp, cách nộp. | F15 · Should | Mở được bằng Excel, hiển thị đúng tiếng Việt. |
| FR-38 | **Thống kê và biểu đồ.** Thí sinh: điểm qua các lần thi (biểu đồ đường) và tỷ lệ câu đúng theo chủ đề (biểu đồ cột). Chủ phòng: phân bố điểm của phòng và tỷ lệ trả lời đúng từng câu để thấy câu khó. | F16 · Should | Chỉ tính bài đã nộp của phòng đã công bố điểm. Luyện tập xem ở một mục riêng, không trộn vào. |
| FR-39 | **Lưu trữ bài thi.** Giữ vĩnh viễn: đề đã giao, lựa chọn cuối cùng từng câu, điểm, trạng thái, giờ bắt đầu, giờ nộp, các lần tạm dừng và gia hạn. | F16 · Must | Sửa hoặc ẩn câu hỏi gốc không làm đổi nội dung hay điểm của bài đã thi. |
| FR-40 | **Ghi log hoạt động.** Mỗi dòng: thời gian, người dùng, địa chỉ IP, hành động, đối tượng, kết quả. Ghi: đăng nhập đúng và sai, đăng xuất, đổi mật khẩu, khóa tài khoản, đổi vai trò, thao tác trên câu hỏi và phòng, tạm dừng, gia hạn, đóng khẩn cấp, nộp bài, đổi máy, bị từ chối vì thiếu quyền. | F06 · Should | **Không bao giờ** ghi mật khẩu, mã phiên hay đáp án thí sinh chọn. Ghi log lỗi không làm hỏng thao tác chính. |
| FR-41 | **Xem log (quản trị viên).** Lọc theo người dùng, khoảng ngày, loại hành động, kết quả; phân trang 50 dòng; mới nhất lên đầu. | F06 · Should | Lọc một người trong một ngày → chỉ còn dòng của người đó trong ngày đó. Log giữ ít nhất 90 ngày. |
| FR-42 | **Cấu hình hệ thống (quản trị viên).** Số phòng chờ tối đa, ngưỡng tự tạm dừng, thời hạn phiên, số lần đăng nhập sai cho phép. | F05 · Should | Giảm được nhưng không vượt 5 phòng đang thi và 50 thí sinh mỗi phòng. Đổi cấu hình không ảnh hưởng phòng đang thi. Mỗi thay đổi ghi log. |
| FR-43 | **Bảng điều khiển máy chủ (Server Console).** Trên máy chủ: số người đang trực tuyến, các phòng đang thi, log theo thời gian thực, bật / tắt dịch vụ. | F23 · Could | Số liệu lệch thực tế không quá 5 giây. |

## 9. Giao diện người dùng

App desktop có **21 màn hình chia theo ba vai trò**; mọi màn hình lấy dữ liệu từ máy chủ, nên mở lại app luôn thấy đúng trạng thái hiện tại (F17).

**FR-44 · Màn hình theo vai trò** (Must)

| Vai trò | Màn hình |
| --- | --- |
| Mọi người | Đăng nhập · Đổi mật khẩu |
| Thí sinh | Trang chủ (phòng đang mở, kết quả gần đây) · Danh sách phòng · Phòng chờ · Làm bài · Kết quả và xem lại bài · Luyện tập (chọn → làm → xem kết quả) · Thống kê cá nhân |
| Giảng viên | Ngân hàng câu hỏi (danh sách, thêm / sửa) · Phòng của tôi · Tạo / sửa phòng · Giám sát phòng · Kết quả và thống kê phòng |
| Quản trị viên | Quản lý tài khoản · Chủ đề và mức độ · Kiểm duyệt câu hỏi · Tất cả phòng · Log hoạt động · Cấu hình hệ thống |

**FR-45 · Trạng thái mọi màn hình phải có** (Must)

- **Đang tải:** hiện khung chờ, không để màn hình trắng.
- **Rỗng:** câu chữ hướng dẫn, ví dụ “Chưa có phòng nào đang mở”.
- **Đang gửi:** nút vừa bấm bị khóa cho tới khi có trả lời, không coi là thành công chỉ vì đã gửi đi.
- **Lỗi:** câu thông báo theo bảng dưới, có nút thử lại khi phù hợp.
- **Mất kết nối:** dải báo cố định trên cùng; tự biến mất khi nối lại được.
- **Phiên bị thu hồi** (hết hạn, đăng nhập nơi khác, bị khóa, đổi vai trò): ngừng mọi thao tác, hiện lý do, về màn hình đăng nhập.

**FR-46 · Thông báo lỗi người dùng thấy** (Must)

| Tình huống | Câu hiển thị | App làm gì tiếp |
| --- | --- | --- |
| Chưa đăng nhập | Bạn cần đăng nhập để tiếp tục | Về màn hình đăng nhập |
| Phiên hết hiệu lực | Phiên đăng nhập đã hết hạn, vui lòng đăng nhập lại | Về màn hình đăng nhập |
| Không có quyền | Bạn không có quyền thực hiện thao tác này | Ở lại màn hình |
| Dữ liệu nhập sai | Chỉ rõ trường và lý do, ví dụ “Thời lượng phải từ 5 đến 180 phút” | Tô đỏ trường lỗi |
| Thao tác quá nhiều lần | Bạn thao tác quá nhanh, thử lại sau N giây | Khóa nút tới hết thời gian chờ |
| Phòng đủ người | Phòng đã đủ người | Ở lại danh sách phòng |
| Đã đủ 5 phòng đang thi | Đã đủ 5 phòng đang thi, vui lòng chờ một phòng kết thúc | Phòng vẫn ở trạng thái Chờ |
| Phòng không nhận thêm người | Phòng đã bắt đầu hoặc đã kết thúc | Về danh sách phòng |
| Bài đã đóng | Bài làm đã được nộp, không thể thay đổi | Sang màn hình kết quả |
| Máy chủ trả lời chậm hoặc tạm không phục vụ | Hệ thống đang bận, đang thử lại… | Tự thử lại một lần; đáp án bài thi giữ ở máy cho tới khi lưu được |

Giao diện dùng tiếng Việt, chạy tốt ở màn hình từ 1366 × 768 trở lên, và dùng được hoàn toàn bằng bàn phím khi làm bài (phím mũi tên chuyển câu, phím số chọn đáp án).

## 10. Yêu cầu phi chức năng

Chỉ tiêu quan trọng nhất: **0 đáp án đã báo “Đã lưu” bị mất** khi đủ 5 phòng × 50 thí sinh, kể cả khi mất mạng hoặc máy chủ khởi động lại. Các chỉ tiêu được đo bằng công cụ giả lập 250 thí sinh (F22) ở tuần kiểm thử tải.

| Mã | Nhóm | Yêu cầu | Cách kiểm tra |
| --- | --- | --- | --- |
| NFR-01 | Sức chứa | 5 phòng × 50 thí sinh làm bài cùng lúc trên một máy chủ, cộng giảng viên và quản trị viên | Giả lập 250 thí sinh làm bài 15 phút |
| NFR-02 | Tốc độ | Bấm Lưu đáp án → “Đã lưu”: dưới 300 ms với 95% số lần, dưới 1 giây với 99% | Giả lập ghi thời gian từng lần lưu |
| NFR-03 | Tốc độ | Bắt đầu phòng → cả 50 thí sinh thấy đề trong ≤ 2 giây; danh sách phòng cập nhật trong ≤ 2 giây | Bấm giờ trên 2 máy thật + giả lập |
| NFR-04 | Tốc độ | 250 bài hết giờ cùng lúc được tự nộp và chấm xong trong ≤ 60 giây | Giả lập 5 phòng cùng giờ kết thúc |
| NFR-05 | Toàn vẹn | 0 đáp án đã lưu bị mất; lựa chọn cũ không ghi đè lựa chọn mới; không bài nào bị chấm hai lần | So nhật ký của công cụ giả lập với dữ liệu trên máy chủ |
| NFR-06 | Thời gian | Đồng hồ các máy trong phòng lệch nhau dưới 1 giây; giờ kết thúc do máy chủ quyết định | Chỉnh lệch giờ một máy 5 phút rồi so màn hình |
| NFR-07 | Chịu lỗi | Mất mạng ngắn không làm mất bài; máy chủ khởi động lại thì thí sinh tự vào lại đúng bài, đúng đáp án đã lưu | Rút cáp 60 giây; tắt và bật lại dịch vụ giữa giờ thi |
| NFR-08 | Phát hiện mất kết nối | Chủ phòng thấy thí sinh mất kết nối trong ≤ 35 giây | Rút cáp, bấm giờ |
| NFR-09 | Bảo mật | Mật khẩu lưu dạng băm (bcrypt); đáp án đúng không bao giờ gửi xuống máy thí sinh trước khi được công bố; kiểm tra quyền ở máy chủ cho mọi thao tác | Xem CSDL; bắt gói bằng Wireshark khi đang thi; thử các thao tác vượt quyền |
| NFR-10 | Riêng tư | Log không chứa mật khẩu, mã phiên, đáp án; thí sinh không thấy điểm hay bài của người khác | Đọc file log sau kiểm thử tải; thử mở bài của người khác |
| NFR-11 | Nền tảng | App chạy trên Windows 10/11 và Linux, cài bằng một file cài đặt; máy chủ chạy Linux | Cài thử trên máy phòng lab |
| NFR-12 | Dễ dùng | Thí sinh chưa dùng bao giờ vào được phòng và làm câu đầu tiên trong ≤ 2 phút không cần hướng dẫn | Thử với 3 bạn ngoài nhóm |
| NFR-13 | Lưu trữ | Bài thi giữ vĩnh viễn; log giữ ít nhất 90 ngày; sao lưu CSDL mỗi ngày và trước mỗi buổi thi | Khôi phục thử từ bản sao lưu |

## 11. Câu hỏi cần chốt

Tài liệu này đã chọn sẵn một phương án cho từng câu dưới đây (ghi trong ngoặc); nhóm hoặc giảng viên xác nhận hoặc đổi trước khi làm phần liên quan.

- [ ] Ngân hàng câu hỏi dùng chung cho mọi giảng viên hay mỗi người một ngân hàng riêng? (Chung — mục 5)
- [ ] Câu nhiều đáp án có cho điểm từng phần không? (Không — FR-34, theo sheet dòng 6)
- [ ] Thí sinh có được biết câu nào có nhiều đáp án không? (Có, ghi rõ trên câu — FR-27)
- [ ] Số phòng chờ tối đa (10), thời lượng (5–180 phút), số câu một đề (5–100) có hợp lý không?
- [ ] Máy chủ sập giữa giờ: tự cộng thời gian gián đoạn hay để chủ phòng tự gia hạn? (Chủ phòng gia hạn — FR-25)
- [ ] Sau khi phòng kết thúc, chủ phòng có xem được lựa chọn từng câu của từng thí sinh không? (Chưa có trong FR-36; đề xuất thêm, ưu tiên Should)
- [ ] Gia hạn riêng cho một thí sinh (ví dụ máy hỏng) có cần không? (Chưa có; đề xuất Could)
- [ ] Có cho thi lại trong cùng một phòng không? (Không; muốn thi lại thì tạo phòng mới)
- [ ] Ngày buổi thi thử trên phòng lab và ngày bảo vệ, để chốt thứ tự làm các yêu cầu Should và Could.

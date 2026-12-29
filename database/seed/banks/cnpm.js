'use strict';
/**
 * Curated textbook knowledge bank for Công nghệ phần mềm (SUBJ-CNPM, 14 topics).
 * Aligned with Ian Sommerville (Software Engineering) & Pressman.
 */
module.exports = {
  'T-CNPM-1-1': {
    concepts: [
      ['Mô hình Thác nước (Waterfall)', 'Thực hiện tuần tự từng pha: Yêu cầu → Thiết kế → Lập trình → Kiểm thử → Bảo trì'],
      ['Hạn chế của Waterfall', 'Khó thích ứng khi yêu cầu thay đổi giữa chừng và khách hàng thấy sản phẩm muộn'],
      ['Mô hình Chữ V (V-Model)', 'Gắn trực tiếp mỗi giai đoạn thiết kế/phân tích với một cấp độ kiểm thử tương ứng'],
      ['Mô hình Xoắn ốc (Spiral)', 'Lặp qua nhiều vòng có trọng tâm là phân tích và quản lý rủi ro dự án'],
      ['Mô hình Prototyping', 'Xây dựng nhanh bản mẫu thử để xác thực yêu cầu giao diện với người dùng'],
      ['Mô hình Incremental', 'Chuyển giao sản phẩm thành từng phần tăng dần mang lại giá trị sớm'],
      ['Khi nào hợp Waterfall', 'Dự án yêu cầu ổn định rõ ràng, ít biến động như phần mềm nhúng/y tế'],
      ['Chi phí sửa lỗi theo pha', 'Càng phát hiện lỗi ở pha muộn (bảo trì), chi phí khắc phục càng tăng mạnh'],
    ],
  },
  'T-CNPM-1-2': {
    concepts: [
      ['Tuyên ngôn Agile', 'Ưu tiên cá nhân & tương tác, phần mềm chạy được, hợp tác khách hàng và thích ứng'],
      ['Scrum Sprint', 'Chu kỳ phát triển ngắn có độ dài cố định thường từ 1 đến 4 tuần'],
      ['Product Owner', 'Đại diện nghiệp vụ chịu trách nhiệm quản lý và sắp xếp ưu tiên Product Backlog'],
      ['Scrum Master', 'Hỗ trợ nhóm tuân thủ quy trình Scrum và tháo gỡ các trở ngại (impediments)'],
      ['Development Team', 'Nhóm tự tổ chức và liên chức năng trực tiếp xây dựng phần mềm'],
      ['Daily Scrum (Stand-up)', 'Cuộc họp ngắn khoảng 15 phút mỗi ngày để đồng bộ tiến độ và vướng mắc'],
      ['Sprint Review', 'Buổi trình diễn phần mềm tăng trưởng (increment) cho bên liên quan góp ý'],
      ['Sprint Retrospective', 'Buổi nhìn lại nội bộ nhằm cải tiến cách làm việc ở Sprint tiếp theo'],
    ],
  },
  'T-CNPM-1-3': {
    concepts: [
      ['Git (Distributed VCS)', 'Mỗi lập trình viên có toàn bộ lịch sử kho mã nguồn ngay trên máy cá nhân'],
      ['Commit', 'Bản chụp trạng thái (snapshot) bất biến gắn với mã băm SHA và thông điệp'],
      ['Branch (Nhánh)', 'Con trỏ nhẹ cho phép phát triển tính năng song song không ảnh hưởng nhánh chính'],
      ['Pull Request / Merge Request', 'Quy trình rà soát mã (code review) và chạy CI trước khi gộp nhánh'],
      ['git merge vs git rebase', 'Merge giữ nguyên lịch sử phân nhánh; Rebase sắp lại commit thành đường thẳng'],
      ['Merge Conflict', 'Xảy ra khi hai nhánh cùng sửa đổi cùng một đoạn dòng code khác nhau'],
      ['Semantic Versioning (SemVer)', 'Đánh số phiên bản theo chuẩn MAJOR.MINOR.PATCH'],
      ['Staging Area (Index)', 'Vùng đệm trung gian chứa các thay đổi đã git add chờ được commit'],
    ],
  },
  'T-CNPM-2-1': {
    concepts: [
      ['Yêu cầu chức năng (FR)', 'Mô tả các dịch vụ, tính năng cụ thể mà hệ thống phải cung cấp'],
      ['Yêu cầu phi chức năng (NFR)', 'Đặt ràng buộc chất lượng như hiệu năng, bảo mật, độ tin cậy, khả năng mở rộng'],
      ['Đo lường được (Measurable)', 'Yêu cầu phi chức năng tốt phải có chỉ số định lượng kiểm chứng được'],
      ['Domain Requirement', 'Yêu cầu đặc thù xuất phát từ quy định nghiệp vụ/pháp luật của lĩnh vực'],
      ['Tính nhất quán (Consistency)', 'Các yêu cầu không được phép mâu thuẫn lẫn nhau trong tài liệu'],
      ['Tính khả kiểm (Testability)', 'Có thể viết kịch bản kiểm thử xác định rõ đạt hay không đạt'],
      ['Ví dụ NFR hiệu năng', 'Hệ thống phản hồi 95% yêu cầu lưu bài thi trong thời gian dưới 300ms'],
      ['Ví dụ FR hệ thống thi', 'Cho phép giảng viên nhập danh sách sinh viên phòng thi từ tệp Excel'],
    ],
  },
  'T-CNPM-2-2': {
    concepts: [
      ['SRS (Software Requirements Spec)', 'Tài liệu chính thức đặc tả toàn diện các yêu cầu của hệ thống'],
      ['Thu thập yêu cầu (Elicitation)', 'Phỏng vấn, quan sát thực tế, khảo sát và tổ chức hội thảo với bên liên quan'],
      ['Phân tích xung đột', 'Dung hòa các yêu cầu khác biệt giữa nhiều nhóm người dùng (SV, GV, Admin)'],
      ['Xác thực yêu cầu (Validation)', 'Kiểm tra liệu tài liệu có xây dựng ĐÚNG sản phẩm khách hàng cần hay không'],
      ['Kiểm chứng (Verification)', 'Kiểm tra xem phần mềm có đang được xây dựng đúng theo đặc tả kỹ thuật'],
      ['Ma trận truy vết (RTM)', 'Liên kết từng yêu cầu với thiết kế, mã nguồn và ca kiểm thử tương ứng'],
      ['Độ ưu tiên MoSCoW', 'Phân loại yêu cầu theo Must, Should, Could, Won’t have'],
      ['Tính rõ ràng (Unambiguous)', 'Mỗi câu yêu cầu chỉ được hiểu theo đúng một nghĩa duy nhất'],
    ],
  },
  'T-CNPM-2-3': {
    concepts: [
      ['Actor (Tác nhân)', 'Người dùng hoặc hệ thống bên ngoài tương tác với hệ thống đang xét'],
      ['Quan hệ «include»', 'Use Case cơ sở BẮT BUỘC luôn gọi thực thi Use Case được bao gồm'],
      ['Quan hệ «extend»', 'Use Case mở rộng chỉ được kích hoạt có điều kiện ở điểm mở rộng cụ thể'],
      ['Biên hệ thống (System Boundary)', 'Đường khung bao quanh các Use Case nằm bên trong phạm vi phát triển'],
      ['Cấu trúc User Story', 'As a <role>, I want <goal>, so that <business value>'],
      ['Tiêu chí INVEST', 'Đặc điểm User Story tốt: Independent, Negotiable, Valuable, Estimable, Small, Testable'],
      ['Acceptance Criteria (AC)', 'Điều kiện cụ thể để Product Owner xác nhận User Story hoàn tất'],
      ['Pre-condition / Post-condition', 'Trạng thái bắt buộc trước và sau khi một Use Case hoàn thành'],
    ],
  },
  'T-CNPM-3-1': {
    concepts: [
      ['High Cohesion (Gắn kết cao)', 'Mỗi mô-đun tập trung giải quyết trọn vẹn một trách nhiệm rõ ràng'],
      ['Low Coupling (Phụ thuộc thấp)', 'Giảm mức độ liên kết cứng giữa các lớp/mô-đun để dễ bảo trì'],
      ['SRP (Single Responsibility)', 'Một lớp chỉ nên có duy nhất một lý do để thay đổi'],
      ['OCP (Open/Closed Principle)', 'Mở để mở rộng hành vi mới nhưng đóng đối với việc sửa mã đã ổn định'],
      ['LSP (Liskov Substitution)', 'Đối tượng lớp con phải thay thế được lớp cha mà không làm sai hành vi'],
      ['ISP (Interface Segregation)', 'Tách giao diện lớn thành nhiều giao diện nhỏ chuyên biệt cho client'],
      ['DIP (Dependency Inversion)', 'Mô-đun cấp cao nên phụ thuộc vào abstraction thay vì chi tiết cụ thể'],
      ['Nguyên tắc DRY', 'Don’t Repeat Yourself: tránh lặp lại cùng một logic ở nhiều nơi'],
    ],
  },
  'T-CNPM-3-2': {
    concepts: [
      ['Class Diagram', 'Biểu đồ cấu trúc tĩnh thể hiện lớp, thuộc tính, phương thức và quan hệ'],
      ['Composition (Hợp thành)', 'Quan hệ sở hữu chặt (hình thoi đặc); phần con bị hủy theo phần cha'],
      ['Aggregation (Tụ hợp)', 'Quan hệ toàn thể-bộ phận lỏng (hình thoi rỗng); phần con tồn tại độc lập'],
      ['Sequence Diagram', 'Biểu diễn thứ tự thời gian của các thông điệp trao đổi giữa đối tượng'],
      ['Activity Diagram', 'Mô tả luồng công việc nghiệp vụ bao gồm rẽ nhánh và xử lý song song'],
      ['State Machine Diagram', 'Mô tả các trạng thái của đối tượng và sự kiện chuyển trạng thái'],
      ['Lifeline (Đường sống)', 'Đường nét đứt thẳng đứng biểu diễn sự tồn tại theo thời gian trong Sequence'],
      ['Kế thừa (Generalization)', 'Đường liền có mũi tên tam giác rỗng chỉ từ lớp con về lớp cha'],
    ],
  },
  'T-CNPM-3-3': {
    concepts: [
      ['Singleton Pattern', 'Đảm bảo một lớp chỉ có duy nhất một thể hiện và điểm truy cập toàn cục'],
      ['Factory Method', 'Ủy quyền việc khởi tạo đối tượng cụ thể cho các lớp con hoặc hàm factory'],
      ['Observer Pattern', 'Định nghĩa quan hệ 1-N tự động thông báo khi đối tượng chủ thay đổi trạng thái'],
      ['Strategy Pattern', 'Đóng gói họ thuật toán tương đương cho phép hoán đổi linh hoạt lúc chạy'],
      ['Adapter Pattern', 'Chuyển đổi giao diện của một lớp có sẵn sang giao diện client mong đợi'],
      ['Decorator Pattern', 'Bổ sung động trách nhiệm mới cho đối tượng mà không cần tạo cây kế thừa sâu'],
      ['Facade Pattern', 'Cung cấp giao diện đơn giản hóa đứng trước một hệ thống con phức tạp'],
      ['Nhóm Design Patterns (GoF)', 'Gồm 3 nhóm: Creational (khởi tạo), Structural (cấu trúc), Behavioral (hành vi)'],
    ],
  },
  'T-CNPM-4-1': {
    concepts: [
      ['Unit Testing (Kiểm thử đơn vị)', 'Kiểm tra độc lập từng hàm, phương thức hoặc lớp nhỏ nhất'],
      ['Integration Testing', 'Kiểm tra sự tương tác và truyền dữ liệu giữa các mô-đun hoặc dịch vụ'],
      ['System Testing', 'Kiểm thử toàn bộ hệ thống hoàn chỉnh dựa trên yêu cầu nghiệp vụ'],
      ['Acceptance Testing (UAT)', 'Khách hàng hoặc người dùng cuối xác nhận hệ thống sẵn sàng vận hành'],
      ['Regression Testing', 'Chạy lại bộ test cũ đảm bảo thay đổi mới không làm hỏng tính năng có sẵn'],
      ['Smoke Testing', 'Kiểm tra nhanh các chức năng sống còn trước khi test sâu hơn'],
      ['Mock và Stub', 'Đối tượng giả lập cô lập phụ thuộc ngoài (DB, mạng) khi chạy Unit Test'],
      ['Kim tự tháp kiểm thử', 'Nên có nhiều Unit Test nhanh, vừa phải Integration Test và ít E2E Test'],
    ],
  },
  'T-CNPM-4-2': {
    concepts: [
      ['Black-Box Testing', 'Thiết kế test case dựa trên đặc tả vào/ra mà không nhìn mã nguồn'],
      ['White-Box Testing', 'Thiết kế test case dựa trên luồng điều khiển và cấu trúc bên trong mã'],
      ['Phân vùng tương đương (EP)', 'Chia miền đầu vào thành các lớp đại diện có hành vi xử lý giống nhau'],
      ['Phân tích giá trị biên (BVA)', 'Tập trung test tại đúng ranh giới min, min-1, max, max+1 của miền giá trị'],
      ['Bảng quyết định', 'Liệt kê có hệ thống các tổ hợp điều kiện logic và hành động tương ứng'],
      ['Đoạn đường cơ sở (Basis Path)', 'Kỹ thuật hộp trắng dùng đồ thị luồng điều khiển để bao phủ nhánh độc lập'],
      ['Ưu điểm Black-Box', 'Không thiên lệch bởi cách cài đặt của lập trình viên'],
      ['Lỗi hay gặp ở giá trị biên', 'Lỗi off-by-one (< thay vì <= hoặc chỉ số mảng lệch 1)'],
    ],
  },
  'T-CNPM-4-3': {
    concepts: [
      ['Statement Coverage', 'Tỷ lệ phần trăm các câu lệnh thực thi được chạy qua ít nhất một lần'],
      ['Branch Coverage (Decision)', 'Tỷ lệ nhánh True/False của mọi biểu thức điều kiện được thực thi'],
      ['Quan hệ Branch & Statement', 'Đạt 100% Branch Coverage luôn bao hàm 100% Statement Coverage'],
      ['Path Coverage', 'Kiểm tra mọi đường đi khả thi từ đầu tới cuối hàm (khó đạt 100% khi có vòng lặp)'],
      ['Cyclomatic Complexity V(G)', 'Bằng số nút quyết định + 1 (hoặc E - N + 2P) đo độ phức tạp nhánh'],
      ['Ý nghĩa của Coverage 100%', 'Không đảm bảo phần mềm hết sạch bug nếu thiếu assertion hoặc thiếu yêu cầu'],
      ['Mutation Testing', 'Cố ý cấy lỗi nhỏ vào code để đánh giá độ nhạy phát hiện của bộ test'],
      ['Dead Code', 'Đoạn mã không bao giờ có thể thực thi dù thử mọi đầu vào'],
    ],
    numeric: {
      prompt: 'Một hàm có đồ thị luồng điều khiển gồm {{n}} nút (nodes), {{e}} cạnh (edges) và 1 thành phần liên thông (P=1). Độ phức tạp Cyclomatic V(G) = E - N + 2P bằng bao nhiêu?',
      answer_expr: 'e - n + 2',
      tolerance: 0,
      vars: { n: { source: 'mssv_last2', mod: 4, add: 6 }, e: { source: 'mssv_last2', mod: 5, add: 10 } },
    },
  },
  'T-CNPM-5-1': {
    concepts: [
      ['Cấu trúc phân chia công việc (WBS)', 'Phân rã dự án lớn thành các gói công việc nhỏ dễ ước lượng và giao việc'],
      ['Đường găng (Critical Path)', 'Chuỗi công việc dài nhất quyết định tổng thời gian hoàn thành sớm nhất'],
      ['Slack / Float Time', 'Khoảng thời gian một tác vụ có thể trễ mà chưa làm trễ hạn toàn dự án'],
      ['Planning Poker', 'Kỹ thuật ước lượng nỗ lực theo đồng thuận nhóm dùng dãy số Fibonacci'],
      ['Ma trận rủi ro', 'Đánh giá mức độ nghiêm trọng dựa trên Xác suất xảy ra × Mức độ ảnh hưởng'],
      ['Mô hình COCOMO', 'Ước lượng công sức (person-month) dựa trên kích thước dòng lệnh (KLOC)'],
      ['Velocity trong Scrum', 'Tổng lượng Story Point trung bình nhóm hoàn thành trong một Sprint'],
      ['Scope Creep', 'Hiện tượng yêu cầu phình to dần không kiểm soát làm vượt tiến độ và ngân sách'],
    ],
  },
  'T-CNPM-5-2': {
    concepts: [
      ['Refactoring (Tái cấu trúc)', 'Cải thiện cấu trúc mã bên trong mà KHÔNG làm thay đổi hành vi bên ngoài'],
      ['Nợ kỹ thuật (Technical Debt)', 'Chi phí phát sinh về sau do chọn giải pháp nhanh gọn nhưng thiết kế kém'],
      ['Code Smell', 'Dấu hiệu cảnh báo mã nguồn có vấn đề cấu trúc (hàm quá dài, lớp quá lớn)'],
      ['Bảo trì sửa lỗi (Corrective)', 'Sửa các lỗi phần mềm được phát hiện sau khi đã bàn giao vận hành'],
      ['Bảo trì thích nghi (Adaptive)', 'Cập nhật phần mềm tương thích môi trường mới (HĐH, phiên bản DB, luật)'],
      ['Bảo trì hoàn thiện (Perfective)', 'Tối ưu hiệu năng, cải tiến giao diện hoặc thêm tính năng theo phản hồi'],
      ['Bảo trì phòng ngừa (Preventive)', 'Tái cấu trúc mã để giảm rủi ro lỗi và chi phí sửa đổi trong tương lai'],
      ['Yêu cầu trước khi Refactor', 'Nên có bộ kiểm thử tự động tốt để đảm bảo không vô tình làm hỏng logic'],
    ],
  },
};

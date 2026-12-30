'use strict';
/**
 * Bộ 36 câu hỏi trắc nghiệm tham số hóa theo MSSV chuẩn giáo trình cho 6 môn học CNTT
 * (Tuyệt đối KHÔNG có môn Lập trình mạng):
 *   - 6 câu / môn × 6 môn = 36 câu (chia đều cho cả 2 kho EXAM và PRACTICE)
 *   - 24 câu tính toán công thức theo MSSV (4 câu / môn)
 *   - 12 câu hỏi mẹo / bất biến lý thuyết gài MSSV ở đề và đáp án nhiễu (2 câu / môn)
 *   - Có cả câu 1 đáp án (SINGLE_CHOICE), nhiều đáp án (MULTIPLE_CHOICE), 4-5 lựa chọn và khối code/SQL/ASM.
 */

const PARAM_MCQ_ITEMS = [
  // =========================================================================
  // 1. MẠNG MÁY TÍNH (SUBJ-MMT): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-MMT-01',
    topicCode: 'T-MMT-4-2',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'p', expr: '(d2 % 6) + 24' },
      { name: 'hosts', expr: '2^(32 - p) - 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Cho sinh viên MSSV {{mssv}} quy hoạch một mạng con IPv4 có độ dài tiền tố CIDR là /{{p}}. Số địa chỉ IP khả dụng tối đa có thể gán cho các máy trạm (host) trong mạng con này là bao nhiêu?',
      },
    ],
    correctOptions: ['{{hosts}} địa chỉ host'],
    wrongOptions: [
      '{{hosts + 2}} địa chỉ host',
      '{{2^(33 - p) - 2}} địa chỉ host',
      '{{32 - p}} địa chỉ host',
    ],
    explanation:
      'Với prefix /{{p}}, phần host có 32 - {{p}} = {{32 - p}} bit nên số địa chỉ gán được cho máy trạm là 2^{{32 - p}} - 2 = {{hosts}} (trừ địa chỉ mạng và quảng bá).',
  },
  {
    seedKey: 'PARAM-MMT-02',
    topicCode: 'T-MMT-1-3',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [
      { name: 'pkt_kb', expr: '((d2 % 9) + 2) * 8' },
      { name: 'rate_mbps', expr: '2^((d1 % 3) + 1)' },
      { name: 'd_trans', expr: 'pkt_kb / rate_mbps' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong bài đo kiểm của sinh viên MSSV {{mssv}}, một gói tin có kích thước L = {{pkt_kb}} kilobit (1 kb = 1.000 bit) được đẩy lên đường truyền tốc độ R = {{rate_mbps}} Mbps (1 Mbps = 10^6 bit/s). Độ trễ truyền dẫn (Transmission Delay = L / R) của gói tin này bằng bao nhiêu mili-giây (ms)?',
      },
    ],
    correctOptions: ['{{d_trans}} ms'],
    wrongOptions: ['{{d_trans * 2}} ms', '{{d_trans * 4}} ms', '{{d_trans * 8}} ms'],
    explanation:
      'Độ trễ truyền dẫn L/R = ({{pkt_kb}} × 10^3 bit) / ({{rate_mbps}} × 10^6 bit/s) = {{d_trans}} × 10^-3 s = {{d_trans}} ms.',
  },
  {
    seedKey: 'PARAM-MMT-03',
    topicCode: 'T-MMT-3-1',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'payload', expr: '(d3 % 400) + 100' },
      { name: 'udp_len', expr: 'payload + 8' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Ứng dụng của sinh viên MSSV {{mssv}} gửi một thông điệp tầng ứng dụng dài {{payload}} byte qua giao thức UDP. Giá trị trường Length (tính bằng byte) trong tiêu đề UDP segment được tạo ra là bao nhiêu?',
      },
    ],
    correctOptions: ['{{udp_len}} byte'],
    wrongOptions: ['{{payload}} byte', '{{payload + 20}} byte', '{{payload + 28}} byte'],
    explanation:
      'Trường Length của UDP tính tổng kích thước tiêu đề UDP (cố định 8 byte) cộng tải dữ liệu: {{payload}} + 8 = {{udp_len}} byte.',
  },
  {
    seedKey: 'PARAM-MMT-04',
    topicCode: 'T-MMT-3-3',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'cwnd', expr: '((d2 % 12) + 4) * 2' },
      { name: 'ssthresh', expr: 'cwnd / 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Kết nối TCP Reno của máy trạm MSSV {{mssv}} đang có cửa sổ tắc nghẽn cwnd = {{cwnd}} MSS thì xảy ra sự kiện hết hạn bộ định thời (Timeout). Ngay sau sự kiện Timeout này, giá trị ssthresh mới và cwnd mới lần lượt là bao nhiêu?',
      },
    ],
    correctOptions: ['ssthresh = {{ssthresh}} MSS và cwnd = 1 MSS'],
    wrongOptions: [
      'ssthresh = {{ssthresh}} MSS và cwnd = {{ssthresh}} MSS',
      'ssthresh = {{cwnd - 1}} MSS và cwnd = 1 MSS',
      'ssthresh = {{cwnd}} MSS và cwnd = {{ssthresh}} MSS',
    ],
    explanation:
      'Khi xảy ra Timeout trong TCP Reno, ngưỡng ssthresh giảm còn một nửa cwnd ({{cwnd}} / 2 = {{ssthresh}} MSS) và cwnd quay về 1 MSS để vào lại pha Slow Start.',
  },
  {
    seedKey: 'PARAM-MMT-05-TRICK',
    topicCode: 'T-MMT-4-3',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [{ name: 'data_len', expr: '(d3 % 500) + 120' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Máy trạm của sinh viên MSSV {{mssv}} truyền một gói tin IPv6 mang {{data_len}} byte dữ liệu tầng giao vận và không đính kèm Extension Header nào. Kích thước phần tiêu đề cố định (Fixed Header) của gói IPv6 đó là bao nhiêu?',
      },
    ],
    correctOptions: ['40 byte'],
    wrongOptions: ['20 byte', '{{data_len}} byte', '{{data_len + 40}} byte'],
    explanation:
      'Câu hỏi kiểm tra bản chất: Tiêu đề cơ bản của IPv6 luôn có kích thước cố định 40 byte, không phụ thuộc tải dữ liệu {{data_len}} byte hay MSSV {{mssv}}.',
  },
  {
    seedKey: 'PARAM-MMT-06-TRICK',
    topicCode: 'T-MMT-6-3',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [{ name: 'hosts_lan', expr: '(d2 % 35) + 15' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong mạng LAN có {{hosts_lan}} máy trạm, máy tính của sinh viên MSSV {{mssv}} xóa sạch bảng ARP cache rồi phát gói ARP Request đầu tiên để tìm MAC của Default Gateway. Địa chỉ MAC đích trong khung Ethernet bọc gói ARP Request này là gì?',
      },
    ],
    correctOptions: ['FF:FF:FF:FF:FF:FF (địa chỉ quảng bá tầng liên kết dữ liệu)'],
    wrongOptions: [
      '00:00:00:00:00:00 (địa chỉ MAC chưa xác định)',
      'Địa chỉ MAC có {{hosts_lan}} bit cuối bằng 1 theo số máy trong LAN',
      'Địa chỉ MAC ánh xạ trực tiếp từ mã sinh viên {{mssv}}',
    ],
    explanation:
      'Câu hỏi mẹo: Khung Ethernet chở ARP Request luôn gửi quảng bá tới FF:FF:FF:FF:FF:FF (còn trường Target MAC bên trong payload ARP mới để 00:00:00:00:00:00).',
  },

  // =========================================================================
  // 2. CƠ SỞ DỮ LIỆU (SUBJ-CSDL): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-CSDL-01',
    topicCode: 'T-CSDL-3-1',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'r_rows', expr: '(d2 % 15) + 6' },
      { name: 's_rows', expr: '(d1 % 6) + 4' },
      { name: 'total', expr: 'r_rows * s_rows' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong lược đồ thực hành của sinh viên MSSV {{mssv}}, bảng SinhVien có {{r_rows}} dòng và bảng HocPhan có {{s_rows}} dòng. Câu truy vấn SQL dưới đây trả về tổng cộng bao nhiêu dòng?',
      },
      {
        type: 'code',
        lang: 'sql',
        value: 'SELECT * FROM SinhVien CROSS JOIN HocPhan;',
      },
    ],
    correctOptions: ['{{total}} dòng'],
    wrongOptions: ['{{r_rows + s_rows}} dòng', '{{total * 2}} dòng', '{{r_rows}} dòng'],
    explanation:
      'CROSS JOIN thực hiện phép tích Đề-các giữa hai bảng nên số dòng trả về là {{r_rows}} × {{s_rows}} = {{total}} dòng.',
  },
  {
    seedKey: 'PARAM-CSDL-02',
    topicCode: 'T-CSDL-5-1',
    bank: 'EXAM',
    difficulty: 'HARD',
    vars: [
      { name: 'n_attr', expr: '(d1 % 4) + 5' },
      { name: 'superkeys', expr: '2^(n_attr - 2)' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Cho sinh viên MSSV {{mssv}} xét lược đồ quan hệ R gồm {{n_attr}} thuộc tính phân biệt. Biết R có duy nhất một khóa dự tuyển (Candidate Key) gồm đúng 2 thuộc tính. Tổng số siêu khóa (Superkey) khác nhau của lược đồ R là bao nhiêu?',
      },
    ],
    correctOptions: ['{{superkeys}} siêu khóa'],
    wrongOptions: [
      '{{2^n_attr}} siêu khóa',
      '{{superkeys - 1}} siêu khóa',
      '{{n_attr - 2}} siêu khóa',
      '{{superkeys * 2}} siêu khóa',
    ],
    explanation:
      'Mọi tập thuộc tính chứa khóa dự tuyển 2 thuộc tính đều là siêu khóa. Còn lại {{n_attr}} - 2 = {{n_attr - 2}} thuộc tính ngoài khóa có thể chọn tùy ý, tạo ra 2^{{n_attr - 2}} = {{superkeys}} siêu khóa.',
  },
  {
    seedKey: 'PARAM-CSDL-03',
    topicCode: 'T-CSDL-2-2',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'page_no', expr: '(d1 % 5) + 3' },
      { name: 'page_size', expr: '((d2 % 3) + 2) * 10' },
      { name: 'offset_val', expr: '(page_no - 1) * page_size' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Ứng dụng của sinh viên MSSV {{mssv}} phân trang danh sách kết quả với kích thước mỗi trang là {{page_size}} bản ghi (trang đầu tiên đánh số 1). Để truy vấn đúng dữ liệu của trang thứ {{page_no}} bằng mệnh đề LIMIT {{page_size}} OFFSET x trong PostgreSQL, giá trị x phải bằng bao nhiêu?',
      },
    ],
    correctOptions: ['OFFSET {{offset_val}}'],
    wrongOptions: [
      'OFFSET {{page_no * page_size}}',
      'OFFSET {{(page_no - 2) * page_size}}',
      'OFFSET {{page_no}}',
    ],
    explanation:
      'Trang thứ {{page_no}} cần bỏ qua {{page_no}} - 1 = {{page_no - 1}} trang phía trước, tức OFFSET ({{page_no}} - 1) × {{page_size}} = {{offset_val}}.',
  },
  {
    seedKey: 'PARAM-CSDL-04-MULTI',
    topicCode: 'T-CSDL-1-3',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'deg_r', expr: '(d1 % 5) + 4' },
      { name: 'deg_s', expr: '(d2 % 4) + 3' },
      { name: 'rows_r', expr: '(d1 % 4) + 5' },
      { name: 'rows_s', expr: '(d2 % 3) + 4' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          '(Chọn 2 đáp án đúng) Trong bài tập của sinh viên MSSV {{mssv}}, quan hệ R có bậc {{deg_r}} với {{rows_r}} bộ; quan hệ S có bậc {{deg_s}} với {{rows_s}} bộ (hai tập thuộc tính rời nhau). Khi thực hiện phép tích Đề-các R × S, hai khẳng định nào sau đây là đúng?',
      },
    ],
    correctOptions: [
      'Quan hệ kết quả R × S có bậc (số thuộc tính) bằng {{deg_r + deg_s}}',
      'Quan hệ kết quả R × S có lực lượng (số bộ) bằng {{rows_r * rows_s}}',
    ],
    wrongOptions: [
      'Quan hệ kết quả R × S có bậc bằng {{deg_r * deg_s}}',
      'Quan hệ kết quả R × S có lực lượng bằng {{rows_r + rows_s}}',
    ],
    explanation:
      'Phép tích Đề-các R × S cộng số thuộc tính ({{deg_r}} + {{deg_s}} = {{deg_r + deg_s}}) và nhân số bộ ({{rows_r}} × {{rows_s}} = {{rows_r * rows_s}}).',
  },
  {
    seedKey: 'PARAM-CSDL-05-TRICK',
    topicCode: 'T-CSDL-6-1',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [{ name: 'amt', expr: '((d2 % 9) + 2) * 100' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Giao tác chuyển tiền của sinh viên MSSV {{mssv}} trừ {{amt}} nghìn đồng ở tài khoản A, cộng {{amt}} nghìn đồng vào tài khoản B và vừa nhận xác nhận COMMIT thành công thì hệ thống sập nguồn đột ngột. Tính chất nào trong ACID đảm bảo thay đổi {{amt}} nghìn đồng đã COMMIT không bị mất sau khi khởi động lại?',
      },
    ],
    correctOptions: ['Durability (Tính bền vững)'],
    wrongOptions: [
      'Isolation (Tính cô lập ở ngưỡng {{amt}} giao tác)',
      'Atomicity (Tự động hoàn tác giao tác đã COMMIT của MSSV {{mssv}})',
      'Consistency (Chỉ ghi đĩa khi giao dịch vượt {{amt * 2}} nghìn đồng)',
    ],
    explanation:
      'Durability đảm bảo một khi giao tác đã COMMIT thì kết quả được lưu bền vững (nhờ WAL/Redo Log) bất kể sự cố mất điện hay giá trị {{amt}}.',
  },
  {
    seedKey: 'PARAM-CSDL-06-TRICK',
    topicCode: 'T-CSDL-1-2',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [{ name: 'rows_n', expr: '(d3 % 800) + 200' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Bảng HoSoThiSinh trong CSDL của sinh viên MSSV {{mssv}} hiện lưu {{rows_n}} bản ghi và khai báo khóa chính PRIMARY KEY (ma_ho_so). Theo ràng buộc toàn vẹn thực thể (Entity Integrity), tối đa bao nhiêu bản ghi trong {{rows_n}} bản ghi được phép để giá trị NULL tại cột ma_ho_so?',
      },
    ],
    correctOptions: ['0 bản ghi (cột thuộc khóa chính tuyệt đối không được chứa NULL)'],
    wrongOptions: [
      '1 bản ghi duy nhất (vì hai giá trị NULL mới tính là trùng)',
      '{{rows_n}} bản ghi',
      '{{floor(rows_n / 2)}} bản ghi',
    ],
    explanation:
      'Câu hỏi mẹo phân biệt PRIMARY KEY với UNIQUE: Ràng buộc toàn vẹn thực thể bắt buộc mọi thuộc tính tham gia khóa chính đều NOT NULL (0 bản ghi NULL).',
  },

  // =========================================================================
  // 3. HỆ ĐIỀU HÀNH (SUBJ-HDH): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-HDH-01',
    topicCode: 'T-HDH-5-1',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'p_num', expr: '(d2 % 7) + 2' },
      { name: 'f_num', expr: '(d1 % 6) + 10' },
      { name: 'off', expr: '(d3 % 900) + 100' },
      { name: 'vaddr', expr: 'p_num * 4096 + off' },
      { name: 'paddr', expr: 'f_num * 4096 + off' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Hệ thống phân trang trong bài thi của sinh viên MSSV {{mssv}} có kích thước trang 4 KB (4096 byte). Bảng trang ánh xạ trang logic số {{p_num}} sang khung trang vật lý (frame) số {{f_num}}. Địa chỉ logic {{vaddr}} (thập phân) tương ứng với địa chỉ vật lý nào?',
      },
    ],
    correctOptions: ['{{paddr}}'],
    wrongOptions: ['{{f_num * 4096}}', '{{vaddr}}', '{{(f_num + 1) * 4096 + off}}'],
    explanation:
      'Với kích thước trang 4096 byte: địa chỉ logic {{vaddr}} = {{p_num}} × 4096 + {{off}} (trang {{p_num}}, độ lệch {{off}}). Thay khung vật lý {{f_num}} ta được {{f_num}} × 4096 + {{off}} = {{paddr}}.',
  },
  {
    seedKey: 'PARAM-HDH-02',
    topicCode: 'T-HDH-3-2',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'b1', expr: '((d1 % 4) + 1) * 3' },
      { name: 'b2', expr: 'b1 + 3' },
      { name: 'b3', expr: 'b1 + 9' },
      { name: 'avg_wait', expr: 'b1 + 1' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong bài mô phỏng của sinh viên MSSV {{mssv}}, ba tiến trình P1, P2, P3 cùng vào hàng đợi sẵn sàng tại thời điểm t = 0 với CPU Burst Time lần lượt là {{b1}} ms, {{b2}} ms và {{b3}} ms. Theo thuật toán SJF không trưng dụng, thời gian chờ trung bình của 3 tiến trình là bao nhiêu?',
      },
    ],
    correctOptions: ['{{avg_wait}} ms'],
    wrongOptions: ['{{b1}} ms', '{{2 * b1 + 3}} ms', '{{3 * b1 + 3}} ms'],
    explanation:
      'Thứ tự SJF là P1 ({{b1}} ms) → P2 ({{b2}} ms) → P3 ({{b3}} ms). Thời gian chờ lần lượt là 0, {{b1}} và {{2 * b1 + 3}} ms; trung bình cộng = (0 + {{b1}} + {{2 * b1 + 3}}) / 3 = {{avg_wait}} ms.',
  },
  {
    seedKey: 'PARAM-HDH-03',
    topicCode: 'T-HDH-6-1',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'direct_n', expr: '(d1 % 5) + 10' },
      { name: 'max_kb', expr: '(direct_n + 1024) * 4' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Hệ thống tệp trong bài tập của sinh viên MSSV {{mssv}} dùng khối đĩa kích thước 4 KB, mỗi địa chỉ khối chiếm 4 byte. Một cấu trúc i-node chỉ sử dụng {{direct_n}} con trỏ trực tiếp và 1 con trỏ gián tiếp đơn (Single Indirect). Kích thước tệp tối đa quản lý được là bao nhiêu KB?',
      },
    ],
    correctOptions: ['{{max_kb}} KB'],
    wrongOptions: [
      '{{direct_n * 4}} KB',
      '{{direct_n + 1024}} KB',
      '{{(direct_n + 512) * 4}} KB',
    ],
    explanation:
      'Khối gián tiếp đơn chứa 4096 / 4 = 1024 con trỏ khối. Tổng số khối dữ liệu là {{direct_n}} + 1024 = {{direct_n + 1024}} khối, tương đương {{max_kb}} KB.',
  },
  {
    seedKey: 'PARAM-HDH-04',
    topicCode: 'T-HDH-4-1',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [
      { name: 'init_s', expr: '(d2 % 6) + 5' },
      { name: 'wait_n', expr: '(d1 % 4) + 2' },
      { name: 'cur_s', expr: 'init_s - wait_n + 1' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong chương trình của sinh viên MSSV {{mssv}}, biến đèn hiệu (Counting Semaphore) S được khởi tạo bằng {{init_s}}. Sau khi thực hiện hoàn tất {{wait_n}} lời gọi wait(S) và 1 lời gọi signal(S), giá trị hiện tại của S là bao nhiêu?',
      },
    ],
    correctOptions: ['{{cur_s}}'],
    wrongOptions: [
      '{{cur_s - 1}}',
      '{{init_s + wait_n - 1}}',
      '{{init_s + wait_n + 1}}',
    ],
    explanation:
      'Mỗi thao tác wait(S) giảm S đi 1 và mỗi thao tác signal(S) tăng S thêm 1: S = {{init_s}} - {{wait_n}} + 1 = {{cur_s}}.',
  },
  {
    seedKey: 'PARAM-HDH-05-TRICK',
    topicCode: 'T-HDH-5-3',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'frames', expr: '(d1 % 4) + 4' },
      { name: 'refs', expr: '(d2 % 40) + 30' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} chạy bất kỳ chuỗi tham chiếu trang dài {{refs}} lượt với thuật toán thay trang LRU (Least Recently Used) và tăng số khung trang cấp phát từ {{frames}} lên {{frames + 1}} khung. Hiện tượng nghịch lý Belady (tăng khung trang làm tăng lỗi trang) xảy ra tối đa bao nhiêu lần trên thuật toán LRU?',
      },
    ],
    correctOptions: ['0 lần (LRU là thuật toán ngăn xếp nên không bao giờ xảy ra nghịch lý Belady)'],
    wrongOptions: [
      'Tối đa {{frames}} lần',
      'Tối đa {{refs - frames}} lần',
      'Đúng 1 lần khi chuỗi dài {{refs}} lượt',
    ],
    explanation:
      'Câu hỏi mẹo lý thuyết: LRU và Optimal thỏa tính chất bao hàm (Stack Algorithms) nên tập trang nằm trong k khung luôn là tập con của k+1 khung — nghịch lý Belady xảy ra 0 lần (chỉ FIFO mới gặp).',
  },
  {
    seedKey: 'PARAM-HDH-06-TRICK',
    topicCode: 'T-HDH-2-3',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [{ name: 'th_n', expr: '(d1 % 6) + 4' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Tiến trình đa luồng của sinh viên MSSV {{mssv}} khởi tạo {{th_n}} luồng (threads) cùng hoạt động trong một tiến trình. Thành phần nào sau đây KHÔNG được chia sẻ chung mà mỗi luồng trong {{th_n}} luồng đều có bản riêng?',
      },
    ],
    correctOptions: ['Ngăn xếp thực thi (Stack) và bộ thanh ghi CPU (gồm Program Counter)'],
    wrongOptions: [
      'Vùng nhớ cấp phát động (Heap) chia đều cho {{th_n}} luồng',
      'Vùng mã máy chương trình (Code/Text segment)',
      'Danh sách các mô tả tệp (File Descriptors) của tiến trình {{mssv}}',
    ],
    explanation:
      'Các luồng trong cùng tiến trình dùng chung Code, Data, Heap và File Descriptors, nhưng mỗi luồng bắt buộc có Stack và bộ thanh ghi/PC riêng để thực thi độc lập.',
  },

  // =========================================================================
  // 4. CẤU TRÚC DỮ LIỆU & GIẢI THUẬT (SUBJ-CTDL): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-CTDL-01',
    topicCode: 'T-CTDL-2-3',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'cap', expr: '(d1 % 5) + 11' },
      { name: 'rear', expr: 'cap - 2' },
      { name: 'steps', expr: '(d2 % 4) + 3' },
      { name: 'new_rear', expr: '(rear + steps) % cap' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} cài đặt hàng đợi vòng (Circular Queue) trên mảng kích thước CAP = {{cap}} (chỉ số 0..{{cap - 1}}). Hiện tại rear = {{rear}} và hàng đợi còn đủ ô trống. Sau {{steps}} lần thêm phần tử liên tiếp theo quy tắc dưới đây, chỉ số rear bằng bao nhiêu?',
      },
      {
        type: 'code',
        lang: 'c',
        value: 'rear = (rear + 1) % {{cap}};',
      },
    ],
    correctOptions: ['{{new_rear}}'],
    wrongOptions: ['{{rear + steps}}', '{{new_rear + 1}}', '{{new_rear - 1}}'],
    explanation:
      'Sau {{steps}} lần tăng vòng quanh kích thước {{cap}}: rear mới = ({{rear}} + {{steps}}) mod {{cap}} = {{new_rear}}.',
  },
  {
    seedKey: 'PARAM-CTDL-02',
    topicCode: 'T-CTDL-4-3',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'k', expr: '(d1 % 5) + 7' },
      { name: 'n_elem', expr: '2^k - 1' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} chạy thuật toán Tìm kiếm nhị phân (Binary Search) chuẩn trên mảng đã sắp xếp tăng dần gồm đúng N = {{n_elem}} phần tử phân biệt. Trong trường hợp xấu nhất, thuật toán cần xét phần tử giữa (mid) tối đa bao nhiêu lần?',
      },
    ],
    correctOptions: ['{{k}} lần'],
    wrongOptions: ['{{k - 1}} lần', '{{k * 2}} lần', '{{n_elem}} lần'],
    explanation:
      'Với N = 2^{{k}} - 1 = {{n_elem}}, mỗi bước chia đôi làm giảm không gian tìm kiếm từ 2^m - 1 xuống 2^(m-1) - 1, nên số lần xét mid tối đa đúng bằng floor(log2({{n_elem}})) + 1 = {{k}} lần.',
  },
  {
    seedKey: 'PARAM-CTDL-03',
    topicCode: 'T-CTDL-5-1',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [
      { name: 'v_cnt', expr: '(d2 % 12) + 8' },
      { name: 'edges', expr: 'v_cnt * (v_cnt - 1) / 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong đề luyện tập của sinh viên MSSV {{mssv}}, cho đơn đồ thị vô hướng đầy đủ K_n gồm n = {{v_cnt}} đỉnh. Tổng số cạnh của đồ thị K_{{v_cnt}} là bao nhiêu?',
      },
    ],
    correctOptions: ['{{edges}} cạnh'],
    wrongOptions: [
      '{{v_cnt * (v_cnt - 1)}} cạnh',
      '{{v_cnt - 1}} cạnh',
      '{{v_cnt * v_cnt}} cạnh',
    ],
    explanation:
      'Số cạnh của đơn đồ thị vô hướng đầy đủ n = {{v_cnt}} đỉnh là n(n - 1)/2 = {{v_cnt}} × {{v_cnt - 1}} / 2 = {{edges}} cạnh.',
  },
  {
    seedKey: 'PARAM-CTDL-04',
    topicCode: 'T-CTDL-3-3',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'key_val', expr: '100 + d3' },
      { name: 'step', expr: '(d1 % 3) + 1' },
      { name: 'pos', expr: '((key_val % 13) + step) % 13' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} dùng bảng băm kích thước M = 13 (chỉ số 0..12) với hàm băm h(k) = k mod 13 và dò tuyến tính h(k, i) = (h(k) + i) mod 13. Khi chèn khóa k = {{key_val}}, biết các ô tại bước thử từ i = 0 đến i = {{step - 1}} đều đã bị chiếm và ô tại bước i = {{step}} còn trống. Khóa k được lưu vào ô chỉ số nào?',
      },
    ],
    correctOptions: ['Ô chỉ số {{pos}}'],
    wrongOptions: [
      'Ô chỉ số {{(pos + 1) % 13}}',
      'Ô chỉ số {{(pos + 2) % 13}}',
      'Ô chỉ số {{(pos + 6) % 13}}',
    ],
    explanation:
      'Giá trị băm ban đầu h({{key_val}}) = {{key_val}} mod 13 = {{key_val % 13}}. Tại bước dò tuyến tính i = {{step}}, vị trí trống là ({{key_val % 13}} + {{step}}) mod 13 = {{pos}}.',
  },
  {
    seedKey: 'PARAM-CTDL-05-TRICK',
    topicCode: 'T-CTDL-2-1',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'arr_n', expr: '(d3 + 500) * 10' },
      { name: 'idx_i', expr: 'd2 + 100' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Chương trình của sinh viên MSSV {{mssv}} cấp phát mảng tĩnh A gồm {{arr_n}} số nguyên 32-bit nằm liên tiếp trong bộ nhớ RAM. Độ phức tạp thời gian để truy xuất trực tiếp phần tử A[{{idx_i}}] theo chỉ số là bao nhiêu?',
      },
    ],
    correctOptions: ['O(1)'],
    wrongOptions: [
      'O({{idx_i}}) do phải đi qua {{idx_i}} phần tử đứng trước',
      'O(log N) với N = {{arr_n}}',
      'O({{arr_n}})',
    ],
    explanation:
      'Câu hỏi mẹo: Mảng liên tiếp tính thẳng địa chỉ base + {{idx_i}} × 4 bằng một phép tính số học nên truy cập ngẫu nhiên luôn có độ phức tạp hằng số O(1), bất kể kích thước {{arr_n}}.',
  },
  {
    seedKey: 'PARAM-CTDL-06-TRICK',
    topicCode: 'T-CTDL-4-2',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [{ name: 'elem_n', expr: '(d2 + 20) * 100' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} sử dụng thuật toán Merge Sort chuẩn để sắp xếp tăng dần một mảng gồm N = {{elem_n}} phần tử đang bị xếp ngược thứ tự giảm dần hoàn toàn. Độ phức tạp thời gian trong trường hợp xấu nhất này của Merge Sort là bao nhiêu?',
      },
    ],
    correctOptions: ['O(N log N)'],
    wrongOptions: [
      'O(N^2) tương tự Quick Sort chọn chốt đầu trên {{elem_n}} phần tử ngược',
      'O(N) tương ứng đúng {{elem_n}} phép so sánh',
      'O(log N)',
    ],
    explanation:
      'Khác với Quick Sort chọn chốt cố định dễ suy biến xuống O(N^2), Merge Sort luôn chia đôi đều mảng ở mọi dữ liệu đầu vào nên độ phức tạp xấu nhất vẫn bất biến là O(N log N).',
  },

  // =========================================================================
  // 5. KIẾN TRÚC MÁY TÍNH (SUBJ-KTMT): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-KTMT-01',
    topicCode: 'T-KTMT-5-2',
    bank: 'EXAM',
    difficulty: 'HARD',
    vars: [
      { name: 'off_bits', expr: '(d1 % 3) + 5' },
      { name: 'idx_bits', expr: '(d2 % 5) + 8' },
      { name: 'tag_bits', expr: '32 - idx_bits - off_bits' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong bài thiết kế của sinh viên MSSV {{mssv}}, hệ thống dùng địa chỉ vật lý 32-bit và bộ nhớ Cache ánh xạ trực tiếp (Direct-Mapped) gồm {{2^idx_bits}} dòng (cache lines), mỗi dòng kích thước {{2^off_bits}} byte. Số bit của trường Tag trong địa chỉ 32-bit là bao nhiêu?',
      },
    ],
    correctOptions: ['{{tag_bits}} bit'],
    wrongOptions: [
      '{{32 - idx_bits}} bit',
      '{{idx_bits}} bit',
      '{{off_bits}} bit',
      '{{32 - off_bits}} bit',
    ],
    explanation:
      'Số bit Offset = log2({{2^off_bits}}) = {{off_bits}} bit; số bit Index = log2({{2^idx_bits}}) = {{idx_bits}} bit. Suy ra số bit Tag = 32 - {{idx_bits}} - {{off_bits}} = {{tag_bits}} bit.',
  },
  {
    seedKey: 'PARAM-KTMT-02',
    topicCode: 'T-KTMT-1-2',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'n_bits', expr: '(d1 % 6) + 7' },
      { name: 'max_val', expr: '2^(n_bits - 1) - 1' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong bài kiểm tra của sinh viên MSSV {{mssv}}, một thanh ghi biểu diễn số nguyên có dấu độ rộng {{n_bits}} bit theo chuẩn bù 2 (Two\'s Complement). Giá trị nguyên dương lớn nhất biểu diễn được trong thanh ghi này là bao nhiêu?',
      },
    ],
    correctOptions: ['{{max_val}}'],
    wrongOptions: [
      '{{2^(n_bits - 1)}}',
      '{{2^n_bits - 1}}',
      '{{2^(n_bits - 2) - 1}}',
    ],
    explanation:
      'Dải biểu diễn bù 2 độ rộng n = {{n_bits}} bit là từ -2^{{n_bits - 1}} đến 2^{{n_bits - 1}} - 1 = {{max_val}}.',
  },
  {
    seedKey: 'PARAM-KTMT-03',
    topicCode: 'T-KTMT-4-2',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'n_inst', expr: '(d2 % 40) + 20' },
      { name: 'cycles', expr: '5 + n_inst - 1' },
      { name: 'time_ns', expr: 'cycles * 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Bộ xử lý RISC 5 tầng pipeline lý tưởng (không xảy ra xung đột/stall) trong bài tập của sinh viên MSSV {{mssv}} hoạt động với chu kỳ xung nhịp 2 ns. Tổng thời gian để hoàn tất trọn vẹn một dãy tuần tự gồm {{n_inst}} lệnh là bao nhiêu nano-giây (ns)?',
      },
    ],
    correctOptions: ['{{time_ns}} ns'],
    wrongOptions: [
      '{{n_inst * 2}} ns',
      '{{n_inst * 10}} ns',
      '{{cycles}} ns',
    ],
    explanation:
      'Pipeline k = 5 tầng thực thi n = {{n_inst}} lệnh không stall cần k + n - 1 = 5 + {{n_inst}} - 1 = {{cycles}} chu kỳ. Nhân chu kỳ 2 ns được {{time_ns}} ns.',
  },
  {
    seedKey: 'PARAM-KTMT-04',
    topicCode: 'T-KTMT-5-3',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'miss_pct', expr: '(d1 % 5) + 2' },
      { name: 'amat', expr: '2 + miss_pct' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Hệ thống bộ nhớ trong đề của sinh viên MSSV {{mssv}} có thời gian truy cập L1 Cache khi trúng (Hit Time) là 2 chu kỳ, tỷ lệ trượt (Miss Rate) là {{miss_pct}}% và thời gian phạt khi trượt (Miss Penalty) là 100 chu kỳ. Thời gian truy cập bộ nhớ trung bình AMAT bằng bao nhiêu chu kỳ?',
      },
    ],
    correctOptions: ['{{amat}} chu kỳ'],
    wrongOptions: [
      '{{amat + 2}} chu kỳ',
      '{{amat + 10}} chu kỳ',
      '{{102 - miss_pct}} chu kỳ',
    ],
    explanation:
      'AMAT = Hit Time + Miss Rate × Miss Penalty = 2 + ({{miss_pct}} / 100) × 100 = {{amat}} chu kỳ.',
  },
  {
    seedKey: 'PARAM-KTMT-05-TRICK',
    topicCode: 'T-KTMT-3-2',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [{ name: 'imm_val', expr: '(d3 % 800) + 100' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Trong trình mô phỏng tập lệnh RISC-V của sinh viên MSSV {{mssv}}, bộ xử lý vừa thực thi xong lệnh hợp ngữ dưới đây. Giá trị của thanh ghi x0 ngay sau lệnh này bằng bao nhiêu?',
      },
      {
        type: 'code',
        lang: 'asm',
        value: 'addi x0, x0, {{imm_val}}',
      },
    ],
    correctOptions: ['0 (thanh ghi x0 trong RISC-V luôn cố định bằng 0, mọi thao tác ghi đều bị bỏ qua)'],
    wrongOptions: ['{{imm_val}}', '{{imm_val * 2}}', '{{-imm_val}}'],
    explanation:
      'Câu hỏi mẹo kiến trúc RISC-V: Thanh ghi x0 (zero) được nối cứng phần cứng tới hằng số 0 nên dù cộng {{imm_val}} thì x0 vẫn luôn bằng 0.',
  },
  {
    seedKey: 'PARAM-KTMT-06-TRICK',
    topicCode: 'T-KTMT-1-1',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [{ name: 'hex_len', expr: '(d1 % 5) + 4' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} viết hàm chuyển một mã địa chỉ gồm {{hex_len}} chữ số hệ thập lục phân (Hexadecimal, cơ số 16) sang nhị phân. Mỗi một chữ số Hexadecimal đơn lẻ luôn biểu diễn chính xác bao nhiêu bit nhị phân?',
      },
    ],
    correctOptions: ['4 bit'],
    wrongOptions: ['8 bit', '{{hex_len * 4}} bit', '2 bit'],
    explanation:
      'Vì 16 = 2^4 nên mỗi chữ số Hexadecimal (0..F) luôn tương ứng đúng 4 bit nhị phân (còn {{hex_len * 4}} bit là tổng số bit của cả chuỗi {{hex_len}} chữ số).',
  },

  // =========================================================================
  // 6. CÔNG NGHỆ PHẦN MỀM (SUBJ-CNPM): 4 Tính toán + 2 Câu mẹo
  // =========================================================================
  {
    seedKey: 'PARAM-CNPM-01',
    topicCode: 'T-CNPM-4-2',
    bank: 'EXAM',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'nodes', expr: '(d2 % 10) + 8' },
      { name: 'extra', expr: '(d1 % 5) + 2' },
      { name: 'edges', expr: 'nodes + extra' },
      { name: 'vg', expr: 'edges - nodes + 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} xây dựng đồ thị dòng điều khiển (CFG) cho một hàm nghiệp vụ gồm E = {{edges}} cung, N = {{nodes}} đỉnh và P = 1 thành phần liên thông. Độ phức tạp Cyclomatic McCabe V(G) = E - N + 2P của hàm này bằng bao nhiêu?',
      },
    ],
    correctOptions: ['{{vg}}'],
    wrongOptions: ['{{vg - 1}}', '{{vg - 2}}', '{{edges + nodes}}'],
    explanation:
      'Áp dụng công thức McCabe với P = 1: V(G) = E - N + 2 = {{edges}} - {{nodes}} + 2 = {{vg}}.',
  },
  {
    seedKey: 'PARAM-CNPM-02',
    topicCode: 'T-CNPM-1-2',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'v1', expr: '(d1 % 5) + 22' },
      { name: 'v2', expr: 'v1 + 3' },
      { name: 'v3', expr: 'v1 + 6' },
      { name: 'sprints', expr: '(d2 % 4) + 3' },
      { name: 'backlog', expr: 'v2 * sprints' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Nhóm Scrum của sinh viên MSSV {{mssv}} hoàn thành lần lượt {{v1}}, {{v2}} và {{v3}} Story Points trong 3 Sprint vừa qua. Nếu Product Backlog còn lại {{backlog}} Story Points và nhóm giữ nguyên vận tốc trung bình của 3 Sprint trên, nhóm cần bao nhiêu Sprint nữa để hoàn thành?',
      },
    ],
    correctOptions: ['{{sprints}} Sprint'],
    wrongOptions: [
      '{{sprints - 1}} Sprint',
      '{{sprints + 1}} Sprint',
      '{{sprints + 2}} Sprint',
    ],
    explanation:
      'Vận tốc trung bình (Velocity) = ({{v1}} + {{v2}} + {{v3}}) / 3 = {{v2}} Story Points/Sprint. Số Sprint cần thiết = {{backlog}} / {{v2}} = {{sprints}} Sprint.',
  },
  {
    seedKey: 'PARAM-CNPM-03',
    topicCode: 'T-CNPM-5-1',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [
      { name: 'devs', expr: '(d1 % 5) + 6' },
      { name: 'channels', expr: 'devs * (devs - 1) / 2' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Theo phân tích chi phí giao tiếp trong quản lý dự án (Brooks\'s Law), nhóm phát triển phần mềm của sinh viên MSSV {{mssv}} có N = {{devs}} thành viên trao đổi trực tiếp đôi một với nhau thì tổng số kênh giao tiếp N(N - 1)/2 là bao nhiêu?',
      },
    ],
    correctOptions: ['{{channels}} kênh giao tiếp'],
    wrongOptions: [
      '{{devs - 1}} kênh giao tiếp',
      '{{devs * 2}} kênh giao tiếp',
      '{{devs * (devs - 1)}} kênh giao tiếp',
    ],
    explanation:
      'Với N = {{devs}} thành viên, số kênh giao tiếp đôi một là {{devs}} × ({{devs}} - 1) / 2 = {{channels}} kênh.',
  },
  {
    seedKey: 'PARAM-CNPM-04-MULTI',
    topicCode: 'T-CNPM-4-3',
    bank: 'PRACTICE',
    difficulty: 'EASY',
    vars: [
      { name: 'cov_br', expr: '(d1 % 6) + 12' },
      { name: 'pct', expr: 'cov_br * 5' },
      { name: 'rem_br', expr: '20 - cov_br' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          '(Chọn 2 đáp án đúng) Bộ Unit Test của sinh viên MSSV {{mssv}} kiểm thử một hàm có tổng cộng 20 nhánh quyết định (branches) và đã thực thi qua {{cov_br}} nhánh. Hai nhận định nào sau đây là chính xác?',
      },
    ],
    correctOptions: [
      'Độ bao phủ nhánh (Branch Coverage) hiện đạt {{pct}}%',
      'Còn lại {{rem_br}} nhánh quyết định chưa được bộ test đi qua',
    ],
    wrongOptions: [
      'Độ bao phủ nhánh hiện đạt {{100 - pct}}%',
      'Đã đạt 100% bao phủ đường đi độc lập nên không cần bổ sung ca kiểm thử',
    ],
    explanation:
      'Đi qua {{cov_br}}/20 nhánh tương ứng Branch Coverage = ({{cov_br}} / 20) × 100% = {{pct}}%, còn 20 - {{cov_br}} = {{rem_br}} nhánh chưa được phủ.',
  },
  {
    seedKey: 'PARAM-CNPM-05-TRICK',
    topicCode: 'T-CNPM-5-2',
    bank: 'EXAM',
    difficulty: 'EASY',
    vars: [
      { name: 'loc_n', expr: '(d2 + 15) * 20' },
      { name: 'fn_n', expr: '(d1 % 5) + 4' },
    ],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sinh viên MSSV {{mssv}} áp dụng kỹ thuật Refactoring (Extract Method) để tách một hàm dài {{loc_n}} dòng lệnh thành {{fn_n}} hàm con rõ nghĩa hơn. Theo định nghĩa chuẩn về Refactoring, yếu tố nào BẮT BUỘC phải giữ nguyên không đổi?',
      },
    ],
    correctOptions: ['Hành vi quan sát được từ bên ngoài (external observable behavior) của phần mềm'],
    wrongOptions: [
      'Tổng số dòng mã nguồn phải giữ đúng bằng {{loc_n}} dòng',
      'Hiệu năng xử lý phải tăng gấp {{fn_n}} lần theo số hàm con tách ra',
      'Cấu trúc nội bộ của mã nguồn không được phép thay đổi',
    ],
    explanation:
      'Refactoring cải tiến cấu trúc bên trong của mã nguồn mà không làm thay đổi hành vi bên ngoài của hệ thống (không phụ thuộc {{loc_n}} dòng hay {{fn_n}} hàm).',
  },
  {
    seedKey: 'PARAM-CNPM-06-TRICK',
    topicCode: 'T-CNPM-4-1',
    bank: 'PRACTICE',
    difficulty: 'MEDIUM',
    vars: [{ name: 'tc_n', expr: '(d3 % 400) + 150' }],
    contentBlocks: [
      {
        type: 'text',
        value:
          'Sau khi bộ kiểm thử tự động của sinh viên MSSV {{mssv}} chạy vượt qua toàn bộ {{tc_n}}/{{tc_n}} test case (100% PASSED), kết luận nào sau đây tuân thủ đúng nguyên lý kiểm thử phần mềm của Edsger Dijkstra?',
      },
    ],
    correctOptions: [
      'Kiểm thử chỉ có thể chứng tỏ sự tồn tại của lỗi (khi phát hiện), không bao giờ chứng minh được phần mềm hoàn toàn không còn lỗi',
    ],
    wrongOptions: [
      'Phần mềm chắc chắn 100% sạch lỗi vì đã vượt qua {{tc_n}} test case',
      'Chỉ cần bổ sung lên đúng {{tc_n + 50}} test case là chứng minh được phần mềm không còn bug',
      'Có thể bỏ qua hoàn toàn giai đoạn kiểm thử tích hợp và kiểm thử chấp nhận',
    ],
    explanation:
      'Nguyên lý kinh điển trong ISTQB / Dijkstra: Testing shows the presence of defects, not their absence — dù {{tc_n}} test case đều PASS vẫn không thể khẳng định phần mềm hết sạch lỗi.',
  },
];

function buildParamQuestionRow(item) {
  const allOpts = [
    ...item.correctOptions.map((text) => ({ text, isCorrect: true })),
    ...item.wrongOptions.map((text) => ({ text, isCorrect: false })),
  ];
  const options = [];
  const optionIds = [];
  for (let i = 0; i < allOpts.length; i++) {
    const id = `o${i + 1}`;
    options.push({ id, content: [{ type: 'text', value: allOpts[i].text }] });
    if (allOpts[i].isCorrect) optionIds.push(id);
  }
  const questionType = optionIds.length > 1 ? 'MULTIPLE_CHOICE' : 'SINGLE_CHOICE';
  return {
    seedKey: item.seedKey,
    topicCode: item.topicCode,
    bank: item.bank,
    difficulty: item.difficulty,
    questionType,
    contentBlocks: item.contentBlocks,
    options,
    answerKey: { optionIds },
    paramSpec: {
      enabled: true,
      mode: 'MSSV',
      vars: item.vars,
      seedKey: item.seedKey,
    },
    explanation: item.explanation,
    points: item.difficulty === 'HARD' ? 2 : item.difficulty === 'MEDIUM' ? 1.5 : 1,
  };
}

function buildAllParamQuestionRows() {
  return PARAM_MCQ_ITEMS.map(buildParamQuestionRow);
}

module.exports = {
  PARAM_MCQ_ITEMS,
  buildParamQuestionRow,
  buildAllParamQuestionRows,
};

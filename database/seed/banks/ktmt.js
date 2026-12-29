'use strict';
/**
 * Curated textbook knowledge bank for Kiến trúc máy tính (SUBJ-KTMT, 15 topics).
 * Aligned with Patterson & Hennessy (Computer Organization and Design).
 */
module.exports = {
  'T-KTMT-1-1': {
    concepts: [
      ['Hệ nhị phân (Base 2)', 'Chỉ dùng hai chữ số 0 và 1 tương ứng với hai mức điện áp'],
      ['Hệ thập lục phân (Hex - Base 16)', 'Mỗi chữ số hex đại diện gọn gàng đúng 4 bit nhị phân'],
      ['1 Byte', 'Bằng 8 bit, biểu diễn được 256 trạng thái khác nhau'],
      ['Big-Endian', 'Byte có trọng số lớn nhất (MSB) được lưu ở địa chỉ bộ nhớ thấp nhất'],
      ['Little-Endian', 'Byte có trọng số nhỏ nhất (LSB) được lưu ở địa chỉ bộ nhớ thấp nhất'],
      ['1 KiB (Kibibyte)', 'Bằng chính xác 1024 (2^10) byte'],
      ['Mã ASCII chuẩn', 'Dùng 7 bit biểu diễn 128 ký tự tiếng Anh và ký tự điều khiển'],
      ['Độ rộng bus địa chỉ k bit', 'Cho phép CPU định địa chỉ tối đa 2^k byte bộ nhớ'],
    ],
    numeric: {
      prompt: 'Chuyển số nhị phân 8-bit `{{bin}}` sang giá trị thập phân không dấu.',
      answer_expr: 'bin_val',
      tolerance: 0,
      vars: { bin_val: { source: 'mssv_last2', mod: 120, add: 13 } },
      customBin: true,
    },
  },
  'T-KTMT-1-2': {
    concepts: [
      ['Số nguyên bù 2 (Two’s Complement)', 'Đảo toàn bộ bit rồi cộng 1 để lấy số đối âm'],
      ['Dải giá trị 8-bit bù 2', 'Biểu diễn các số nguyên từ -128 đến +127'],
      ['Bit dấu (Sign Bit)', 'Bit cao nhất (MSB): 0 là số không âm, 1 là số âm'],
      ['Tràn số (Overflow)', 'Xảy ra khi cộng hai số cùng dấu nhưng kết quả lại mang dấu ngược lại'],
      ['Dịch trái logic (SLL)', 'Tương đương nhân số nguyên với 2^k (nếu không tràn bit)'],
      ['Dịch phải số học (SRA)', 'Giữ nguyên bit dấu MSB khi dịch phải để bảo toàn dấu của số âm'],
      ['Sign Extension (Mở rộng dấu)', 'Sao chép bit dấu vào các bit cao mới khi mở rộng số 16-bit lên 32-bit'],
      ['Ưu điểm bù 2', 'Chỉ có duy nhất một cách biểu diễn số 0 và dùng chung bộ cộng với số dương'],
    ],
    numeric: {
      prompt: 'Với số nguyên có dấu biểu diễn theo mã bù 2 dài 8 bit, giá trị âm nhỏ nhất là bao nhiêu?',
      answer: -128,
      tolerance: 0,
    },
  },
  'T-KTMT-1-3': {
    concepts: [
      ['IEEE 754 Single (32-bit)', 'Gồm 1 bit dấu, 8 bit mũ (Exponent) và 23 bit định trị (Fraction)'],
      ['IEEE 754 Double (64-bit)', 'Gồm 1 bit dấu, 11 bit mũ và 52 bit định trị'],
      ['Độ lệch Bias (Single)', 'Bằng 127 (với Double là 1023)'],
      ['Bit ẩn (Implicit Leading 1)', 'Số chuẩn hóa có dạng 1.F × 2^(E - Bias) để tiết kiệm 1 bit lưu trữ'],
      ['Số 0 trong IEEE 754', 'Toàn bộ bit mũ và bit phần định trị đều bằng 0'],
      ['Giá trị Vô cực (Infinity)', 'Tất cả bit mũ đều bằng 1 và toàn bộ bit phần định trị bằng 0'],
      ['NaN (Not a Number)', 'Tất cả bit mũ đều bằng 1 và phần định trị khác 0 (ví dụ 0/0)'],
      ['Tính kết hợp dấu phẩy động', 'Phép cộng IEEE 754 không đảm bảo tính kết hợp do làm tròn'],
    ],
  },
  'T-KTMT-2-1': {
    concepts: [
      ['Cổng AND', 'Đầu ra bằng 1 khi và chỉ khi tất cả đầu vào đều bằng 1'],
      ['Cổng OR', 'Đầu ra bằng 1 khi có ít nhất một đầu vào bằng 1'],
      ['Cổng XOR', 'Đầu ra bằng 1 khi hai đầu vào có giá trị khác nhau'],
      ['Cổng NAND và NOR', 'Hai cổng phổ quát (universal) có thể tổng hợp mọi hàm Boole'],
      ['Định luật De Morgan', '¬(A·B) = ¬A + ¬B và ¬(A+B) = ¬A · ¬B'],
      ['Mạch tổ hợp (Combinational)', 'Đầu ra chỉ phụ thuộc vào giá trị đầu vào hiện tại'],
      ['Mạch tuần tự (Sequential)', 'Đầu ra phụ thuộc cả đầu vào hiện tại lẫn trạng thái lưu trước đó'],
      ['Bảng Karnaugh (K-map)', 'Công cụ trực quan giúp tối giản biểu thức logic Boole'],
    ],
  },
  'T-KTMT-2-2': {
    concepts: [
      ['Half Adder (Bộ cộng nửa)', 'Cộng 2 bit tạo tổng Sum = A ⊕ B và nhớ Carry = A · B'],
      ['Full Adder (Bộ cộng đủ)', 'Cộng 3 bit (A, B và nhớ vào Cin) tạo Sum và nhớ ra Cout'],
      ['Ripple-Carry Adder', 'Nối tiếp các Full Adder nhưng độ trễ lan truyền nhớ tăng tuyến tính'],
      ['ALU (Arithmetic Logic Unit)', 'Khối thực thi các phép toán số học và logic theo tín hiệu điều khiển'],
      ['Bộ dồn kênh (MUX)', 'Chọn 1 trong 2^n ngõ vào dữ liệu đưa ra ngõ ra dựa trên n bit chọn'],
      ['Bộ giải mã (Decoder n-to-2^n)', 'Kích hoạt duy nhất 1 đường ra tương ứng mã nhị phân ở đầu vào'],
      ['Phép trừ trong ALU', 'Thực hiện bằng cách lấy A + (¬B) + 1 (cộng với số bù 2 của B)'],
      ['Cờ Zero của ALU', 'Bằng 1 khi toàn bộ các bit kết quả phép toán đều bằng 0'],
    ],
  },
  'T-KTMT-2-3': {
    concepts: [
      ['D Flip-Flop', 'Lưu 1 bit dữ liệu và cập nhật giá trị tại cạnh lên/xuống của xung clock'],
      ['Thanh ghi (Register)', 'Tập hợp nhiều Flip-Flop dùng chung xung clock để lưu một từ dữ liệu'],
      ['SRAM (Static RAM)', 'Lưu bit bằng mạch latch 6 transistor, nhanh, đắt, thường dùng làm Cache'],
      ['DRAM (Dynamic RAM)', 'Lưu bit bằng tụ điện, rẻ và mật độ cao nhưng cần làm tươi (refresh)'],
      ['Register File', 'Mảng thanh ghi trong CPU hỗ trợ đọc đồng thời 2 cổng và ghi 1 cổng'],
      ['Setup Time', 'Thời gian dữ liệu phải ổn định trước khi xảy ra cạnh xung clock'],
      ['Hold Time', 'Thời gian dữ liệu phải giữ ổn định sau khi cạnh xung clock xảy ra'],
      ['Chu kỳ xung nhịp (Clock Period)', 'Bằng nghịch đảo của tần số xung nhịp (T = 1 / f)'],
    ],
  },
  'T-KTMT-3-1': {
    concepts: [
      ['Kiến trúc RISC', 'Tập lệnh đơn giản, độ dài cố định và chỉ truy cập RAM qua load/store'],
      ['Kiến trúc CISC', 'Tập lệnh phong phú, độ dài biến thiên, hỗ trợ thao tác bộ nhớ phức tạp'],
      ['Khuôn dạng R-Type', 'Dùng cho các lệnh số học/logic giữa 3 thanh ghi (add, sub, and, or)'],
      ['Khuôn dạng I-Type', 'Chứa hằng số tức thời (immediate) dùng cho addi, lw, jalr'],
      ['Chế độ địa chỉ tức thời', 'Toán hạng nằm ngay trực tiếp bên trong mã lệnh'],
      ['Chế độ địa chỉ nền + độ lệch', 'Tính địa chỉ bộ nhớ bằng thanh ghi cơ sở cộng offset'],
      ['Nguyên lý thiết kế RISC', 'Đơn giản giúp tăng tốc độ giải mã lệnh và tối ưu đường ống pipeline'],
      ['Thanh ghi zero ($zero / x0)', 'Luôn mang giá trị hằng số 0 và không thể bị ghi đè'],
    ],
  },
  'T-KTMT-3-2': {
    concepts: [
      ['Lệnh lw (Load Word)', 'Đọc 1 word (4 byte) từ địa chỉ bộ nhớ vào thanh ghi CPU'],
      ['Lệnh sw (Store Word)', 'Ghi 1 word từ thanh ghi ra địa chỉ tương ứng trên bộ nhớ'],
      ['Word Alignment', 'Trong kiến trúc 32-bit, địa chỉ word thường phải chia hết cho 4'],
      ['Lệnh logic AND với mask', 'Dùng để xóa các bit không mong muốn về 0 hoặc trích xuất trường bit'],
      ['Lệnh logic OR với mask', 'Dùng để bật (set) các bit chỉ định lên giá trị 1'],
      ['Lệnh slt (Set on Less Than)', 'Đặt thanh ghi đích bằng 1 nếu toán hạng thứ nhất nhỏ hơn thứ hai'],
      ['Hạn chế lệnh bộ nhớ RISC', 'Không thể cộng trực tiếp hai giá trị nằm trên RAM trong 1 lệnh'],
      ['Byte Addressing', 'Mỗi địa chỉ bộ nhớ đánh số đến từng đơn vị 1 byte riêng lẻ'],
    ],
  },
  'T-KTMT-3-3': {
    concepts: [
      ['Lệnh rẽ nhánh có điều kiện', 'Kiểu beq/bne so sánh thanh ghi và nhảy tới nhãn theo offset PC-relative'],
      ['Thanh ghi RA (Return Address)', 'Lưu địa chỉ lệnh kế tiếp để quay về sau khi hàm con chạy xong'],
      ['Lời gọi hàm (jal)', 'Lưu PC+4 vào thanh ghi trả về và nhảy tới địa chỉ hàm đích'],
      ['Stack Pointer (sp)', 'Con trỏ đỉnh ngăn xếp lưu frame kích hoạt hàm, thường phát triển xuống dưới'],
      ['Caller-saved Registers', 'Thanh ghi tạm do bên gọi chịu trách nhiệm lưu nếu còn cần sau khi gọi'],
      ['Callee-saved Registers', 'Thanh ghi bền do hàm được gọi phải bảo toàn và khôi phục trước khi trả về'],
      ['Frame kích hoạt (Stack Frame)', 'Chứa địa chỉ trả về, thanh ghi đã lưu và biến cục bộ của hàm'],
      ['Lệnh nhảy không điều kiện', 'Chuyển trực tiếp luồng thực thi mà không kiểm tra điều kiện so sánh'],
    ],
  },
  'T-KTMT-4-1': {
    concepts: [
      ['Datapath', 'Tập hợp các phần tử xử lý dữ liệu: PC, bộ nhớ lệnh, Register File, ALU'],
      ['Control Unit', 'Giải mã opcode/funct để sinh các tín hiệu điều khiển toàn datapath'],
      ['Thanh ghi PC (Program Counter)', 'Giữ địa chỉ của lệnh hiện tại đang được nạp để thực thi'],
      ['Sign-Extend Unit', 'Mở rộng hằng số offset 12/16 bit lên 32 bit trước khi đưa vào ALU'],
      ['RegWrite Signal', 'Cho phép ghi kết quả ngược trở lại thanh ghi đích ở pha WB'],
      ['MemRead / MemWrite', 'Kích hoạt đọc hoặc ghi dữ liệu vào Data Memory'],
      ['CPU đơn chu kỳ (Single-Cycle)', 'Tất cả lệnh tốn đúng 1 chu kỳ bằng thời gian của lệnh chậm nhất (lw)'],
      ['Công thức thời gian CPU', 'CPU Time = Số lệnh × CPI × Chu kỳ xung nhịp'],
    ],
  },
  'T-KTMT-4-2': {
    concepts: [
      ['5 tầng Pipeline chuẩn', 'IF (Fetch), ID (Decode), EX (Execute), MEM (Memory), WB (Write Back)'],
      ['Thanh ghi Pipeline', 'Gồm IF/ID, ID/EX, EX/MEM, MEM/WB tách biệt trạng thái giữa các tầng'],
      ['Lợi ích Pipeline', 'Tăng thông lượng (throughput) lệnh chứ không làm giảm độ trễ từng lệnh'],
      ['Tăng tốc lý tưởng', 'Với k tầng pipeline cân bằng, speedup tối đa tiến gần tới k'],
      ['CPI lý tưởng của pipeline', 'Đạt xấp xỉ 1 lệnh/chu kỳ khi không phát sinh xung đột (hazard)'],
      ['Pha IF (Instruction Fetch)', 'Đọc mã lệnh từ bộ nhớ lệnh tại địa chỉ PC và tính PC + 4'],
      ['Pha WB (Write Back)', 'Ghi kết quả ALU hoặc dữ liệu nạp từ bộ nhớ vào thanh ghi đích'],
      ['Giới hạn speedup', 'Bị chi phối bởi tầng chậm nhất và độ trễ của thanh ghi trung gian'],
    ],
  },
  'T-KTMT-4-3': {
    concepts: [
      ['Structural Hazard', 'Hai lệnh cùng tranh chấp một phần cứng trong cùng chu kỳ xung nhịp'],
      ['Data Hazard (RAW)', 'Lệnh sau cần đọc kết quả thanh ghi mà lệnh trước chưa kịp ghi lại'],
      ['Forwarding (Bypassing)', 'Chuyển thẳng kết quả từ ngõ ra EX/MEM hoặc MEM/WB về đầu vào ALU'],
      ['Load-Use Data Hazard', 'Trường hợp bắt buộc chèn 1 chu kỳ stall (bubble) dù đã có forwarding'],
      ['Control Hazard (Branch)', 'Chưa biết hướng rẽ nhánh tiếp theo cho đến khi đánh giá xong điều kiện'],
      ['Branch Prediction', 'Dự đoán trước hướng rẽ nhánh để tiếp tục nạp lệnh giảm stall'],
      ['Flushing Pipeline', 'Xóa bỏ các lệnh nạp nhầm trong đường ống khi dự đoán rẽ nhánh sai'],
      ['Tách Instruction & Data Cache', 'Giải pháp chuẩn nhằm loại bỏ xung đột cấu trúc truy cập bộ nhớ'],
    ],
  },
  'T-KTMT-5-1': {
    concepts: [
      ['Temporal Locality (Cục bộ thời gian)', 'Dữ liệu vừa truy cập có xác suất cao sẽ được dùng lại sớm'],
      ['Spatial Locality (Cục bộ không gian)', 'Dữ liệu nằm kề địa chỉ vừa truy cập có xác suất cao sẽ được đọc tiếp'],
      ['Thứ tự tốc độ bộ nhớ', 'Thanh ghi → Cache (L1/L2/L3) → RAM (DRAM) → SSD/HDD'],
      ['Hit Rate', 'Tỷ lệ phần trăm số lần truy cập dữ liệu tìm thấy ngay trên Cache'],
      ['Miss Penalty', 'Số chu kỳ CPU bị chậm thêm khi phải nạp khối dữ liệu từ tầng thấp lên'],
      ['Cache Line (Block)', 'Đơn vị truyền dữ liệu cơ bản giữa Cache và bộ nhớ chính'],
      ['AMAT', 'Thời gian truy cập bộ nhớ trung bình = Hit Time + Miss Rate × Miss Penalty'],
      ['Tại sao mảng nhanh hơn linked list', 'Nhờ tận dụng tối ưu tính cục bộ không gian khi đọc Cache'],
    ],
  },
  'T-KTMT-5-2': {
    concepts: [
      ['Direct-Mapped Cache', 'Mỗi khối bộ nhớ chỉ ánh xạ vào duy nhất một vị trí cố định trong Cache'],
      ['Fully Associative Cache', 'Một khối có thể đặt vào bất kỳ dòng nào trong toàn bộ Cache'],
      ['Set-Associative (k-way)', 'Chia Cache thành nhiều tập (set), mỗi khối ánh xạ vào 1 tập gồm k dòng'],
      ['Cấu trúc địa chỉ truy cập Cache', 'Chia thành 3 trường: Tag | Index | Block Offset'],
      ['Valid Bit trong Cache', 'Cho biết dòng Cache hiện đang chứa dữ liệu hợp lệ hay còn trống'],
      ['Conflict Miss', 'Xảy ra khi nhiều khối tranh chấp cùng một dòng/tập dù Cache chưa đầy'],
      ['Thay thế LRU trên Cache', 'Ưu tiên đuổi dòng ít được sử dụng gần nhất trong tập khi tập đầy'],
      ['Tag Comparison', 'So sánh phần Tag địa chỉ với Tag của dòng Cache để xác định Hit/Miss'],
    ],
    numeric: {
      prompt: 'Một bộ nhớ cache Direct-Mapped có tổng cộng 64 dòng (block), kích thước mỗi dòng là 16 byte. Địa chỉ 32-bit cần bao nhiêu bit cho trường Index và Offset cộng lại?',
      answer: 10,
      tolerance: 0,
    },
  },
  'T-KTMT-5-3': {
    concepts: [
      ['Compulsory Miss (Cold Miss)', 'Lỗi cache lần đầu tiên khi dữ liệu chưa bao giờ được nạp trước đó'],
      ['Capacity Miss', 'Lỗi do dung lượng Cache quá nhỏ không chứa nổi tập làm việc của chương trình'],
      ['Write-Through', 'Mỗi khi ghi dữ liệu vào Cache sẽ ghi đồng thời ngay xuống bộ nhớ chính'],
      ['Write-Back', 'Chỉ ghi vào Cache và đánh dấu Dirty Bit; ghi xuống RAM khi dòng bị thay thế'],
      ['Write Buffer', 'Bộ đệm tạm giúp CPU không phải dừng chờ khi thực hiện Write-Through'],
      ['Dirty Bit', 'Bằng 1 báo hiệu dòng Cache đã bị sửa đổi khác với dữ liệu trên RAM'],
      ['Tăng kích thước block', 'Giảm compulsory miss nhưng nếu quá lớn có thể tăng miss penalty'],
      ['Ưu điểm Write-Back', 'Giảm mạnh lưu lượng ghi ra RAM khi một biến bị cập nhật nhiều lần'],
    ],
  },
};

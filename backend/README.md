# Backend

Chạy và kiểm thử: xem [gateway/README.md](../gateway/README.md) §1 và §8. CSDL: [database/README.md](../database/README.md).

## Dải mã loại thông điệp

| Dải | Nhóm | Người |
|---|---|---|
| `0x01`–`0x0F` | Lõi (HELLO, PING, ECHO, BYE, NOTICE) | đã có |
| `0x10`–`0x1F` | Đăng nhập, phiên (`0x10`–`0x17` đã dùng) | Thảo |
| `0x20`–`0x2F` | Tài khoản, cấu hình, log (đã dùng hết) | Thảo |
| `0x30`–`0x3F` | Ngân hàng câu hỏi, danh mục | Nhi |
| `0x40`–`0x4F` | Phòng thi | Ngân |
| `0x50`–`0x5F` | IPC, client không được dùng | – |
| `0x60`–`0x6F` | Bài thi, đáp án, kết quả | Ngân |
| `0x70`–`0x7D` | Luyện tập (`0x70`–`0x79` đã dùng), thống kê, xuất file | Thảo / Nhi |
| `0x7F` | ERROR | đã có |

Yêu cầu dùng mã **chẵn**, trả lời thành công là mã lẻ ngay sau nó. Mỗi dải 16 mã chứa được 8 lệnh.

## Thêm một lệnh mới

Ví dụ: chủ phòng bắt đầu phòng thi.

**1. Chọn một mã chẵn còn trống trong dải của mình**, thêm cả cặp vào `MSG` trong [frame.js](frame.js):

```js
ROOM_START: 0x40, ROOM_START_OK: 0x41,
```

**2. Đăng ký lệnh kèm tên quyền.** `action` là một dòng trong [auth/permissions.js](auth/permissions.js). Tạo file, ví dụ `rooms.js`, rồi thêm `require('./rooms')` vào chỗ đã ghi chú ở đầu [backend.js](backend.js):

```js
const { MSG } = require('./frame');
const { RequestError } = require('./errors');
const { register } = require('./auth/registry');
const { assertRoomOwner } = require('./auth/scope');

async function roomStart(ctx, payload) {
  await assertRoomOwner(ctx, payload?.roomId);
  const { rowCount } = await ctx.db.query(
    `UPDATE exam_rooms SET status = 'RUNNING', started_at = now() WHERE id = $1 AND status = 'WAITING'`, [payload.roomId]);
  if (rowCount === 0) throw new RequestError('ROOM_NOT_WAITING');
  return {};                      // nội dung của ROOM_START_OK
}

register(MSG.ROOM_START, { action: 'room.manage', handler: roomStart });
```

Quên `action`, viết sai tên quyền, trùng mã hoặc mã lẻ thì backend không khởi động và báo rõ lệnh nào sai.

**3. Gọi hàm phạm vi nếu vai trò nào đó trong bảng quyền có phạm vi** (`'own'`, `'ownRoom'`, `'unused'`...). Khung chỉ kiểm vai trò; **quên bước này thì giảng viên A sửa được đồ của B**.

| Hàm trong [auth/scope.js](auth/scope.js) | Dùng cho |
|---|---|
| `assertQuestionOwner(ctx, questionId)` | sửa, ẩn, xóa câu hỏi |
| `assertRoomOwner(ctx, roomId)` | mọi lệnh trên một phòng; kết quả, thống kê của phòng |
| `assertAttemptOwner(ctx, attemptId)` | làm bài, xem kết quả một bài |
| `assertQuestionUnused(tx, questionId)` | trước khi xóa câu hỏi |
| `assertCatalogUnused(tx, { topicId })` | trước khi xóa môn, chương, chủ đề |

Hai hàm `...Unused` phải chạy trong cùng transaction với lệnh xóa:

```js
await assertQuestionOwner(ctx, id);
await ctx.transaction(async (tx) => {
  await assertQuestionUnused(tx, id);
  await tx.query('DELETE ...');
});
```

Đề và ma trận lưu dạng JSON, không có khóa ngoại chặn việc xóa, nên hai lệnh ghi sau phải tự khóa trong transaction của mình:

- **Rút đề**: `UPDATE questions SET used_in_exam = true WHERE id = ANY($1)` cùng transaction với `INSERT INTO attempts`, và kiểm `rowCount` đủ số câu (thiếu nghĩa là có câu vừa bị xóa).
- **Lưu `exam_rooms.matrix_config`**: trước đó `SELECT id FROM topics WHERE id = ANY($1) FOR KEY SHARE`, và kiểm đủ số chủ đề.

Lệnh trả danh sách (`room.list`, `stats.view`...) không có hàm sẵn: tự lọc trong câu SQL theo `ctx.scope`.

### Trong handler có gì

| | |
|---|---|
| `ctx.user` | `{ id, role }` lấy từ phiên. **Không bao giờ** dùng `userId`, `ownerId`, `role` trong payload để biết ai đang gọi |
| `ctx.scope` | phạm vi của người gọi, ví dụ `'own'`. Không viết `if (ctx.user.role ...)`; cần phân biệt thì xét `ctx.scope` |
| `ctx.db`, `ctx.transaction(fn)` | truy vấn thường, và chạy `fn(tx)` trong một transaction |
| `ctx.ip`, `ctx.action` | IP của client, tên quyền |
| `ctx.revokeIn(tx, userId, lý_do)`, `ctx.announceRevoked(kq)` | đẩy một người ra khỏi máy đang dùng. Gọi `revokeIn` sau câu SQL cuối của transaction, `announceRevoked` sau khi COMMIT; mẫu ở [accounts.js](accounts.js) |
| `payload` | JSON client gửi, có thể là `null` hoặc sai kiểu: handler tự kiểm |
| `throw new RequestError('MA_LOI', { ... })` | trả `ERROR` cho client. Lỗi khác thì client nhận `SERVICE_UNAVAILABLE` |

## Log trên terminal

Không dùng `console.log` trong backend; gọi [log.js](log.js) để mọi dòng cùng dạng với gateway:

```js
const log = require('./log');
log.info('ROOM', 'room scheduler started');   // info, ok, warn, error
```

Màu chỉ có khi in ra terminal; ghi ra file thì không màu và có thêm ngày. Tắt màu: `NO_COLOR=1`. Không đưa payload, mật khẩu, token hay đáp án vào log.

## Ghi log hoạt động

```js
const { audit } = require('./audit');
await audit(ctx, 'room.start', { entityType: 'room', entityId: room.id, details: { title: room.title } });
```

- Gọi **sau khi** transaction chính đã COMMIT. `audit` không bao giờ ném lỗi, nên ghi log hỏng không làm hỏng thao tác.
- Người, IP và thời gian lấy từ `ctx`. `result` mặc định là `SUCCESS`; còn có `DENIED`, `FAILURE`.
- Tên hành động phải có trong [audit-actions.js](audit-actions.js), nếu không kiểm thử tích hợp sẽ fail.
- Khóa trong `details` có tên chứa `password`, `token`, `answer`, `key`, `hash` bị thay bằng `[redacted]`. Đây chỉ là lớp cuối: đừng đưa payload vào log.
- `FORBIDDEN` được tự động ghi thành `access.denied`, tối đa 1 dòng mỗi 10 giây cho mỗi kết nối.

Dọn log cũ (tối thiểu giữ 90 ngày), chạy ở thư mục gốc: `node --env-file=.env backend/scripts/log-prune.js --days 180`

## Kết quả thi được mã hóa

`score`, `correct_count`, `passed` của bài **thi** để trống trong CSDL; giá trị thật nằm ở `result_enc`. Đọc bằng `openResult(id, dòng attempts)` trong [result-crypto.js](result-crypto.js), câu SELECT phải lấy cả `result_enc, result_iv, result_tag`. Kiểm tra quyền trước khi trả, và đừng đưa điểm vào `audit`. Luyện tập vẫn lưu rõ.

Kết quả lưu từ trước khi có mã hóa: `node --env-file=.env backend/scripts/encrypt-results.js`

## Cấu hình hệ thống

```js
const { getSettings } = require('./settings');
const { max_students_per_room } = getSettings();   // đọc từ bộ nhớ, luôn là giá trị mới nhất
```

Giá trị ban đầu do `new_migrations/001` ghi vào DB. Giới hạn min–max nằm trong [settings.js](settings.js), không đổi được từ DB.

**Phòng thi (CV-22) phải chụp cấu hình vào các cột của `exam_rooms` (`pass_score`, `max_participants`) lúc tạo phòng, rồi chỉ đọc từ đó.** Gọi `getSettings()` khi phòng đang chạy thì admin đổi cấu hình sẽ ảnh hưởng tới phòng đang thi.

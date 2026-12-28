'use strict';
/** Lỗi nghiệp vụ, gửi về client dạng ERROR {"code": ..., ...extra}. Lỗi khác bị coi là lỗi máy chủ. */
class RequestError extends Error {
  constructor(code, extra) {
    super(code);
    this.code = code;
    this.extra = extra;
  }
}

module.exports = { RequestError };

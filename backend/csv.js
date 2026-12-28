'use strict';
/**
 * Cắt văn bản CSV (có thể có BOM, ô trong ngoặc kép, dấu ; thay dấu phẩy như Excel tiếng Việt).
 * Trả [{ line, cells }], line là số dòng trong file, bỏ dòng trống. Ngoặc kép không đóng: trả null.
 */
function parseCsv(input) {
  const text = input.replace(/^\uFEFF/, '');
  const sep = /^[^\r\n]*/.exec(text)[0].includes(';') ? ';' : ',';
  const rows = [];
  let line = 1;
  let row = { line, cells: [] };
  let cell = '';
  let quoted = false;

  const endRow = () => {
    row.cells.push(cell.trim());
    cell = '';
    if (row.cells.some((c) => c !== '')) rows.push(row);
    row = { line, cells: [] };
  };
  for (let k = 0; k < text.length; k++) {
    let ch = text[k];
    if (ch === '\r') {               // CRLF, hoặc CR đơn lẻ của Excel cho Mac
      if (text[k + 1] === '\n') continue;
      ch = '\n';
    }
    if (ch === '\n') line++;
    if (quoted) {
      if (ch !== '"') cell += ch;
      else if (text[k + 1] === '"') { cell += '"'; k++; }
      else quoted = false;
    } else if (ch === '"' && cell.trim() === '') { cell = ''; quoted = true; }
    else if (ch === sep) { row.cells.push(cell.trim()); cell = ''; }
    else if (ch === '\n') endRow();
    else cell += ch;
  }
  if (quoted) return null;
  endRow();
  return rows;
}

module.exports = { parseCsv };

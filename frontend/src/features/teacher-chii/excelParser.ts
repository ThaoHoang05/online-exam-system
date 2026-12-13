/**
 * Pure browser parser for Student Roster Excel/CSV files with 3 columns:
 * Tên | MSSV | Email
 *
 * Supports:
 * - Real .xlsx files (ZIP + XML parsed via Web DecompressionStream & DOMParser, zero npm deps)
 * - .csv / .tsv text files (UTF-8 / UTF-8 BOM)
 * - Direct copy-paste of cells from Microsoft Excel / Google Sheets
 */

export type ParsedStudentRow = {
  rowNumber: number;
  fullName: string;
  studentCode: string;
  email: string;
  error?: string;
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function normalizeHeader(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/[^a-z0-9]/g, "");
}

function isHeaderRow(cells: string[]): boolean {
  const norm = cells.map(normalizeHeader);
  const hasName = norm.some((c) => c === "ten" || c === "hoten" || c === "hovaten" || c === "name" || c === "fullname");
  const hasCode = norm.some((c) => c === "mssv" || c === "masv" || c === "masosinhvien" || c === "studentid" || c === "studentcode");
  const hasEmail = norm.some((c) => c.includes("email") || c === "mail");
  return (hasName && hasCode) || (hasCode && hasEmail) || (hasName && hasEmail);
}

function detectColumnMapping(headerCells: string[]): { nameIdx: number; codeIdx: number; emailIdx: number } {
  const norm = headerCells.map(normalizeHeader);
  let nameIdx = norm.findIndex((c) => c === "ten" || c === "hoten" || c === "hovaten" || c === "name" || c === "fullname");
  let codeIdx = norm.findIndex((c) => c === "mssv" || c === "masv" || c === "masosinhvien" || c === "studentid" || c === "studentcode");
  let emailIdx = norm.findIndex((c) => c.includes("email") || c === "mail");

  // Default order requested by user: Tên | MSSV | Email
  if (nameIdx === -1) nameIdx = 0;
  if (codeIdx === -1) codeIdx = 1;
  if (emailIdx === -1) emailIdx = 2;
  return { nameIdx, codeIdx, emailIdx };
}

export function validateAndMapRows(
  rawRows: string[][],
  existingCodes: Set<string>
): ParsedStudentRow[] {
  const nonEmpty = rawRows
    .map((r) => r.map((c) => (c ?? "").trim()))
    .filter((r) => r.some((c) => c.length > 0));

  if (nonEmpty.length === 0) return [];

  let startIdx = 0;
  let mapping = { nameIdx: 0, codeIdx: 1, emailIdx: 2 };

  if (isHeaderRow(nonEmpty[0])) {
    mapping = detectColumnMapping(nonEmpty[0]);
    startIdx = 1;
  }

  const seenInFile = new Set<string>();
  const results: ParsedStudentRow[] = [];

  for (let i = startIdx; i < nonEmpty.length; i++) {
    const row = nonEmpty[i];
    // Handle case where first column is STT (1, 2, 3...) and there are 4 columns without header
    const offset = startIdx === 0 && row.length >= 4 && /^\d{1,3}$/.test(row[0]) ? 1 : 0;

    const fullName = (row[mapping.nameIdx + offset] ?? "").trim();
    const studentCode = (row[mapping.codeIdx + offset] ?? "").trim();
    const email = (row[mapping.emailIdx + offset] ?? "").trim().toLowerCase();

    const errors: string[] = [];
    if (!fullName) errors.push("Thiếu họ tên");
    if (!studentCode) errors.push("Thiếu MSSV");
    if (!email) {
      errors.push("Thiếu email");
    } else if (!EMAIL_RE.test(email)) {
      errors.push("Email không hợp lệ");
    }

    const codeKey = studentCode.toLowerCase();
    if (studentCode) {
      if (existingCodes.has(codeKey)) {
        errors.push("Đã có trong phòng");
      } else if (seenInFile.has(codeKey)) {
        errors.push("Trùng MSSV trong file");
      }
      seenInFile.add(codeKey);
    }

    results.push({
      rowNumber: i + 1,
      fullName,
      studentCode,
      email,
      error: errors.length > 0 ? errors.join(", ") : undefined,
    });
  }

  return results;
}

function splitCsvLine(line: string, delimiter: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delimiter && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

export function parseDelimitedText(text: string): string[][] {
  const clean = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
  const lines = clean.split("\n").filter((l) => l.trim().length > 0);
  if (lines.length === 0) return [];

  const first = lines[0];
  const delimiter = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  return lines.map((line) => splitCsvLine(line, delimiter));
}

// Minimal ZIP reader for .xlsx files using browser DecompressionStream("deflate-raw")
async function inflateRaw(compressed: Uint8Array): Promise<Uint8Array> {
  const ds = new DecompressionStream("deflate-raw");
  const writer = ds.writable.getWriter();
  const copy = new Uint8Array(compressed.byteLength);
  copy.set(compressed);
  writer.write(copy);
  writer.close();
  const buf = await new Response(ds.readable).arrayBuffer();
  return new Uint8Array(buf);
}

async function unzipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const entries = new Map<string, Uint8Array>();
  const decoder = new TextDecoder("utf-8");

  // Locate End of Central Directory (0x06054b50)
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) throw new Error("File .xlsx không đúng định dạng ZIP.");

  const cdCount = view.getUint16(eocd + 10, true);
  let cdOffset = view.getUint32(eocd + 16, true);

  for (let idx = 0; idx < cdCount; idx++) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;
    const method = view.getUint16(cdOffset + 10, true);
    const compSize = view.getUint32(cdOffset + 20, true);
    const nameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localOffset = view.getUint32(cdOffset + 42, true);

    const name = decoder.decode(bytes.subarray(cdOffset + 46, cdOffset + 46 + nameLen));
    cdOffset += 46 + nameLen + extraLen + commentLen;

    if (name === "xl/sharedStrings.xml" || name.startsWith("xl/worksheets/sheet")) {
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);

      if (method === 0) {
        entries.set(name, slice);
      } else if (method === 8) {
        entries.set(name, await inflateRaw(slice));
      }
    }
  }
  return entries;
}

function colLettersToIndex(cellRef: string): number {
  const letters = cellRef.replace(/[0-9]/g, "").toUpperCase();
  let col = 0;
  for (let i = 0; i < letters.length; i++) {
    col = col * 26 + (letters.charCodeAt(i) - 64);
  }
  return Math.max(0, col - 1);
}

export async function parseXlsxBuffer(buffer: ArrayBuffer): Promise<string[][]> {
  const entries = await unzipEntries(buffer);
  const decoder = new TextDecoder("utf-8");
  const parser = new DOMParser();

  const sharedStrings: string[] = [];
  const ssBytes = entries.get("xl/sharedStrings.xml");
  if (ssBytes) {
    const ssDoc = parser.parseFromString(decoder.decode(ssBytes), "application/xml");
    const siNodes = Array.from(ssDoc.getElementsByTagName("si"));
    for (const si of siNodes) {
      const tNodes = Array.from(si.getElementsByTagName("t"));
      sharedStrings.push(tNodes.map((t) => t.textContent ?? "").join(""));
    }
  }

  const sheetKey =
    Array.from(entries.keys())
      .filter((k) => k.startsWith("xl/worksheets/sheet"))
      .sort()[0];
  if (!sheetKey) throw new Error("Không tìm thấy trang tính trong file Excel.");

  const sheetDoc = parser.parseFromString(decoder.decode(entries.get(sheetKey)!), "application/xml");
  const rowNodes = Array.from(sheetDoc.getElementsByTagName("row"));
  const rows: string[][] = [];

  for (const rowNode of rowNodes) {
    const cellNodes = Array.from(rowNode.getElementsByTagName("c"));
    const rowArr: string[] = [];

    for (const cell of cellNodes) {
      const ref = cell.getAttribute("r") ?? "A1";
      const colIdx = colLettersToIndex(ref);
      const cellType = cell.getAttribute("t");
      let val = "";

      if (cellType === "inlineStr") {
        const tNodes = Array.from(cell.getElementsByTagName("t"));
        val = tNodes.map((t) => t.textContent ?? "").join("");
      } else {
        const vNode = cell.getElementsByTagName("v")[0];
        const raw = vNode?.textContent ?? "";
        if (cellType === "s") {
          val = sharedStrings[Number(raw)] ?? "";
        } else {
          val = raw;
        }
      }
      rowArr[colIdx] = val;
    }

    for (let k = 0; k < rowArr.length; k++) {
      if (rowArr[k] === undefined) rowArr[k] = "";
    }
    rows.push(rowArr);
  }

  return rows;
}

export async function parseRosterFile(file: File): Promise<string[][]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".xlsx")) {
    const buf = await file.arrayBuffer();
    return parseXlsxBuffer(buf);
  }
  const text = await file.text();
  return parseDelimitedText(text);
}

export function downloadSampleRosterCsv() {
  const sample =
    "\uFEFFTên,MSSV,Email\n" +
    "Hoàng Thị Phương Thảo,20235836,thao.htp235836@sis.hust.edu.vn\n" +
    "Ngô Thanh Ngân,20235794,ngan.nt235794@sis.hust.edu.vn\n" +
    "Dương Hạnh Nhi,20235802,nhi.dh235802@sis.hust.edu.vn\n";
  const blob = new Blob([sample], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "mau_danh_sach_thi_sinh.csv";
  a.click();
  URL.revokeObjectURL(url);
}

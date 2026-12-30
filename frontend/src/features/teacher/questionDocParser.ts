/**
 * Client-side parser for importing multiple-choice questions from:
 * - Microsoft Word (.docx): zero-dependency ZIP + word/document.xml parser.
 *   Detects formatting marks on options (bold / underline / highlight / red color).
 * - PDF (.pdf): uses `pdfjs-dist` (loaded dynamically so app builds even if optional pkg missing).
 * - Plain text (.txt) & direct Copy-Paste from Word / Google Docs / PDF.
 *
 * Validation matches backend/questions.js strictly:
 * - Question text: 1..2000 chars
 * - Options: 2..6 non-duplicate items, each 1..500 chars
 * - Correct answers: >= 1 optionId
 */
import type { DifficultyLevel } from "@/features/student/data";

export type DocLine = {
  text: string;
  /** Formatting hints detected from Word XML runs (used to auto-detect correct answers). */
  marked?: boolean;
};

export type ParsedQuestionDraft = {
  id: string;
  index: number;
  text: string;
  code: string;
  difficulty: DifficultyLevel;
  options: string[];
  correctIndices: number[];
  explanation: string;
  sourceHint?: string;
  issues: string[];
};

const OPTION_LETTERS = ["A", "B", "C", "D", "E", "F"];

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

async function readDocxDocumentXml(buffer: ArrayBuffer): Promise<string> {
  const view = new DataView(buffer);
  const bytes = new Uint8Array(buffer);
  const decoder = new TextDecoder("utf-8");

  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocd = i;
      break;
    }
  }
  if (eocd === -1) {
    throw new Error("File .docx không đúng định dạng ZIP. Nếu là file .doc cũ (Word 97-2003), hãy lưu lại thành .docx.");
  }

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

    if (name === "word/document.xml") {
      const localNameLen = view.getUint16(localOffset + 26, true);
      const localExtraLen = view.getUint16(localOffset + 28, true);
      const dataStart = localOffset + 30 + localNameLen + localExtraLen;
      const slice = bytes.subarray(dataStart, dataStart + compSize);
      const raw = method === 0 ? slice : method === 8 ? await inflateRaw(slice) : null;
      if (!raw) throw new Error("Phương thức nén trong file .docx không được hỗ trợ.");
      return decoder.decode(raw);
    }
  }
  throw new Error("Không tìm thấy nội dung word/document.xml trong file .docx.");
}

function isRedOrAccentHex(hex: string | null): boolean {
  if (!hex) return false;
  const clean = hex.replace("#", "").trim().toUpperCase();
  if (!/^[0-9A-F]{6}$/.test(clean) || clean === "000000" || clean === "AUTO") return false;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  // Strong red, green, or bright blue (commonly used to highlight right answer in Word exams)
  if (r > 150 && g < 110 && b < 110) return true;
  if (g > 130 && r < 110 && b < 120) return true;
  if (b > 160 && r < 90 && g < 130) return true;
  return false;
}

function getLocalChildren(el: Element, localName: string): Element[] {
  const out: Element[] = [];
  for (let i = 0; i < el.children.length; i++) {
    const ch = el.children[i];
    if (ch.localName === localName) out.push(ch);
  }
  return out;
}

function runHasMark(rPr: Element | undefined): boolean {
  if (!rPr) return false;
  for (let i = 0; i < rPr.children.length; i++) {
    const ch = rPr.children[i];
    const name = ch.localName;
    const val = (ch.getAttribute("w:val") ?? ch.getAttribute("val") ?? "").toLowerCase();
    if (name === "u" && val !== "none") return true;
    if (name === "highlight" && val !== "none" && val !== "") return true;
    if (name === "b" && val !== "0" && val !== "false") return true;
    if (name === "color" && isRedOrAccentHex(ch.getAttribute("w:val") ?? ch.getAttribute("val"))) return true;
  }
  return false;
}

function extractLinesFromDocxXml(xmlText: string): DocLine[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlText, "application/xml");
  const paragraphs = Array.from(doc.getElementsByTagName("*")).filter((el) => el.localName === "p");

  const lines: DocLine[] = [];
  for (const p of paragraphs) {
    let text = "";
    let markedPrefix = false;
    let firstNonSpaceRun = true;

    const runs = getLocalChildren(p, "r");
    // Fallback for runs inside hyperlinks
    const allRuns = runs.length > 0 ? runs : Array.from(p.getElementsByTagName("*")).filter((el) => el.localName === "r");

    for (const r of allRuns) {
      const rPr = getLocalChildren(r, "rPr")[0];
      let chunk = "";
      for (let i = 0; i < r.children.length; i++) {
        const ch = r.children[i];
        if (ch.localName === "t") chunk += ch.textContent ?? "";
        else if (ch.localName === "tab") chunk += "\t";
        else if (ch.localName === "br") chunk += "\n";
      }
      if (chunk.trim().length > 0 && firstNonSpaceRun) {
        firstNonSpaceRun = false;
        if (runHasMark(rPr)) markedPrefix = true;
      }
      text += chunk;
    }

    for (const sub of text.split(/\r?\n/)) {
      const trimmed = sub.replace(/\u00a0/g, " ").trim();
      if (trimmed) {
        lines.push({ text: trimmed, marked: markedPrefix });
      }
    }
  }
  return lines;
}

async function extractLinesFromPdf(buffer: ArrayBuffer): Promise<DocLine[]> {
  let pdfjs;
  try {
    pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  } catch {
    throw new Error(
      "Chưa cài thư viện đọc PDF (pdfjs-dist). Hãy chạy: npm --prefix frontend install pdfjs-dist rồi tải lại app."
    );
  }

  // Worker đóng gói cùng app, không tải từ Internet
  pdfjs.GlobalWorkerOptions.workerSrc = new URL("pdfjs-dist/legacy/build/pdf.worker.min.mjs", import.meta.url).toString();

  const loadingTask = pdfjs.getDocument({
    data: new Uint8Array(buffer),
    useSystemFonts: true,
  });
  const doc = await loadingTask.promise;
  const allLines: DocLine[] = [];

  for (let pNum = 1; pNum <= doc.numPages; pNum++) {
    const page = await doc.getPage(pNum);
    const content = await page.getTextContent();
    const rows: Array<{ y: number; parts: Array<{ x: number; text: string }> }> = [];

    for (const item of content.items) {
      const str = (item.str ?? "").replace(/\u00a0/g, " ");
      if (!str.trim()) continue;
      const x = item.transform?.[4] ?? 0;
      const y = Math.round(item.transform?.[5] ?? 0);

      let row = rows.find((r) => Math.abs(r.y - y) <= 4);
      if (!row) {
        row = { y, parts: [] };
        rows.push(row);
      }
      row.parts.push({ x, text: str });
    }

    rows.sort((a, b) => b.y - a.y);
    for (const row of rows) {
      row.parts.sort((a, b) => a.x - b.x);
      const joined = row.parts
        .map((p) => p.text)
        .join(" ")
        .replace(/\s+/g, " ")
        .trim();
      if (joined) allLines.push({ text: joined });
    }
  }

  if (allLines.length === 0) {
    throw new Error("Không trích xuất được chữ từ PDF (có thể đây là file PDF scan từ ảnh).");
  }
  return allLines;
}

function parseDifficultyTag(text: string): { level: DifficultyLevel | null; cleaned: string } {
  const re = /\[\s*(dễ|de|easy|tb|trung\s*bình|trung\s*binh|medium|khó|kho|hard)\s*\]/i;
  const m = text.match(re);
  if (!m) return { level: null, cleaned: text };
  const token = m[1].toLowerCase().replace(/\s+/g, "");
  let level: DifficultyLevel = "MEDIUM";
  if (token === "dễ" || token === "de" || token === "easy") level = "EASY";
  else if (token === "khó" || token === "kho" || token === "hard") level = "HARD";
  return { level, cleaned: text.replace(re, "").replace(/\s{2,}/g, " ").trim() };
}

/** Splits inline options like `A. 10   B. 20   C. 30   D. 40` into individual option tokens. */
function splitInlineOptions(line: string): Array<{ letter: string; text: string; star: boolean }> | null {
  // "A.abc" không có dấu cách chỉ nhận với chữ hoa, để không nhầm "e.g."
  const re = /(?:^|\s)(\*?)\s*(?:([A-Ha-h])\s*[.)]\s+|([A-H])[.)](?=\S))/g;
  const matches: Array<{ index: number; end: number; star: boolean; letter: string }> = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const startOffset = m.index + (m[0].startsWith(" ") || m[0].startsWith("\t") ? 1 : 0);
    const letter = (m[2] ?? m[3]).toUpperCase();
    const prev = matches.at(-1);
    // Trong cùng dòng phải nối tiếp A, B, C...; nhảy cóc ("A. ... C. ...") chỉ nhận khi có khoảng trống rộng (chia cột)
    if (prev && letter.charCodeAt(0) !== prev.letter.charCodeAt(0) + 1) {
      const wideGap = /^\s*(?:\t|\s{2})/.test(m[0]);
      if (!wideGap || letter <= prev.letter) continue;
    }
    matches.push({ index: startOffset, end: m.index + m[0].length, star: m[1] === "*", letter });
  }
  if (matches.length === 0) return null;
  if (matches[0].index > 2) return null;

  return matches.map((cur, idx) => {
    const nextStart = idx + 1 < matches.length ? matches[idx + 1].index : line.length;
    return {
      letter: cur.letter,
      star: cur.star,
      text: line.slice(cur.end, nextStart).trim(),
    };
  });
}

export function validateQuestionDraft(q: ParsedQuestionDraft): string[] {
  const issues: string[] = [];
  const tLen = [...q.text.trim()].length;
  if (tLen < 1) issues.push("Thiếu nội dung câu hỏi.");
  else if (tLen > 2000) issues.push("Nội dung câu hỏi vượt quá 2000 ký tự.");

  if (q.options.length < 2) issues.push("Cần ít nhất 2 lựa chọn (A–F).");
  if (q.options.length > 6) issues.push("Tối đa 6 lựa chọn (A–F).");

  const seen = new Set<string>();
  q.options.forEach((opt, i) => {
    const trimmed = opt.trim();
    const len = [...trimmed].length;
    if (len < 1) issues.push(`Đáp án ${OPTION_LETTERS[i] ?? i + 1} đang trống.`);
    else if (len > 500) issues.push(`Đáp án ${OPTION_LETTERS[i] ?? i + 1} vượt quá 500 ký tự.`);
    const key = trimmed.toLowerCase();
    if (trimmed && seen.has(key)) {
      issues.push(`Đáp án ${OPTION_LETTERS[i] ?? i + 1} bị trùng lặp.`);
    }
    seen.add(key);
  });

  if (q.correctIndices.length === 0) issues.push("Chưa chọn đáp án đúng.");
  return issues;
}

const QUESTION_START_RE = /^(?:câu|cau|question|bài|bai)\s*(\d+)\s*[:.)\-]?\s*(.*)$/i;
const NUMBER_START_RE = /^(\d{1,3})\s*[.)]\s+(.+)$/;
const ANSWER_LINE_RE = /^(?:đáp\s*án|dap\s*an|answer|ans|đ\.a)(?:\s*đúng)?(?:\s*là)?\s*[:\-]?\s*([A-Ha-h](?:\s*[,;\/&\s]?\s*[A-Ha-h])*)\s*\.?$/i;
const EXPLAIN_LINE_RE = /^(?:giải\s*thích|giai\s*thich|hướng\s*dẫn|explanation|note)\s*[:\-]\s*(.*)$/i;

export function parseQuestionLines(lines: DocLine[], defaultDifficulty: DifficultyLevel): ParsedQuestionDraft[] {
  const drafts: ParsedQuestionDraft[] = [];
  let current: {
    textLines: string[];
    options: Array<{ letter: string; text: string; star: boolean; marked: boolean }>;
    explicitAnswers: string[];
    explanationLines: string[];
    difficulty: DifficultyLevel;
    inExplanation: boolean;
  } | null = null;

  const flush = () => {
    if (!current) return;
    const rawText = current.textLines.join("\n").trim();
    if (!rawText && current.options.length === 0) {
      current = null;
      return;
    }

    const opts = [...current.options].sort((a, b) => a.letter.localeCompare(b.letter));   // chia 2 cột thì đọc được A, C, B, D
    const letterIssues: string[] = [];
    if (opts.some((o, i) => o.letter !== String.fromCharCode(65 + i))) {
      letterIssues.push(`Các lựa chọn phải lần lượt là A, B, C... (đọc được: ${opts.map((o) => o.letter).join(", ")}).`);
    }
    for (const o of opts) {
      const stray = o.text.match(/\s([A-H])[.)]\s/)?.[1];
      if (stray && !opts.some((x) => x.letter === stray)) {
        letterIssues.push(`Lựa chọn ${o.letter} có chứa "${stray}.", hãy để mỗi lựa chọn một dòng.`);
      }
    }
    const correctSet = new Set<number>();
    let sourceHint: string | undefined;

    if (current.explicitAnswers.length > 0) {
      for (const letter of current.explicitAnswers) {
        const idx = opts.findIndex((o) => o.letter === letter);
        if (idx >= 0) correctSet.add(idx);
        else letterIssues.push(`Đáp án ${letter} không có trong các lựa chọn.`);
      }
      if (correctSet.size > 0) sourceHint = "Từ dòng Đáp án";
    }

    if (correctSet.size === 0) {
      opts.forEach((o, idx) => {
        if (o.star) correctSet.add(idx);
      });
      if (correctSet.size > 0) sourceHint = "Từ dấu *";
    }

    // Only auto-pick Word formatting marks when SOME (not all!) options are marked
    if (correctSet.size === 0) {
      const markedIdxs = opts.map((o, idx) => (o.marked ? idx : -1)).filter((i) => i >= 0);
      if (markedIdxs.length > 0 && markedIdxs.length < opts.length) {
        markedIdxs.forEach((i) => correctSet.add(i));
        sourceHint = "Từ định dạng Word";
      }
    }

    const draft: ParsedQuestionDraft = {
      id: `imp-${Date.now()}-${drafts.length + 1}`,
      index: drafts.length + 1,
      text: rawText,
      code: "",
      difficulty: current.difficulty,
      options: opts.map((o) => o.text),
      correctIndices: Array.from(correctSet).sort((a, b) => a - b),
      explanation: current.explanationLines.join("\n").trim(),
      sourceHint,
      issues: [],
    };
    draft.issues = [...letterIssues, ...validateQuestionDraft(draft)];
    drafts.push(draft);
    current = null;
  };

  for (const line of lines) {
    const raw = line.text.trim();
    if (!raw) continue;

    // 1. Answer line
    const ansMatch = raw.match(ANSWER_LINE_RE);
    if (ansMatch && current) {
      const letters = ansMatch[1].match(/[A-H]/gi) ?? [];
      current.explicitAnswers = Array.from(new Set(letters.map((l) => l.toUpperCase())));
      current.inExplanation = false;
      continue;
    }

    // 2. Explanation line
    const expMatch = raw.match(EXPLAIN_LINE_RE);
    if (expMatch && current) {
      current.inExplanation = true;
      if (expMatch[1].trim()) current.explanationLines.push(expMatch[1].trim());
      continue;
    }

    // 3. Explicit Question start ("Câu 1: ...")
    const qMatch = raw.match(QUESTION_START_RE);
    if (qMatch) {
      flush();
      const { level, cleaned } = parseDifficultyTag(qMatch[2] ?? "");
      current = {
        textLines: cleaned ? [cleaned] : [],
        options: [],
        explicitAnswers: [],
        explanationLines: [],
        difficulty: level ?? defaultDifficulty,
        inExplanation: false,
      };
      continue;
    }

    // 4. Numbered Question start ("1. ...") when not yet in options or after previous question already had options
    const numMatch = raw.match(NUMBER_START_RE);
    if (numMatch && (!current || current.options.length >= 2)) {
      flush();
      const { level, cleaned } = parseDifficultyTag(numMatch[2]);
      current = {
        textLines: cleaned ? [cleaned] : [],
        options: [],
        explicitAnswers: [],
        explanationLines: [],
        difficulty: level ?? defaultDifficulty,
        inExplanation: false,
      };
      continue;
    }

    // 5. Option line(s): single or multiple inline A. ... B. ...
    const optTokens = splitInlineOptions(raw);
    if (optTokens && current) {
      current.inExplanation = false;
      for (const tok of optTokens) {
        current.options.push({
          letter: tok.letter,
          text: tok.text,
          star: tok.star,
          marked: optTokens.length === 1 ? Boolean(line.marked) : false,
        });
      }
      continue;
    }

    // 6. Continuation line
    if (!current) {
      const { level, cleaned } = parseDifficultyTag(raw);
      current = {
        textLines: cleaned ? [cleaned] : [],
        options: [],
        explicitAnswers: [],
        explanationLines: [],
        difficulty: level ?? defaultDifficulty,
        inExplanation: false,
      };
    } else if (current.inExplanation) {
      current.explanationLines.push(raw);
    } else if (current.options.length === 0) {
      const { level, cleaned } = parseDifficultyTag(raw);
      if (level) current.difficulty = level;
      if (cleaned) current.textLines.push(cleaned);
    } else {
      // Append continuation text to last option
      current.options[current.options.length - 1].text += ` ${raw}`;
    }
  }

  flush();
  return drafts;
}

export async function parseQuestionFile(
  file: File,
  defaultDifficulty: DifficultyLevel
): Promise<ParsedQuestionDraft[]> {
  const lower = file.name.toLowerCase();
  if (lower.endsWith(".docx")) {
    const buf = await file.arrayBuffer();
    const xml = await readDocxDocumentXml(buf);
    const lines = extractLinesFromDocxXml(xml);
    return parseQuestionLines(lines, defaultDifficulty);
  }
  if (lower.endsWith(".pdf")) {
    const buf = await file.arrayBuffer();
    const lines = await extractLinesFromPdf(buf);
    return parseQuestionLines(lines, defaultDifficulty);
  }
  if (lower.endsWith(".txt") || lower.endsWith(".md") || lower.endsWith(".csv")) {
    const text = await file.text();
    const lines = text
      .replace(/^\uFEFF/, "")
      .split(/\r?\n/)
      .map((l) => ({ text: l.trim() }))
      .filter((l) => l.text.length > 0);
    return parseQuestionLines(lines, defaultDifficulty);
  }
  if (lower.endsWith(".doc")) {
    throw new Error("Không hỗ trợ file .doc cũ (Word 97–2003). Vui lòng mở bằng Word và Lưu thành .docx.");
  }
  throw new Error("Chỉ hỗ trợ file .docx (Word), .pdf (PDF văn bản) hoặc .txt.");
}

export function parseQuestionPastedText(
  text: string,
  defaultDifficulty: DifficultyLevel
): ParsedQuestionDraft[] {
  const lines = text
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => ({ text: l.trim() }))
    .filter((l) => l.text.length > 0);
  return parseQuestionLines(lines, defaultDifficulty);
}

export function downloadSampleQuestionTemplate() {
  const sample =
    "Câu 1: [Dễ] Giao thức nào hoạt động ở tầng giao vận không kết nối?\n" +
    "A. TCP\n" +
    "*B. UDP\n" +
    "C. HTTP\n" +
    "D. ICMP\n" +
    "Giải thích: UDP là giao thức không kết nối có header 8 byte.\n\n" +
    "Câu 2: [TB] Địa chỉ IPv4 có độ dài bao nhiêu bit?\n" +
    "A. 16 bit   B. 32 bit   C. 64 bit   D. 128 bit\n" +
    "Đáp án: B\n\n" +
    "Câu 3: [Khó] Chọn các phát biểu đúng về giao thức TCP:\n" +
    "A. Đảm bảo truyền tin cậy theo thứ tự\n" +
    "B. Không cần bắt tay 3 bước\n" +
    "C. Hỗ trợ điều khiển luồng bằng rwnd\n" +
    "D. Luôn nhanh hơn UDP cho VoIP\n" +
    "Đáp án: A, C\n";
  const blob = new Blob(["\uFEFF" + sample], { type: "text/plain;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "mau_nhap_cau_hoi_trac_nghiem.txt";
  a.click();
  URL.revokeObjectURL(url);
}

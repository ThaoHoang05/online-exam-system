/**
 * Bộ giải biểu thức toán học an toàn & xem thử câu hỏi tham số hóa theo MSSV (Frontend).
 * Đồng bộ 1:1 với backend/param-engine.js — tuyệt đối không dùng eval() hay new Function().
 */

import type { QuestionBlock } from "@/features/student/data";

export type CustomParamVar = {
  name: string;
  expr: string;
};

export type QuestionParamSpec = {
  enabled: boolean;
  mode: "MSSV";
  vars: CustomParamVar[];
};

const PLACEHOLDER_RE = /\{\{([^{}]+)\}\}/g;
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,23}$/;
const MAX_EXPR_LEN = 256;
const MAX_CUSTOM_VARS = 16;
const MAX_SAFE_MAGNITUDE = 1e15;

export const BUILTIN_VAR_DOCS: Array<{ name: string; label: string; hint: string }> = [
  { name: "mssv", label: "{{mssv}}", hint: "Mã số sinh viên đầy đủ (vd: 20230250)" },
  { name: "d1", label: "{{d1}}", hint: "1 chữ số cuối của MSSV (0..9)" },
  { name: "d2", label: "{{d2}}", hint: "2 chữ số cuối của MSSV (0..99)" },
  { name: "d3", label: "{{d3}}", hint: "3 chữ số cuối của MSSV (0..999)" },
  { name: "d4", label: "{{d4}}", hint: "4 chữ số cuối của MSSV (0..9999)" },
  { name: "sum", label: "{{sum}}", hint: "Tổng tất cả chữ số của MSSV" },
];

const BUILTIN_VARS = new Set(["mssv", "d1", "d2", "d3", "d4", "sum"]);
const BUILTIN_FUNCS = new Set(["floor", "ceil", "round", "abs", "min", "max", "pow", "log2", "gcd"]);
const OPTION_LABELS = ["A", "B", "C", "D", "E", "F"];

export function extractMssvBuiltins(rawMssv: string): {
  mssvStr: string;
  vars: Record<string, number>;
} {
  const rawStr = (rawMssv || "").trim();
  const onlyDigits = rawStr.replace(/\D+/g, "");
  const digits = onlyDigits.length > 0 ? onlyDigits : "20230250";
  const tail12 = digits.slice(-12);

  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    sum += digits.charCodeAt(i) - 48;
  }

  return {
    mssvStr: rawStr && onlyDigits.length > 0 ? rawStr : digits,
    vars: {
      mssv: Number(tail12),
      d1: Number(digits.slice(-1)),
      d2: Number(digits.slice(-2)),
      d3: Number(digits.slice(-3)),
      d4: Number(digits.slice(-4)),
      sum,
    },
  };
}

function gcdInt(a: number, b: number): number {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

type Token =
  | { type: "num"; value: number }
  | { type: "op"; value: string }
  | { type: "id"; value: string };

function tokenize(expr: string): Token[] {
  const trimmed = expr.trim();
  if (!trimmed) throw new Error("Biểu thức trong {{...}} không được để trống.");
  if (trimmed.length > MAX_EXPR_LEN) {
    throw new Error(`Biểu thức quá dài (tối đa ${MAX_EXPR_LEN} ký tự).`);
  }

  const tokens: Token[] = [];
  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ("+-*/%^(),".includes(ch)) {
      tokens.push({ type: "op", value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === "." && /[0-9]/.test(trimmed[i + 1] || ""))) {
      const start = i;
      let dots = 0;
      while (i < trimmed.length && (/[0-9]/.test(trimmed[i]) || trimmed[i] === ".")) {
        if (trimmed[i] === ".") dots++;
        if (dots > 1) throw new Error(`Số không hợp lệ trong biểu thức "${trimmed}".`);
        i++;
      }
      const num = Number(trimmed.slice(start, i));
      if (!Number.isFinite(num)) throw new Error(`Giá trị số không hợp lệ trong "${trimmed}".`);
      tokens.push({ type: "num", value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      const start = i;
      while (i < trimmed.length && /[a-zA-Z0-9_]/.test(trimmed[i])) i++;
      tokens.push({ type: "id", value: trimmed.slice(start, i) });
      continue;
    }
    throw new Error(`Ký tự không được phép "${ch}" trong biểu thức "${trimmed}".`);
  }
  return tokens;
}

function assertSafeNumber(val: number, expr: string): number {
  if (!Number.isFinite(val) || Number.isNaN(val)) {
    throw new Error(`Biểu thức "${expr}" sinh giá trị không xác định (NaN/vô cực).`);
  }
  if (Math.abs(val) > MAX_SAFE_MAGNITUDE) {
    throw new Error(`Biểu thức "${expr}" vượt giới hạn số an toàn.`);
  }
  return val;
}

function callBuiltinFunc(name: string, args: number[], expr: string): number {
  switch (name) {
    case "floor":
      if (args.length !== 1) throw new Error("Hàm floor(x) cần đúng 1 tham số.");
      return Math.floor(args[0]);
    case "ceil":
      if (args.length !== 1) throw new Error("Hàm ceil(x) cần đúng 1 tham số.");
      return Math.ceil(args[0]);
    case "abs":
      if (args.length !== 1) throw new Error("Hàm abs(x) cần đúng 1 tham số.");
      return Math.abs(args[0]);
    case "round": {
      if (args.length < 1 || args.length > 2) throw new Error("Hàm round(x, [k]) cần 1 hoặc 2 tham số.");
      if (args.length === 1) return Math.round(args[0]);
      const k = Math.trunc(args[1]);
      if (k < 0 || k > 6) throw new Error("Số chữ số thập phân trong round(x, k) phải từ 0 đến 6.");
      const factor = 10 ** k;
      return Math.round((args[0] + Number.EPSILON) * factor) / factor;
    }
    case "min":
      if (args.length < 1 || args.length > 8) throw new Error("Hàm min(...) cần từ 1 đến 8 tham số.");
      return Math.min(...args);
    case "max":
      if (args.length < 1 || args.length > 8) throw new Error("Hàm max(...) cần từ 1 đến 8 tham số.");
      return Math.max(...args);
    case "pow":
      if (args.length !== 2) throw new Error("Hàm pow(a, b) cần đúng 2 tham số.");
      if (Math.abs(args[1]) > 1024) throw new Error(`Số mũ quá lớn trong "${expr}".`);
      return Math.pow(args[0], args[1]);
    case "log2":
      if (args.length !== 1) throw new Error("Hàm log2(x) cần đúng 1 tham số.");
      if (args[0] <= 0) throw new Error(`Hàm log2(x) yêu cầu x > 0 trong "${expr}".`);
      return Math.log2(args[0]);
    case "gcd":
      if (args.length !== 2) throw new Error("Hàm gcd(a, b) cần đúng 2 tham số.");
      return gcdInt(args[0], args[1]);
    default:
      throw new Error(`Hàm "${name}" không được hỗ trợ.`);
  }
}

export function evaluateExpression(expr: string, scope: Record<string, number>): number {
  const tokens = tokenize(expr);
  let pos = 0;

  function peek(): Token | null {
    return tokens[pos] ?? null;
  }

  function consume(expectedOp?: string): Token {
    const tok = tokens[pos];
    if (!tok) throw new Error(`Biểu thức "${expr}" kết thúc bất ngờ.`);
    if (expectedOp !== undefined && (tok.type !== "op" || tok.value !== expectedOp)) {
      throw new Error(`Thiếu ký tự "${expectedOp}" trong biểu thức "${expr}".`);
    }
    pos++;
    return tok;
  }

  function parseAddSub(depth: number): number {
    if (depth > 32) throw new Error(`Biểu thức "${expr}" lồng ngoặc quá sâu.`);
    let left = parseMulDiv(depth + 1);
    while (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseMulDiv(depth + 1);
      left = assertSafeNumber(op === "+" ? left + right : left - right, expr);
    }
    return left;
  }

  function parseMulDiv(depth: number): number {
    let left = parseUnary(depth + 1);
    while (
      peek()?.type === "op" &&
      (peek()!.value === "*" || peek()!.value === "/" || peek()!.value === "%")
    ) {
      const op = (consume() as { type: "op"; value: string }).value;
      const right = parseUnary(depth + 1);
      if ((op === "/" || op === "%") && right === 0) {
        throw new Error(`Phép chia cho 0 trong biểu thức "${expr}".`);
      }
      if (op === "*") left = left * right;
      else if (op === "/") left = left / right;
      else left = left % right;
      left = assertSafeNumber(left, expr);
    }
    return left;
  }

  function parseUnary(depth: number): number {
    if (depth > 36) throw new Error(`Biểu thức "${expr}" lồng quá sâu.`);
    if (peek()?.type === "op" && (peek()!.value === "+" || peek()!.value === "-")) {
      const op = (consume() as { type: "op"; value: string }).value;
      const val = parseUnary(depth + 1);
      return assertSafeNumber(op === "-" ? -val : val, expr);
    }
    return parsePower(depth + 1);
  }

  function parsePower(depth: number): number {
    let base = parsePrimary(depth + 1);
    if (peek()?.type === "op" && peek()!.value === "^") {
      consume("^");
      const exponent = parseUnary(depth + 1);
      if (Math.abs(exponent) > 1024) throw new Error(`Số mũ quá lớn trong biểu thức "${expr}".`);
      base = assertSafeNumber(Math.pow(base, exponent), expr);
    }
    return base;
  }

  function parsePrimary(depth: number): number {
    const tok = peek();
    if (!tok) throw new Error(`Biểu thức "${expr}" bị thiếu toán hạng.`);

    if (tok.type === "num") {
      consume();
      return assertSafeNumber(tok.value, expr);
    }

    if (tok.type === "op" && tok.value === "(") {
      consume("(");
      const val = parseAddSub(depth + 1);
      consume(")");
      return val;
    }

    if (tok.type === "id") {
      const name = (consume() as { type: "id"; value: string }).value;
      if (peek()?.type === "op" && peek()!.value === "(") {
        if (!BUILTIN_FUNCS.has(name)) throw new Error(`Hàm "${name}" không được hỗ trợ.`);
        consume("(");
        const args: number[] = [];
        if (!(peek()?.type === "op" && peek()!.value === ")")) {
          args.push(parseAddSub(depth + 1));
          while (peek()?.type === "op" && peek()!.value === ",") {
            consume(",");
            args.push(parseAddSub(depth + 1));
          }
        }
        consume(")");
        return assertSafeNumber(callBuiltinFunc(name, args, expr), expr);
      }

      if (!Object.prototype.hasOwnProperty.call(scope, name)) {
        throw new Error(`Biến "${name}" chưa được khai báo.`);
      }
      return assertSafeNumber(scope[name], expr);
    }

    throw new Error(`Cú pháp không hợp lệ gần "${tok.value}" trong "${expr}".`);
  }

  const result = parseAddSub(0);
  if (pos < tokens.length) {
    throw new Error(`Dư ký tự "${tokens[pos].value}" trong biểu thức "${expr}".`);
  }
  return assertSafeNumber(result, expr);
}

function formatEvaluatedValue(val: number, rawExpr: string, mssvStr: string): string {
  if (rawExpr.trim() === "mssv") return mssvStr;
  const rounded = Number(val.toFixed(6));
  return Object.is(rounded, -0) ? "0" : String(rounded);
}

export function containsPlaceholder(text: string): boolean {
  if (!text) return false;
  PLACEHOLDER_RE.lastIndex = 0;
  return PLACEHOLDER_RE.test(text);
}

export function normalizeParamSpec(varsInput: CustomParamVar[]): QuestionParamSpec {
  if (varsInput.length > MAX_CUSTOM_VARS) {
    throw new Error(`Tối đa ${MAX_CUSTOM_VARS} biến công thức phụ.`);
  }
  const seen = new Set<string>();
  const vars: CustomParamVar[] = [];
  for (const item of varsInput) {
    const name = (item.name || "").trim();
    const expr = (item.expr || "").trim();
    if (!name && !expr) continue;
    if (!IDENT_RE.test(name)) {
      throw new Error(`Tên biến "${name || "(trống)"}" không hợp lệ (chỉ dùng chữ cái, số, dấu gạch dưới).`);
    }
    if (BUILTIN_VARS.has(name) || BUILTIN_FUNCS.has(name)) {
      throw new Error(`Tên biến "${name}" trùng với biến/hàm dựng sẵn của hệ thống.`);
    }
    if (seen.has(name)) {
      throw new Error(`Biến "${name}" bị khai báo trùng lặp.`);
    }
    if (!expr) {
      throw new Error(`Biến "${name}" chưa có công thức tính.`);
    }
    seen.add(name);
    vars.push({ name, expr });
  }
  return { enabled: true, mode: "MSSV", vars };
}

function renderTemplateString(text: string, scope: Record<string, number>, mssvStr: string): string {
  if (!text) return text;
  const stripped = text.replace(PLACEHOLDER_RE, "");
  if (stripped.includes("{{") || stripped.includes("}}")) {
    throw new Error("Cú pháp ngoặc nhọn {{...}} chưa đóng/mở đúng cặp.");
  }
  return text.replace(PLACEHOLDER_RE, (_, inner: string) => {
    const val = evaluateExpression(inner, scope);
    return formatEvaluatedValue(val, inner, mssvStr);
  });
}

export function previewParameterizedQuestion(
  input: {
    text: string;
    code?: string;
    options: string[];
    explanation?: string;
    vars: CustomParamVar[];
  },
  sampleMssv: string
): {
  ok: boolean;
  error?: string;
  mssvStr?: string;
  resolvedVars?: Record<string, number>;
  renderedText?: string;
  renderedCode?: string;
  renderedOptions?: string[];
  renderedExplanation?: string;
} {
  try {
    const spec = normalizeParamSpec(input.vars);
    const { mssvStr, vars: builtins } = extractMssvBuiltins(sampleMssv);
    const scope: Record<string, number> = { ...builtins };
    for (const v of spec.vars) {
      scope[v.name] = evaluateExpression(v.expr, scope);
    }

    return {
      ok: true,
      mssvStr,
      resolvedVars: scope,
      renderedText: renderTemplateString(input.text, scope, mssvStr),
      renderedCode: input.code ? renderTemplateString(input.code, scope, mssvStr) : "",
      renderedOptions: input.options.map((o) => renderTemplateString(o, scope, mssvStr)),
      renderedExplanation: input.explanation ? renderTemplateString(input.explanation, scope, mssvStr) : "",
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Công thức chưa hợp lệ.",
    };
  }
}

const VALIDATION_SAMPLES: string[] = (() => {
  const list: string[] = [];
  for (let i = 0; i < 100; i++) {
    list.push(`202300${String(i).padStart(2, "0")}`);
  }
  list.push("00000000", "20220100", "20220555", "20229999", "99999999");
  return list;
})();

export function validateParameterizedDraft(input: {
  text: string;
  code?: string;
  options: string[];
  explanation?: string;
  vars: CustomParamVar[];
}): { ok: boolean; error?: string; sampleMssv?: string; sampleCount: number } {
  let spec: QuestionParamSpec;
  try {
    spec = normalizeParamSpec(input.vars);
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Biến công thức không hợp lệ.",
      sampleCount: 0,
    };
  }

  const hasAny =
    input.text.includes("{{") ||
    input.text.includes("}}") ||
    (input.code || "").includes("{{") ||
    (input.code || "").includes("}}") ||
    input.options.some((o) => o.includes("{{") || o.includes("}}"));

  if (!hasAny) {
    return {
      ok: false,
      error: "Chưa có biến {{...}} nào trong đề bài hoặc phương án lựa chọn.",
      sampleCount: 0,
    };
  }

  for (const sampleMssv of VALIDATION_SAMPLES) {
    const res = previewParameterizedQuestion({ ...input, vars: spec.vars }, sampleMssv);
    if (!res.ok || !res.renderedOptions) {
      return {
        ok: false,
        sampleMssv,
        error: `Lỗi công thức với MSSV ${sampleMssv}: ${res.error}`,
        sampleCount: VALIDATION_SAMPLES.length,
      };
    }

    const seen = new Map<string, number>();
    for (let idx = 0; idx < res.renderedOptions.length; idx++) {
      const optText = res.renderedOptions[idx].trim();
      if (!optText) continue;
      const norm = optText.toLowerCase();
      if (seen.has(norm)) {
        const prev = seen.get(norm)!;
        const l1 = OPTION_LABELS[prev] ?? String(prev + 1);
        const l2 = OPTION_LABELS[idx] ?? String(idx + 1);
        return {
          ok: false,
          sampleMssv,
          error: `Với MSSV ${sampleMssv}, phương án ${l1} và ${l2} bị trùng cùng giá trị "${optText}".`,
          sampleCount: VALIDATION_SAMPLES.length,
        };
      }
      seen.set(norm, idx);
    }
  }

  return { ok: true, sampleCount: VALIDATION_SAMPLES.length };
}

export function extractBlocksPreview(blocks: QuestionBlock[]): { text: string; code: string } {
  const tb = blocks.find((b) => b.type === "text");
  const cb = blocks.find((b) => b.type === "code");
  return {
    text: tb && tb.type === "text" ? tb.value : "",
    code: cb && cb.type === "code" ? cb.value : "",
  };
}

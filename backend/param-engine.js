'use strict';
/**
 * Bộ giải biểu thức toán học an toàn & kết xuất câu hỏi trắc nghiệm tham số hóa theo MSSV.
 * - Tuyệt đối KHÔNG dùng eval() hay new Function().
 * - Hỗ trợ biến dựng sẵn từ MSSV: mssv, d1, d2, d3, d4, sum.
 * - Hỗ trợ biến công thức phụ theo thứ tự trong paramSpec.vars.
 * - Quét tự động >100 mẫu MSSV để chặn chia 0, tràn số và trùng đáp án động.
 */

const PLACEHOLDER_RE = /\{\{([^{}]+)\}\}/g;
const IDENT_RE = /^[a-zA-Z_][a-zA-Z0-9_]{0,23}$/;
const MAX_EXPR_LEN = 256;
const MAX_CUSTOM_VARS = 16;
const MAX_SAFE_MAGNITUDE = 1e15;

const BUILTIN_VARS = new Set(['mssv', 'd1', 'd2', 'd3', 'd4', 'sum']);
const BUILTIN_FUNCS = new Set(['floor', 'ceil', 'round', 'abs', 'min', 'max', 'pow', 'log2', 'gcd']);

class ParamEngineError extends Error {
  constructor(message, extra = {}) {
    super(message);
    this.name = 'ParamEngineError';
    Object.assign(this, extra);
  }
}

function hashFallbackMssv(seed) {
  const s = String(seed || '20230000');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `2023${String((h >>> 0) % 10000).padStart(4, '0')}`;
}

/**
 * Trích bộ biến mặc định từ MSSV của sinh viên.
 * Nếu tài khoản không có student_no (vd Giảng viên làm thử Luyện tập) thì sinh mã 8 số ổn định từ fallbackId.
 */
function extractMssvBuiltins(rawMssv, fallbackId = null) {
  const rawStr = typeof rawMssv === 'string' ? rawMssv.trim() : '';
  const onlyDigits = rawStr.replace(/\D+/g, '');
  const digits = onlyDigits.length > 0 ? onlyDigits : hashFallbackMssv(fallbackId);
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

function gcdInt(a, b) {
  let x = Math.abs(Math.trunc(a));
  let y = Math.abs(Math.trunc(b));
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

function tokenize(expr) {
  if (typeof expr !== 'string') {
    throw new ParamEngineError('Biểu thức tham số phải là chuỗi ký tự.');
  }
  const trimmed = expr.trim();
  if (!trimmed) {
    throw new ParamEngineError('Biểu thức trong {{...}} không được để trống.');
  }
  if (trimmed.length > MAX_EXPR_LEN) {
    throw new ParamEngineError(`Biểu thức quá dài (tối đa ${MAX_EXPR_LEN} ký tự).`);
  }

  const tokens = [];
  let i = 0;
  while (i < trimmed.length) {
    const ch = trimmed[i];
    if (/\s/.test(ch)) {
      i++;
      continue;
    }
    if ('+-*/%^(),'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(trimmed[i + 1] || ''))) {
      let start = i;
      let dots = 0;
      while (i < trimmed.length && (/[0-9]/.test(trimmed[i]) || trimmed[i] === '.')) {
        if (trimmed[i] === '.') dots++;
        if (dots > 1) throw new ParamEngineError(`Số không hợp lệ trong biểu thức "${trimmed}".`);
        i++;
      }
      const num = Number(trimmed.slice(start, i));
      if (!Number.isFinite(num)) {
        throw new ParamEngineError(`Giá trị số không hợp lệ trong "${trimmed}".`);
      }
      tokens.push({ type: 'num', value: num });
      continue;
    }
    if (/[a-zA-Z_]/.test(ch)) {
      let start = i;
      while (i < trimmed.length && /[a-zA-Z0-9_]/.test(trimmed[i])) i++;
      tokens.push({ type: 'id', value: trimmed.slice(start, i) });
      continue;
    }
    throw new ParamEngineError(`Ký tự không được phép "${ch}" trong biểu thức "${trimmed}".`);
  }
  return tokens;
}

function assertSafeNumber(val, expr) {
  if (!Number.isFinite(val) || Number.isNaN(val)) {
    throw new ParamEngineError(`Biểu thức "${expr}" sinh giá trị không xác định (NaN/vô cực).`);
  }
  if (Math.abs(val) > MAX_SAFE_MAGNITUDE) {
    throw new ParamEngineError(`Biểu thức "${expr}" vượt giới hạn số an toàn.`);
  }
  return val;
}

function callBuiltinFunc(name, args, expr) {
  switch (name) {
    case 'floor':
      if (args.length !== 1) throw new ParamEngineError('Hàm floor(x) cần đúng 1 tham số.');
      return Math.floor(args[0]);
    case 'ceil':
      if (args.length !== 1) throw new ParamEngineError('Hàm ceil(x) cần đúng 1 tham số.');
      return Math.ceil(args[0]);
    case 'abs':
      if (args.length !== 1) throw new ParamEngineError('Hàm abs(x) cần đúng 1 tham số.');
      return Math.abs(args[0]);
    case 'round': {
      if (args.length < 1 || args.length > 2) {
        throw new ParamEngineError('Hàm round(x, [k]) cần 1 hoặc 2 tham số.');
      }
      if (args.length === 1) return Math.round(args[0]);
      const k = Math.trunc(args[1]);
      if (k < 0 || k > 6) throw new ParamEngineError('Số chữ số thập phân trong round(x, k) phải từ 0 đến 6.');
      const factor = 10 ** k;
      return Math.round((args[0] + Number.EPSILON) * factor) / factor;
    }
    case 'min':
      if (args.length < 1 || args.length > 8) throw new ParamEngineError('Hàm min(...) cần từ 1 đến 8 tham số.');
      return Math.min(...args);
    case 'max':
      if (args.length < 1 || args.length > 8) throw new ParamEngineError('Hàm max(...) cần từ 1 đến 8 tham số.');
      return Math.max(...args);
    case 'pow':
      if (args.length !== 2) throw new ParamEngineError('Hàm pow(a, b) cần đúng 2 tham số.');
      if (Math.abs(args[1]) > 1024) throw new ParamEngineError(`Số mũ quá lớn trong "${expr}".`);
      return Math.pow(args[0], args[1]);
    case 'log2':
      if (args.length !== 1) throw new ParamEngineError('Hàm log2(x) cần đúng 1 tham số.');
      if (args[0] <= 0) throw new ParamEngineError(`Hàm log2(x) yêu cầu x > 0 trong "${expr}".`);
      return Math.log2(args[0]);
    case 'gcd':
      if (args.length !== 2) throw new ParamEngineError('Hàm gcd(a, b) cần đúng 2 tham số.');
      return gcdInt(args[0], args[1]);
    default:
      throw new ParamEngineError(`Hàm "${name}" không được hỗ trợ.`);
  }
}

/**
 * Tính giá trị biểu thức số học an toàn bằng bộ phân tích đệ quy (recursive-descent).
 */
function evaluateExpression(expr, scope = {}) {
  const tokens = tokenize(expr);
  let pos = 0;

  function peek() {
    return tokens[pos] || null;
  }

  function consume(expectedOp = null) {
    const tok = tokens[pos];
    if (!tok) throw new ParamEngineError(`Biểu thức "${expr}" kết thúc bất ngờ.`);
    if (expectedOp !== null && (tok.type !== 'op' || tok.value !== expectedOp)) {
      throw new ParamEngineError(`Thiếu ký tự "${expectedOp}" trong biểu thức "${expr}".`);
    }
    pos++;
    return tok;
  }

  function parseAddSub(depth) {
    if (depth > 32) throw new ParamEngineError(`Biểu thức "${expr}" lồng ngoặc quá sâu.`);
    let left = parseMulDiv(depth + 1);
    while (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseMulDiv(depth + 1);
      left = assertSafeNumber(op === '+' ? left + right : left - right, expr);
    }
    return left;
  }

  function parseMulDiv(depth) {
    let left = parseUnary(depth + 1);
    while (peek()?.type === 'op' && (peek().value === '*' || peek().value === '/' || peek().value === '%')) {
      const op = consume().value;
      const right = parseUnary(depth + 1);
      if ((op === '/' || op === '%') && right === 0) {
        throw new ParamEngineError(`Phép chia cho 0 trong biểu thức "${expr}".`);
      }
      if (op === '*') left = left * right;
      else if (op === '/') left = left / right;
      else left = left % right;
      left = assertSafeNumber(left, expr);
    }
    return left;
  }

  function parseUnary(depth) {
    if (depth > 36) throw new ParamEngineError(`Biểu thức "${expr}" lồng quá sâu.`);
    if (peek()?.type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const val = parseUnary(depth + 1);
      return assertSafeNumber(op === '-' ? -val : val, expr);
    }
    return parsePower(depth + 1);
  }

  function parsePower(depth) {
    let base = parsePrimary(depth + 1);
    if (peek()?.type === 'op' && peek().value === '^') {
      consume('^');
      const exponent = parseUnary(depth + 1);
      if (Math.abs(exponent) > 1024) {
        throw new ParamEngineError(`Số mũ quá lớn trong biểu thức "${expr}".`);
      }
      base = assertSafeNumber(Math.pow(base, exponent), expr);
    }
    return base;
  }

  function parsePrimary(depth) {
    const tok = peek();
    if (!tok) throw new ParamEngineError(`Biểu thức "${expr}" bị thiếu toán hạng.`);

    if (tok.type === 'num') {
      consume();
      return assertSafeNumber(tok.value, expr);
    }

    if (tok.type === 'op' && tok.value === '(') {
      consume('(');
      const val = parseAddSub(depth + 1);
      consume(')');
      return val;
    }

    if (tok.type === 'id') {
      const name = consume().value;
      if (peek()?.type === 'op' && peek().value === '(') {
        if (!BUILTIN_FUNCS.has(name)) {
          throw new ParamEngineError(`Hàm "${name}" không được hỗ trợ.`);
        }
        consume('(');
        const args = [];
        if (!(peek()?.type === 'op' && peek().value === ')')) {
          args.push(parseAddSub(depth + 1));
          while (peek()?.type === 'op' && peek().value === ',') {
            consume(',');
            args.push(parseAddSub(depth + 1));
          }
        }
        consume(')');
        return assertSafeNumber(callBuiltinFunc(name, args, expr), expr);
      }

      if (!Object.prototype.hasOwnProperty.call(scope, name)) {
        throw new ParamEngineError(`Biến "${name}" chưa được khai báo.`);
      }
      return assertSafeNumber(scope[name], expr);
    }

    throw new ParamEngineError(`Cú pháp không hợp lệ gần "${tok.value}" trong "${expr}".`);
  }

  const result = parseAddSub(0);
  if (pos < tokens.length) {
    throw new ParamEngineError(`Dư ký tự "${tokens[pos].value}" trong biểu thức "${expr}".`);
  }
  return assertSafeNumber(result, expr);
}

function formatEvaluatedValue(val, rawExpr, mssvStr) {
  if (rawExpr.trim() === 'mssv') return mssvStr;
  const rounded = Number(val.toFixed(6));
  return Object.is(rounded, -0) ? '0' : String(rounded);
}

function isParameterizedSpec(paramSpec) {
  if (!paramSpec || typeof paramSpec !== 'object') return false;
  return paramSpec.enabled === true || paramSpec.mode === 'MSSV';
}

/**
 * Chuẩn hóa cấu hình paramSpec (kiểm tra tên biến phụ không đè biến hệ thống).
 */
function normalizeParamSpec(rawSpec) {
  if (!isParameterizedSpec(rawSpec)) return null;
  const rawVars = Array.isArray(rawSpec.vars) ? rawSpec.vars : [];
  if (rawVars.length > MAX_CUSTOM_VARS) {
    throw new ParamEngineError(`Tối đa ${MAX_CUSTOM_VARS} biến công thức phụ.`);
  }

  const seen = new Set();
  const vars = [];
  for (const item of rawVars) {
    if (!item || typeof item !== 'object') {
      throw new ParamEngineError('Định nghĩa biến phụ không hợp lệ.');
    }
    const name = typeof item.name === 'string' ? item.name.trim() : '';
    const expr = typeof item.expr === 'string' ? item.expr.trim() : '';
    if (!name && !expr) continue;
    if (!IDENT_RE.test(name)) {
      throw new ParamEngineError(`Tên biến "${name || '(trống)'}" không hợp lệ (chỉ dùng chữ cái, số, dấu gạch dưới).`);
    }
    if (BUILTIN_VARS.has(name) || BUILTIN_FUNCS.has(name)) {
      throw new ParamEngineError(`Tên biến "${name}" trùng với biến/hàm dựng sẵn của hệ thống.`);
    }
    if (seen.has(name)) {
      throw new ParamEngineError(`Biến "${name}" bị khai báo trùng lặp.`);
    }
    if (!expr) {
      throw new ParamEngineError(`Biến "${name}" chưa có công thức tính.`);
    }
    seen.add(name);
    vars.push({ name, expr });
  }

  return { enabled: true, mode: 'MSSV', vars };
}

function resolveScope(paramSpec, rawMssv, fallbackId = null) {
  const { mssvStr, vars: builtins } = extractMssvBuiltins(rawMssv, fallbackId);
  const scope = { ...builtins };
  const customVars = Array.isArray(paramSpec?.vars) ? paramSpec.vars : [];
  for (const v of customVars) {
    scope[v.name] = evaluateExpression(v.expr, scope);
  }
  return { mssvStr, scope };
}

function renderTemplateString(text, scope, mssvStr) {
  if (typeof text !== 'string' || !text) return text;

  const stripped = text.replace(PLACEHOLDER_RE, '');
  if (stripped.includes('{{') || stripped.includes('}}')) {
    throw new ParamEngineError('Cú pháp ngoặc nhọn {{...}} chưa đóng/mở đúng cặp.');
  }

  return text.replace(PLACEHOLDER_RE, (_, inner) => {
    const val = evaluateExpression(inner, scope);
    return formatEvaluatedValue(val, inner, mssvStr);
  });
}

function containsPlaceholder(text) {
  if (typeof text !== 'string') return false;
  PLACEHOLDER_RE.lastIndex = 0;
  return PLACEHOLDER_RE.test(text);
}

/**
 * Kết xuất toàn bộ đề bài, đáp án và lời giải của 1 câu hỏi theo MSSV cụ thể.
 */
function renderParameterizedQuestion(question, rawMssv, fallbackId = null) {
  const spec = normalizeParamSpec(question?.paramSpec ?? question?.param_spec);
  if (!spec) {
    return {
      parameterized: false,
      contentBlocks: question.contentBlocks ?? question.content_blocks ?? [],
      options: question.options ?? [],
      explanation: question.explanation ?? null,
      resolvedVars: null,
    };
  }

  const { mssvStr, scope } = resolveScope(spec, rawMssv, fallbackId);

  const rawBlocks = question.contentBlocks ?? question.content_blocks ?? [];
  const contentBlocks = rawBlocks.map((block) => {
    if (!block || typeof block !== 'object') return block;
    if (block.type === 'text' || block.type === 'code') {
      return { ...block, value: renderTemplateString(block.value, scope, mssvStr) };
    }
    return block;
  });

  const rawOptions = question.options ?? [];
  const options = rawOptions.map((opt) => {
    if (typeof opt === 'string') {
      return renderTemplateString(opt, scope, mssvStr);
    }
    if (typeof opt?.text === 'string' && !Array.isArray(opt.content)) {
      return { ...opt, text: renderTemplateString(opt.text, scope, mssvStr) };
    }
    return {
      ...opt,
      content: (opt.content ?? []).map((c) =>
        c && (c.type === 'text' || c.type === 'code')
          ? { ...c, value: renderTemplateString(c.value, scope, mssvStr) }
          : c
      ),
    };
  });

  const explanation =
    typeof question.explanation === 'string' && question.explanation.trim()
      ? renderTemplateString(question.explanation, scope, mssvStr)
      : question.explanation ?? null;

  return {
    parameterized: true,
    contentBlocks,
    options,
    explanation,
    resolvedVars: { ...scope, mssvStr },
  };
}

const VALIDATION_SAMPLES = (() => {
  const list = [];
  for (let i = 0; i < 100; i++) {
    list.push(`202300${String(i).padStart(2, '0')}`);
  }
  list.push('00000000', '20220100', '20220555', '20229999', '99999999');
  return list;
})();

const OPTION_LABELS = ['A', 'B', 'C', 'D', 'E', 'F'];

function extractOptionText(opt) {
  if (typeof opt === 'string') return opt.trim();
  if (typeof opt?.text === 'string') return opt.text.trim();
  if (Array.isArray(opt?.content)) {
    return opt.content.map((c) => (typeof c?.value === 'string' ? c.value : '')).join(' ').trim();
  }
  return '';
}

/**
 * Quét kiểm tra câu hỏi tham số hóa trên 105 mẫu MSSV biên để đảm bảo:
 * 1. Mọi biểu thức đều hợp lệ, không chia 0 / NaN / tràn số.
 * 2. Có ít nhất 1 biểu thức {{...}} được sử dụng trong đề hoặc phương án.
 * 3. Không có bất kỳ MSSV nào làm 2 phương án A-F trùng nội dung nhau.
 */
function validateParameterizedQuestion(question) {
  let spec;
  try {
    spec = normalizeParamSpec(question?.paramSpec ?? question?.param_spec);
  } catch (err) {
    return { ok: false, error: err.message };
  }
  if (!spec) return { ok: true, spec: null, sampleCount: 0 };

  const rawBlocks = question?.contentBlocks ?? question?.content_blocks ?? [];
  const rawOptions = question?.options ?? [];

  const hasAnyPlaceholder =
    rawBlocks.some((b) => typeof b?.value === 'string' && (b.value.includes('{{') || b.value.includes('}}'))) ||
    rawOptions.some((o) => {
      const t = extractOptionText(o);
      return t.includes('{{') || t.includes('}}');
    });

  if (!hasAnyPlaceholder) {
    return {
      ok: false,
      error: 'Đã bật Tham số hóa MSSV nhưng chưa chèn biến {{...}} nào vào đề bài hoặc phương án.',
    };
  }

  for (const sampleMssv of VALIDATION_SAMPLES) {
    let rendered;
    try {
      rendered = renderParameterizedQuestion({ ...question, paramSpec: spec }, sampleMssv);
    } catch (err) {
      return {
        ok: false,
        sampleMssv,
        error: `Lỗi công thức với MSSV ${sampleMssv}: ${err.message}`,
      };
    }

    let textLen = 0;
    for (const b of rendered.contentBlocks) {
      if (b?.type === 'text') textLen += [...(b.value || '')].length;
      if (b?.type === 'code' && [...(b.value || '')].length > 4000) {
        return { ok: false, sampleMssv, error: `Đoạn code sau khi thay MSSV ${sampleMssv} vượt quá 4.000 ký tự.` };
      }
    }
    if (textLen < 1 || textLen > 2000) {
      return { ok: false, sampleMssv, error: `Đề bài sau khi thay MSSV ${sampleMssv} có độ dài không hợp lệ.` };
    }

    const seenMap = new Map();
    for (let idx = 0; idx < rendered.options.length; idx++) {
      const text = extractOptionText(rendered.options[idx]);
      const len = [...text].length;
      if (len < 1 || len > 500) {
        return {
          ok: false,
          sampleMssv,
          error: `Phương án ${OPTION_LABELS[idx] || idx + 1} sau khi thay MSSV ${sampleMssv} bị rỗng hoặc quá 500 ký tự.`,
        };
      }
      const norm = text.toLowerCase();
      if (seenMap.has(norm)) {
        const prevIdx = seenMap.get(norm);
        const l1 = OPTION_LABELS[prevIdx] || String(prevIdx + 1);
        const l2 = OPTION_LABELS[idx] || String(idx + 1);
        return {
          ok: false,
          sampleMssv,
          error: `Với MSSV ${sampleMssv}, phương án ${l1} và ${l2} bị trùng cùng giá trị "${text}". Hãy điều chỉnh công thức phương án nhiễu.`,
        };
      }
      seenMap.set(norm, idx);
    }

    if (rendered.explanation && [...rendered.explanation].length > 2000) {
      return { ok: false, sampleMssv, error: `Giải thích sau khi thay MSSV ${sampleMssv} vượt quá 2.000 ký tự.` };
    }
  }

  return { ok: true, spec, sampleCount: VALIDATION_SAMPLES.length };
}

module.exports = {
  ParamEngineError,
  BUILTIN_VARS,
  BUILTIN_FUNCS,
  extractMssvBuiltins,
  evaluateExpression,
  isParameterizedSpec,
  normalizeParamSpec,
  containsPlaceholder,
  renderParameterizedQuestion,
  validateParameterizedQuestion,
};

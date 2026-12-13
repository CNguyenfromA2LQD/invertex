import { EPS, dist, isZero } from './math.js';

// =========================================================================
// 2. POWER EXPRESSION PARSER (AB.AC, AB^2, -AB.AC, 2.5*AB.AC — ZERO EVAL)
// =========================================================================
export function parsePowerExpression(raw, pointLabelMap) {
  // pointLabelMap: Array of { label, id } sorted by label.length descending
  const s = (raw || '').trim();
  if (!s) return { ok: false, error: 'Hãy nhập giá trị hoặc biểu thức phương tích (vd: 4, AB.AC, AB^2)' };

  // Tokenize: distinguish decimal '.' (digit.digit) vs multiplication '.' (AB.AC, ).AC)
  const tokens = [];
  const depSet = new Set();
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Number literal (e.g., 4, 2.5, .5)
    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < s.length && /[0-9]/.test(s[i + 1]))) {
      let j = i;
      let hasDot = false;
      while (j < s.length && (/[0-9]/.test(s[j]) || (s[j] === '.' && !hasDot && j + 1 < s.length && /[0-9]/.test(s[j + 1])))) {
        if (s[j] === '.') hasDot = true;
        j++;
      }
      tokens.push({ type: 'num', value: parseFloat(s.slice(i, j)) });
      i = j;
      continue;
    }

    if (ch === '.' || ch === '*' || ch === '·' || ch === '×') {
      tokens.push({ type: 'op', value: '*' });
      i++; continue;
    }
    if (ch === '+' || ch === '-' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++; continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++; continue;
    }

    // Segment length identifier: try to match 2 existing point labels back-to-back (e.g. AB, A1B, M*N)
    let matchedSeg = null;
    for (const p1 of pointLabelMap) {
      if (!s.startsWith(p1.label, i)) continue;
      const after1 = i + p1.label.length;
      for (const p2 of pointLabelMap) {
        if (s.startsWith(p2.label, after1)) {
          matchedSeg = { p1: p1.id, p2: p2.id, len: p1.label.length + p2.label.length };
          break;
        }
      }
      if (matchedSeg) break;
    }

    if (matchedSeg) {
      depSet.add(matchedSeg.p1);
      depSet.add(matchedSeg.p2);
      tokens.push({ type: 'seg', p1: matchedSeg.p1, p2: matchedSeg.p2 });
      i += matchedSeg.len;
      continue;
    }

    // Unrecognized token -> report helpful error
    const badWord = s.slice(i).match(/^[A-Za-z0-9_'*]+/)?.[0] || ch;
    return {
      ok: false,
      error: `Không tìm thấy cặp điểm "${badWord}" trên bảng (hãy dựng các điểm trước hoặc kiểm tra chữ hoa/thường).`,
    };
  }

  // Recursive-descent parser: expr -> term (('+'|'-') term)*
  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      const right = parseTerm();
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      const right = parseUnary();
      left = { type: 'bin', op, left, right };
    }
    return left;
  }

  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+')) {
      const op = consume().value;
      const arg = parseUnary();
      return op === '-' ? { type: 'neg', arg } : arg;
    }
    return parsePower();
  }

  function parsePower() {
    let base = parsePrimary();
    if (peek() && peek().type === 'op' && peek().value === '^') {
      consume();
      const exp = parseUnary();
      base = { type: 'bin', op: '^', left: base, right: exp };
    }
    return base;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Biểu thức thiếu toán hạng');
    if (tok.type === 'num') { consume(); return { type: 'num', value: tok.value }; }
    if (tok.type === 'seg') { consume(); return { type: 'seg', p1: tok.p1, p2: tok.p2 }; }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseExpr();
      if (!peek() || peek().type !== 'paren' || peek().value !== ')') {
        throw new Error('Thiếu dấu đóng ngoặc ")"');
      }
      consume();
      return inner;
    }
    throw new Error(`Ký hiệu không hợp lệ "${tok.value}"`);
  }

  try {
    const ast = parseExpr();
    if (pos !== tokens.length) {
      return { ok: false, error: 'Cú pháp biểu thức chưa hợp lệ (thiếu phép toán giữa các số hạng).' };
    }
    return { ok: true, ast, depIds: Array.from(depSet) };
  } catch (err) {
    return { ok: false, error: err.message || 'Biểu thức không hợp lệ' };
  }
}

export function evalPowerAst(ast, getPointById) {
  if (!ast) return NaN;
  if (ast.type === 'num') return ast.value;
  if (ast.type === 'seg') {
    const p1 = getPointById(ast.p1);
    const p2 = getPointById(ast.p2);
    if (!p1 || !p2) return NaN;
    return dist(p1, p2);
  }
  if (ast.type === 'neg') return -evalPowerAst(ast.arg, getPointById);
  if (ast.type === 'bin') {
    const l = evalPowerAst(ast.left, getPointById);
    const r = evalPowerAst(ast.right, getPointById);
    if (ast.op === '+') return l + r;
    if (ast.op === '-') return l - r;
    if (ast.op === '*') return l * r;
    if (ast.op === '/') return isZero(r) ? NaN : l / r;
    if (ast.op === '^') return Math.pow(l, r);
  }
  return NaN;
}

// Bộ phân tích biểu thức GÓC hỗ trợ số đo độ và goc(A,B,C) (không dùng eval)
export function angleDegOfThreePoints(A, B, C) {
  const u1 = A.x - B.x, u2 = A.y - B.y;
  const v1 = C.x - B.x, v2 = C.y - B.y;
  const l1 = Math.hypot(u1, u2), l2 = Math.hypot(v1, v2);
  if (l1 < EPS || l2 < EPS) return NaN;
  const cosVal = Math.max(-1, Math.min(1, (u1 * v1 + u2 * v2) / (l1 * l2)));
  return (Math.acos(cosVal) * 180) / Math.PI;
}

export function resolvePointLabelId(tokenStr, pointLabelMap) {
  const clean = tokenStr.trim();
  for (const p of pointLabelMap) {
    if (p.label === clean) return p.id;
  }
  // Hỗ trợ viết gọn A1 khớp với A_{1}
  const m = clean.match(/^([A-Za-z])([0-9]+)$/);
  if (m) {
    const subForm = `${m[1]}_{${m[2]}}`;
    for (const p of pointLabelMap) {
      if (p.label === subForm) return p.id;
    }
  }
  return null;
}

export function parseAngleExpression(raw, pointLabelMap) {
  const s = (raw || '').trim();
  if (!s) return { ok: false, error: 'Hãy nhập góc quay (vd: 45, 90, goc(A,B,C))' };

  const tokens = [];
  const depSet = new Set();
  let i = 0;

  while (i < s.length) {
    const ch = s[i];
    if (/\s/.test(ch)) { i++; continue; }

    // Match goc(A,B,C) / góc(A,B,C) / angle(A,B,C)
    const rest = s.slice(i);
    const fnMatch = rest.match(/^(?:goc|góc|angle)\s*\(\s*([^,()]+)\s*,\s*([^,()]+)\s*,\s*([^,()]+)\s*\)/i);
    if (fnMatch) {
      const idA = resolvePointLabelId(fnMatch[1], pointLabelMap);
      const idB = resolvePointLabelId(fnMatch[2], pointLabelMap);
      const idC = resolvePointLabelId(fnMatch[3], pointLabelMap);
      if (!idA) return { ok: false, error: `Không tìm thấy điểm "${fnMatch[1].trim()}" trong goc(...)` };
      if (!idB) return { ok: false, error: `Không tìm thấy điểm "${fnMatch[2].trim()}" trong goc(...)` };
      if (!idC) return { ok: false, error: `Không tìm thấy điểm "${fnMatch[3].trim()}" trong goc(...)` };
      depSet.add(idA); depSet.add(idB); depSet.add(idC);
      tokens.push({ type: 'ang3', a: idA, b: idB, c: idC });
      i += fnMatch[0].length;
      continue;
    }

    if (/[0-9]/.test(ch) || (ch === '.' && i + 1 < s.length && /[0-9]/.test(s[i + 1]))) {
      let j = i;
      let hasDot = false;
      while (j < s.length && (/[0-9]/.test(s[j]) || (s[j] === '.' && !hasDot && j + 1 < s.length && /[0-9]/.test(s[j + 1])))) {
        if (s[j] === '.') hasDot = true;
        j++;
      }
      tokens.push({ type: 'num', value: parseFloat(s.slice(i, j)) });
      i = j;
      continue;
    }

    if (ch === '+' || ch === '-' || ch === '*' || ch === '/' || ch === '^') {
      tokens.push({ type: 'op', value: ch });
      i++; continue;
    }
    if (ch === '(' || ch === ')') {
      tokens.push({ type: 'paren', value: ch });
      i++; continue;
    }
    return { ok: false, error: `Ký hiệu góc không hợp lệ gần "${s.slice(i, i + 12)}". Dùng số độ hoặc goc(A,B,C).` };
  }

  let pos = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    while (peek() && peek().type === 'op' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      left = { type: 'bin', op, left, right: parseTerm() };
    }
    return left;
  }
  function parseTerm() {
    let left = parseUnary();
    while (peek() && peek().type === 'op' && (peek().value === '*' || peek().value === '/')) {
      const op = consume().value;
      left = { type: 'bin', op, left, right: parseUnary() };
    }
    return left;
  }
  function parseUnary() {
    if (peek() && peek().type === 'op' && (peek().value === '-' || peek().value === '+')) {
      const op = consume().value;
      const arg = parseUnary();
      return op === '-' ? { type: 'neg', arg } : arg;
    }
    return parsePrimary();
  }
  function parsePrimary() {
    const tok = peek();
    if (!tok) throw new Error('Biểu thức góc thiếu toán hạng');
    if (tok.type === 'num') { consume(); return { type: 'num', value: tok.value }; }
    if (tok.type === 'ang3') { consume(); return tok; }
    if (tok.type === 'paren' && tok.value === '(') {
      consume();
      const inner = parseExpr();
      if (!peek() || peek().type !== 'paren' || peek().value !== ')') throw new Error('Thiếu dấu ")"');
      consume();
      return inner;
    }
    throw new Error(`Ký hiệu không hợp lệ "${tok.value}"`);
  }

  try {
    const ast = parseExpr();
    if (pos !== tokens.length) return { ok: false, error: 'Cú pháp biểu thức góc chưa hợp lệ.' };
    return { ok: true, ast, depIds: Array.from(depSet) };
  } catch (err) {
    return { ok: false, error: err.message || 'Biểu thức góc không hợp lệ' };
  }
}

export function evalAngleAstDeg(ast, getPointById) {
  if (!ast) return NaN;
  if (ast.type === 'num') return ast.value;
  if (ast.type === 'ang3') {
    const A = getPointById(ast.a), B = getPointById(ast.b), C = getPointById(ast.c);
    if (!A || !B || !C) return NaN;
    return angleDegOfThreePoints(A, B, C);
  }
  if (ast.type === 'neg') return -evalAngleAstDeg(ast.arg, getPointById);
  if (ast.type === 'bin') {
    const l = evalAngleAstDeg(ast.left, getPointById);
    const r = evalAngleAstDeg(ast.right, getPointById);
    if (ast.op === '+') return l + r;
    if (ast.op === '-') return l - r;
    if (ast.op === '*') return l * r;
    if (ast.op === '/') return isZero(r) ? NaN : l / r;
  }
  return NaN;
}


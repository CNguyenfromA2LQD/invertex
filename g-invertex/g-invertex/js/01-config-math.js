'use strict';


// =========================================================================
// 0. CẤU HÌNH GOOGLE DRIVE SYNC (v9)
// Dán OAuth 2.0 Client ID của bạn từ Google Cloud Console vào dòng dưới đây
// khi triển khai lên Vercel / Firebase Hosting:
// =========================================================================
const DEFAULT_GOOGLE_CLIENT_ID = "85277612803-74igjl243hu52vmv6ba79uhd39hmat0b.apps.googleusercontent.com";
const GOOGLE_DRIVE_SCOPES = "https://www.googleapis.com/auth/drive.file https://www.googleapis.com/auth/drive.appdata openid email profile";
const DRIVE_FOLDER_NAME = "G-InverTeX";

// =========================================================================
// 1. PURE MATH KERNEL (EPS = 1e-9, Generalized Circle, Full Olympiad Suite)
// =========================================================================
const EPS = 1e-9;
const EPS_SQ = EPS * EPS;
const isZero = (v, eps = EPS) => Math.abs(v) < eps;
const isFinitePt = (p) => p && Number.isFinite(p.x) && Number.isFinite(p.y);
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

const ok = (value, extra = {}) => ({ defined: true, value, ...extra });
const undef = (reason) => ({ defined: false, reason });

function lineFromTwoPoints(p1, p2) {
  if (!isFinitePt(p1) || !isFinitePt(p2)) return undef('invalid');
  const dx = p2.x - p1.x;
  const dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy);
  if (len < EPS) return undef('points_coincident');
  const a = -dy / len;
  const b = dx / len;
  const c = -(a * p1.x + b * p1.y);
  return ok({ kind: 'line', a, b, c });
}

function circleFromCenterPoint(center, edgePt) {
  if (!isFinitePt(center) || !isFinitePt(edgePt)) return undef('invalid');
  const r = dist(center, edgePt);
  if (r < EPS) return undef('degenerate_radius');
  return ok({ kind: 'circle', center, radius: r });
}

function circleFromDiameter(A, B) {
  if (!isFinitePt(A) || !isFinitePt(B)) return undef('invalid');
  const r = dist(A, B) * 0.5;
  if (r < EPS) return undef('degenerate_radius');
  return ok({ kind: 'circle', center: { x: (A.x + B.x) * 0.5, y: (A.y + B.y) * 0.5 }, radius: r });
}

function asLine(shape) {
  if (!shape) return undef('not_line');
  if (shape.kind === 'line') return ok(shape);
  if (shape.kind === 'segment') return lineFromTwoPoints(shape.p1, shape.p2);
  if (shape.kind === 'ray') return lineFromTwoPoints(shape.origin, shape.through);
  return undef('not_line');
}

function toGeneralizedCircle(shape, origin) {
  if (shape.kind === 'line') {
    return {
      A: 0,
      B: shape.a,
      C: shape.b,
      D: shape.a * origin.x + shape.b * origin.y + shape.c,
    };
  }
  const cu = shape.center.x - origin.x;
  const cv = shape.center.y - origin.y;
  return {
    A: 1,
    B: -2 * cu,
    C: -2 * cv,
    D: cu * cu + cv * cv - shape.radius * shape.radius,
  };
}

function fromGeneralizedCircle(gc, origin) {
  const { A, B, C, D } = gc;
  if (!Number.isFinite(A) || !Number.isFinite(B) || !Number.isFinite(C) || !Number.isFinite(D)) {
    return undef('invalid');
  }
  if (isZero(A)) {
    const norm = Math.hypot(B, C);
    if (norm < EPS) return undef('degenerate_gc');
    const a = B / norm;
    const b = C / norm;
    const cLocal = D / norm;
    return ok({ kind: 'line', a, b, c: cLocal - a * origin.x - b * origin.y });
  }
  const inv2A = 1 / (2 * A);
  const cu = -B * inv2A;
  const cv = -C * inv2A;
  const rSq = (B * B + C * C - 4 * A * D) / (4 * A * A);
  if (rSq < EPS_SQ) return undef('degenerate_gc');
  return ok({
    kind: 'circle',
    center: { x: cu + origin.x, y: cv + origin.y },
    radius: Math.sqrt(rSq),
  });
}

// --- Biến hình Olympiad ---
function homothetyPoint(p, O, k) {
  if (!isFinitePt(p) || !isFinitePt(O) || !Number.isFinite(k)) return undef('invalid');
  return ok({ kind: 'point', x: O.x + k * (p.x - O.x), y: O.y + k * (p.y - O.y) });
}

function homothetyShape(shape, O, k) {
  if (!isFinitePt(O) || !Number.isFinite(k)) return undef('invalid');
  if (shape.kind === 'point') return homothetyPoint(shape, O, k);
  if (isZero(k)) return undef('homothety_ratio_zero');
  if (shape.kind === 'line') {
    const sd = shape.a * O.x + shape.b * O.y + shape.c;
    return ok({ kind: 'line', a: shape.a, b: shape.b, c: k * sd - shape.a * O.x - shape.b * O.y });
  }
  if (shape.kind === 'segment') {
    const p1 = homothetyPoint(shape.p1, O, k);
    const p2 = homothetyPoint(shape.p2, O, k);
    if (!p1.defined || !p2.defined) return undef('invalid');
    return ok({ kind: 'segment', p1: p1.value, p2: p2.value });
  }
  if (shape.kind === 'ray') {
    const p1 = homothetyPoint(shape.origin, O, k);
    const p2 = homothetyPoint(shape.through, O, k);
    if (!p1.defined || !p2.defined) return undef('invalid');
    return ok({ kind: 'ray', origin: p1.value, through: p2.value });
  }
  if (shape.kind === 'circle') {
    const nr = Math.abs(k) * shape.radius;
    if (nr < EPS) return undef('degenerate_radius');
    const nc = homothetyPoint(shape.center, O, k);
    if (!nc.defined) return nc;
    return ok({ kind: 'circle', center: nc.value, radius: nr });
  }
  return undef('unsupported');
}

function spiralPoint(p, O, k, angleRad) {
  if (!isFinitePt(p) || !isFinitePt(O) || !Number.isFinite(k) || !Number.isFinite(angleRad)) {
    return undef('invalid');
  }
  const dx = p.x - O.x, dy = p.y - O.y;
  const c = Math.cos(angleRad), s = Math.sin(angleRad);
  return ok({
    kind: 'point',
    x: O.x + k * (dx * c - dy * s),
    y: O.y + k * (dx * s + dy * c),
  });
}

function spiralShape(shape, O, k, angleRad) {
  if (shape.kind === 'point') return spiralPoint(shape, O, k, angleRad);
  if (isZero(k)) return undef('homothety_ratio_zero');
  if (shape.kind === 'segment') {
    const p1 = spiralPoint(shape.p1, O, k, angleRad);
    const p2 = spiralPoint(shape.p2, O, k, angleRad);
    if (!p1.defined || !p2.defined) return undef('invalid');
    return ok({ kind: 'segment', p1: p1.value, p2: p2.value });
  }
  if (shape.kind === 'ray') {
    const p1 = spiralPoint(shape.origin, O, k, angleRad);
    const p2 = spiralPoint(shape.through, O, k, angleRad);
    if (!p1.defined || !p2.defined) return undef('invalid');
    return ok({ kind: 'ray', origin: p1.value, through: p2.value });
  }
  if (shape.kind === 'circle') {
    const nc = spiralPoint(shape.center, O, k, angleRad);
    const nr = Math.abs(k) * shape.radius;
    if (!nc.defined || nr < EPS) return undef('degenerate_radius');
    return ok({ kind: 'circle', center: nc.value, radius: nr });
  }
  if (shape.kind === 'line') {
    const p0 = Math.abs(shape.b) > Math.abs(shape.a)
      ? { x: 0, y: -shape.c / shape.b }
      : { x: -shape.c / shape.a, y: 0 };
    const p1 = { x: p0.x - shape.b, y: p0.y + shape.a };
    const q0 = spiralPoint(p0, O, k, angleRad);
    const q1 = spiralPoint(p1, O, k, angleRad);
    if (!q0.defined || !q1.defined) return undef('invalid');
    return lineFromTwoPoints(q0.value, q1.value);
  }
  return undef('unsupported');
}

function reflectPointAcrossLine(p, line) {
  const sd = line.a * p.x + line.b * p.y + line.c;
  return ok({ kind: 'point', x: p.x - 2 * line.a * sd, y: p.y - 2 * line.b * sd });
}

function reflectShapeAcrossLine(shape, line) {
  if (shape.kind === 'point') return reflectPointAcrossLine(shape, line);
  if (shape.kind === 'segment') {
    const p1 = reflectPointAcrossLine(shape.p1, line);
    const p2 = reflectPointAcrossLine(shape.p2, line);
    return ok({ kind: 'segment', p1: p1.value, p2: p2.value });
  }
  if (shape.kind === 'ray') {
    const p1 = reflectPointAcrossLine(shape.origin, line);
    const p2 = reflectPointAcrossLine(shape.through, line);
    return ok({ kind: 'ray', origin: p1.value, through: p2.value });
  }
  if (shape.kind === 'circle') {
    const nc = reflectPointAcrossLine(shape.center, line);
    return ok({ kind: 'circle', center: nc.value, radius: shape.radius });
  }
  if (shape.kind === 'line') {
    const p0 = Math.abs(shape.b) > Math.abs(shape.a)
      ? { x: 0, y: -shape.c / shape.b }
      : { x: -shape.c / shape.a, y: 0 };
    const p1 = { x: p0.x - shape.b, y: p0.y + shape.a };
    const q0 = reflectPointAcrossLine(p0, line);
    const q1 = reflectPointAcrossLine(p1, line);
    return lineFromTwoPoints(q0.value, q1.value);
  }
  return undef('unsupported');
}

// Kiểm tra đường thẳng có đi qua tâm O không
function isLineThroughPoint(shape, O) {
  const lRes = asLine(shape);
  if (!lRes.defined) return false;
  const l = lRes.value;
  return Math.abs(l.a * O.x + l.b * O.y + l.c) < EPS;
}

// Kiểm tra đường thẳng có bất biến qua S_d ∘ I(O, k) không (đi qua O và trùng hoặc vuông góc trục d)
function isLineInvariantUnderSymInversion(shape, O, axisLine) {
  const lRes = asLine(shape);
  if (!lRes.defined) return false;
  const l = lRes.value;
  if (Math.abs(l.a * O.x + l.b * O.y + l.c) >= EPS) return false;
  const cross = Math.abs(l.a * axisLine.b - l.b * axisLine.a);
  const dot = Math.abs(l.a * axisLine.a + l.b * axisLine.b);
  return cross < EPS || dot < EPS;
}

// Phép nghịch đảo I(O, power) — hỗ trợ power dương hoặc âm
function invertPointPower(p, O, power) {
  if (!Number.isFinite(power) || isZero(power)) return undef('inversion_power_zero');
  const dx = p.x - O.x;
  const dy = p.y - O.y;
  const dSq = dx * dx + dy * dy;
  if (dSq < EPS_SQ) return undef('point_at_center');
  const s = power / dSq;
  return ok({ kind: 'point', x: O.x + dx * s, y: O.y + dy * s });
}

function invertShapePower(shape, O, power) {
  if (!Number.isFinite(power) || isZero(power)) return undef('inversion_power_zero');
  if (shape.kind === 'point') return invertPointPower(shape, O, power);
  let target = shape;
  let isLinear = false;
  if (shape.kind === 'line' || shape.kind === 'segment' || shape.kind === 'ray') {
    const lr = asLine(shape);
    if (!lr.defined) return lr;
    target = lr.value;
    isLinear = true;
  }
  const gc = toGeneralizedCircle(target, O);
  if (isLinear && isZero(gc.D)) {
    // Đường thẳng qua tâm O -> bất biến, đánh dấu skipRender để tối ưu không vẽ chồng
    return ok(target, { skipRender: true });
  }
  return fromGeneralizedCircle({ A: gc.D, B: power * gc.B, C: power * gc.C, D: power * power * gc.A }, O);
}

// Phép Tịnh tiến O(n) trực tiếp (không dùng ma trận, bất biến mảng gốc)
function translatePoints(points, vector) {
  if (!Array.isArray(points)) {
    throw new TypeError('Input "points" phải là một mảng các điểm { x, y }.');
  }
  if (!vector || !Number.isFinite(vector.dx) || !Number.isFinite(vector.dy)) {
    throw new TypeError('Vectơ tịnh tiến phải có dx, dy là các số hữu hạn.');
  }
  const n = points.length;
  const dx = vector.dx;
  const dy = vector.dy;
  const result = new Array(n);
  if (dx === 0 && dy === 0) {
    for (let i = 0; i < n; i++) {
      const p = points[i];
      if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
        throw new TypeError(`Điểm tại chỉ số ${i} có tọa độ không hợp lệ.`);
      }
      result[i] = { x: p.x + 0, y: p.y + 0 };
    }
    return result;
  }
  for (let i = 0; i < n; i++) {
    const p = points[i];
    if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.y)) {
      throw new TypeError(`Điểm tại chỉ số ${i} có tọa độ không hợp lệ.`);
    }
    result[i] = { x: (p.x + dx) + 0, y: (p.y + dy) + 0 };
  }
  return result;
}

function translateShape(shape, dx, dy) {
  if (!shape || !Number.isFinite(dx) || !Number.isFinite(dy)) return undef('invalid_translation');
  const vec = { dx, dy };
  if (shape.kind === 'point') {
    const [p] = translatePoints([shape], vec);
    return ok({ kind: 'point', x: p.x, y: p.y });
  }
  if (shape.kind === 'segment') {
    const [p1, p2] = translatePoints([shape.p1, shape.p2], vec);
    return ok({ kind: 'segment', p1, p2 });
  }
  if (shape.kind === 'ray') {
    const [p1, p2] = translatePoints([shape.p1, shape.p2], vec);
    return ok({ kind: 'ray', p1, p2 });
  }
  if (shape.kind === 'line') {
    return ok({ kind: 'line', a: shape.a, b: shape.b, c: shape.c - (shape.a * dx + shape.b * dy) });
  }
  if (shape.kind === 'circle') {
    const [center] = translatePoints([shape.center], vec);
    return ok({ kind: 'circle', center, radius: shape.radius });
  }
  return undef('unsupported_shape');
}

// Phép Nghịch đảo đối xứng S_d ∘ I(O, power)
function symInversionShapePower(shape, O, power, axisLine) {
  if (!Number.isFinite(power) || isZero(power)) return undef('inversion_power_zero');
  if ((shape.kind === 'line' || shape.kind === 'segment' || shape.kind === 'ray') &&
      isLineInvariantUnderSymInversion(shape, O, axisLine)) {
    const lr = asLine(shape);
    return lr.defined ? ok(lr.value, { skipRender: true }) : lr;
  }
  const invRes = invertShapePower(shape, O, power);
  if (!invRes.defined) return invRes;
  return reflectShapeAcrossLine(invRes.value, axisLine);
}

// --- Tam giác & Đường tròn kinh điển ---
function circumcircleOf(A, B, C) {
  const d = 2 * (A.x * (B.y - C.y) + B.x * (C.y - A.y) + C.x * (A.y - B.y));
  if (isZero(d)) return undef('collinear');
  const a2 = A.x * A.x + A.y * A.y;
  const b2 = B.x * B.x + B.y * B.y;
  const c2 = C.x * C.x + C.y * C.y;
  const ux = (a2 * (B.y - C.y) + b2 * (C.y - A.y) + c2 * (A.y - B.y)) / d;
  const uy = (a2 * (C.x - B.x) + b2 * (A.x - C.x) + c2 * (B.x - A.x)) / d;
  const center = { x: ux, y: uy };
  const radius = dist(center, A);
  if (radius < EPS) return undef('degenerate_radius');
  return ok({ kind: 'circle', center, radius });
}

function incircleOf(A, B, C) {
  const a = dist(B, C), b = dist(C, A), c = dist(A, B);
  const p = a + b + c;
  const area2 = Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x));
  if (p < EPS || area2 < EPS) return undef('collinear');
  return ok({
    kind: 'circle',
    center: { x: (a * A.x + b * B.x + c * C.x) / p, y: (a * A.y + b * B.y + c * C.y) / p },
    radius: area2 / p,
  });
}

function excircleOf(A, B, C) {
  const a = dist(B, C), b = dist(C, A), c = dist(A, B);
  const denom = -a + b + c;
  const area2 = Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x));
  if (denom < EPS || area2 < EPS) return undef('collinear');
  return ok({
    kind: 'circle',
    center: { x: (-a * A.x + b * B.x + c * C.x) / denom, y: (-a * A.y + b * B.y + c * C.y) / denom },
    radius: area2 / denom,
  });
}

function mixtilinearIncircleOf(A, B, C) {
  // Dựng đường tròn Mixtilinear nội tiếp góc A theo phép dựng tổng hợp:
  // 1. I = tâm nội tiếp, (O) = đường tròn ngoại tiếp ABC
  // 2. Đường qua I ⊥ AI cắt AB, AC tại X, Y
  // 3. BI, CI cắt (O) tại U, V (khác B, C)
  // 4. M = UY ∩ VX -> Đường tròn Mixtilinear là đường tròn ngoại tiếp (M, X, Y)
  const inc = incircleOf(A, B, C);
  const cc = circumcircleOf(A, B, C);
  if (!inc.defined || !cc.defined) return undef('collinear');
  const I = inc.value.center;

  const lAI = lineFromTwoPoints(A, I);
  const lAB = lineFromTwoPoints(A, B);
  const lAC = lineFromTwoPoints(A, C);
  if (!lAI.defined || !lAB.defined || !lAC.defined) return undef('collinear');

  const lPerp = perpendicularLine(I, lAI.value);
  if (!lPerp.defined) return undef('degenerate');
  const ptsX = intersectShapes(lPerp.value, lAB.value);
  const ptsY = intersectShapes(lPerp.value, lAC.value);
  if (!ptsX.length || !ptsY.length) return undef('degenerate');
  const X = ptsX[0], Y = ptsY[0];

  const lBI = lineFromTwoPoints(B, I);
  const lCI = lineFromTwoPoints(C, I);
  if (!lBI.defined || !lCI.defined) return undef('degenerate');

  const ptsU = intersectShapes(lBI.value, cc.value);
  const ptsV = intersectShapes(lCI.value, cc.value);
  if (ptsU.length < 2 || ptsV.length < 2) return undef('degenerate');
  const U = dist(ptsU[0], B) >= dist(ptsU[1], B) ? ptsU[0] : ptsU[1];
  const V = dist(ptsV[0], C) >= dist(ptsV[1], C) ? ptsV[0] : ptsV[1];

  const lUY = lineFromTwoPoints(U, Y);
  const lVX = lineFromTwoPoints(V, X);
  if (!lUY.defined || !lVX.defined) return undef('degenerate');
  const ptsM = intersectShapes(lUY.value, lVX.value);
  if (!ptsM.length) return undef('degenerate');
  const M = ptsM[0];

  const res = circumcircleOf(M, X, Y);
  if (!res.defined) return res;
  return ok(res.value, { aux: { I, X, Y, U, V, M } });
}

// --- v15.4: Mixtilinear ngoài, Điểm Feuerbach, Đường tròn Apollonius ---
function triangleMetrics(A, B, C) {
  const a = dist(B, C), b = dist(C, A), c = dist(A, B);
  const area2 = Math.abs((B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x));
  const per = a + b + c;
  // Tam giác suy biến (3 điểm thẳng hàng hoặc trùng nhau): so với cỡ tam giác để không phụ thuộc zoom
  if (!(per > EPS) || area2 < 1e-9 * per * per) return null;
  return { a, b, c, s: per / 2, S: area2 / 2, per };
}

function mixtilinearExcircleOf(A, B, C) {
  // Mixtilinear ngoài góc A: tiếp xúc tia AB, AC và tiếp xúc ngoài với (O)
  if (!isFinitePt(A) || !isFinitePt(B) || !isFinitePt(C)) return undef('invalid');
  const m = triangleMetrics(A, B, C);
  if (!m) return undef('collinear');
  const { a, b, c, s, S } = m;
  const denom = -a + b + c;
  if (!(denom > EPS) || !(s - a > EPS)) return undef('degenerate');
  const ra = S / (s - a);
  const Ia = { x: (-a * A.x + b * B.x + c * C.x) / denom, y: (-a * A.y + b * B.y + c * C.y) / denom };
  const cos2 = (s * (s - a)) / (b * c);
  if (!(cos2 > EPS)) return undef('degenerate');
  const rExt = ra / cos2;
  const O = { x: A.x + (Ia.x - A.x) / cos2, y: A.y + (Ia.y - A.y) / cos2 };
  if (!isFinitePt(O) || !Number.isFinite(rExt) || rExt < EPS) return undef('degenerate');
  return ok({ kind: 'circle', center: O, radius: rExt });
}

function feuerbachPointOf(A, B, C) {
  // Tiếp điểm của đường tròn nội tiếp (I) và đường tròn Euler (N) — tọa độ tỉ cự
  if (!isFinitePt(A) || !isFinitePt(B) || !isFinitePt(C)) return undef('invalid');
  const m = triangleMetrics(A, B, C);
  if (!m) return undef('collinear');
  const { a, b, c } = m;
  const wA = (b - c) * (b - c) * (b + c - a);
  const wB = (c - a) * (c - a) * (c + a - b);
  const wC = (a - b) * (a - b) * (a + b - c);
  const sum = wA + wB + wC;
  // Tam giác đều: (I) trùng (N) → mọi điểm đều là tiếp điểm → không xác định
  if (!(sum > 1e-12 * m.per * m.per * m.per)) return undef('equilateral');
  const P = { kind: 'point', x: (wA * A.x + wB * B.x + wC * C.x) / sum, y: (wA * A.y + wB * B.y + wC * C.y) / sum };
  return isFinitePt(P) ? ok(P) : undef('invalid');
}

function apolloniusCircleOf(A, B, C) {
  // Đường tròn A-Apollonius: đường kính DD' (chân phân giác trong & ngoài góc A trên BC)
  if (!isFinitePt(A) || !isFinitePt(B) || !isFinitePt(C)) return undef('invalid');
  const m = triangleMetrics(A, B, C);
  if (!m) return undef('collinear');
  const { b, c } = m;
  if (Math.abs(b - c) <= 1e-7 * (b + c)) {
    // Cân tại A: suy biến thành đường trung trực của BC
    return perpBisectorOf(B, C);
  }
  const D = { x: (b * B.x + c * C.x) / (b + c), y: (b * B.y + c * C.y) / (b + c) };
  const D2 = { x: (b * B.x - c * C.x) / (b - c), y: (b * B.y - c * C.y) / (b - c) };
  const r = dist(D, D2) / 2;
  if (!isFinitePt(D2) || !(r > EPS)) return undef('degenerate');
  return ok({ kind: 'circle', center: { x: (D.x + D2.x) / 2, y: (D.y + D2.y) / 2 }, radius: r });
}

function orthocenterOf(A, B, C) {
  const cc = circumcircleOf(A, B, C);
  if (!cc.defined) return undef('collinear');
  const O = cc.value.center;
  return ok({
    kind: 'point',
    x: A.x + B.x + C.x - 2 * O.x,
    y: A.y + B.y + C.y - 2 * O.y,
  });
}

function eulerCircleOf(A, B, C) {
  const cc = circumcircleOf(A, B, C);
  const H = orthocenterOf(A, B, C);
  if (!cc.defined || !H.defined) return undef('collinear');
  const O = cc.value.center;
  return ok({
    kind: 'circle',
    center: { x: (O.x + H.value.x) * 0.5, y: (O.y + H.value.y) * 0.5 },
    radius: cc.value.radius * 0.5,
  });
}

function centroidOf(A, B, C) {
  return ok({ kind: 'point', x: (A.x + B.x + C.x) / 3, y: (A.y + B.y + C.y) / 3 });
}

function lemoinePointOf(A, B, C) {
  const a2 = (B.x - C.x) ** 2 + (B.y - C.y) ** 2;
  const b2 = (C.x - A.x) ** 2 + (C.y - A.y) ** 2;
  const c2 = (A.x - B.x) ** 2 + (A.y - B.y) ** 2;
  const sum = a2 + b2 + c2;
  if (sum < EPS) return undef('degenerate');
  return ok({
    kind: 'point',
    x: (a2 * A.x + b2 * B.x + c2 * C.x) / sum,
    y: (a2 * A.y + b2 * B.y + c2 * C.y) / sum,
  });
}

// --- Dựng hình đường thẳng & Xạ ảnh Olympiad ---
function perpendicularLine(P, line) {
  const a = -line.b, b = line.a;
  return ok({ kind: 'line', a, b, c: -(a * P.x + b * P.y) });
}

function footOfPerpendicular(P, line) {
  const sd = line.a * P.x + line.b * P.y + line.c;
  return ok({ kind: 'point', x: P.x - line.a * sd, y: P.y - line.b * sd });
}

function parallelLine(P, line) {
  return ok({ kind: 'line', a: line.a, b: line.b, c: -(line.a * P.x + line.b * P.y) });
}

function perpBisectorOf(A, B) {
  const lRes = lineFromTwoPoints(A, B);
  if (!lRes.defined) return lRes;
  const M = { x: (A.x + B.x) * 0.5, y: (A.y + B.y) * 0.5 };
  return perpendicularLine(M, lRes.value);
}

function angleBisectorOf(A, B, C) {
  const v1x = A.x - B.x, v1y = A.y - B.y;
  const v2x = C.x - B.x, v2y = C.y - B.y;
  const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
  if (l1 < EPS || l2 < EPS) return undef('points_coincident');
  const bx = v1x / l1 + v2x / l2;
  const by = v1y / l1 + v2y / l2;
  if (Math.hypot(bx, by) < EPS) {
    const lAB = lineFromTwoPoints(A, B);
    return lAB.defined ? perpendicularLine(B, lAB.value) : undef('collinear');
  }
  return lineFromTwoPoints(B, { x: B.x + bx, y: B.y + by });
}

function extAngleBisectorOf(A, B, C) {
  const inBis = angleBisectorOf(A, B, C);
  if (!inBis.defined) return inBis;
  return perpendicularLine(B, inBis.value);
}

function symmedianOf(A, B, C) {
  const bis = angleBisectorOf(B, A, C);
  if (!bis.defined) return bis;
  const M = { x: (B.x + C.x) * 0.5, y: (B.y + C.y) * 0.5 };
  const Mref = reflectPointAcrossLine(M, bis.value);
  return lineFromTwoPoints(A, Mref.value);
}

function isogonalConjugateOf(P, A, B, C) {
  const det = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
  if (isZero(det)) return undef('collinear');
  const u = ((B.x - P.x) * (C.y - P.y) - (B.y - P.y) * (C.x - P.x)) / det;
  const v = ((C.x - P.x) * (A.y - P.y) - (C.y - P.y) * (A.x - P.x)) / det;
  const w = 1 - u - v;
  if (isZero(u) || isZero(v) || isZero(w)) return undef('on_sideline');
  const a2 = (B.x - C.x) ** 2 + (B.y - C.y) ** 2;
  const b2 = (C.x - A.x) ** 2 + (C.y - A.y) ** 2;
  const c2 = (A.x - B.x) ** 2 + (A.y - B.y) ** 2;
  const u2 = a2 / u, v2 = b2 / v, w2 = c2 / w;
  const sum = u2 + v2 + w2;
  if (isZero(sum)) return undef('on_circumcircle');
  return ok({
    kind: 'point',
    x: (u2 * A.x + v2 * B.x + w2 * C.x) / sum,
    y: (u2 * A.y + v2 * B.y + w2 * C.y) / sum,
  });
}

function isotomicConjugateOf(P, A, B, C) {
  const det = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x);
  if (isZero(det)) return undef('collinear');
  const u = ((B.x - P.x) * (C.y - P.y) - (B.y - P.y) * (C.x - P.x)) / det;
  const v = ((C.x - P.x) * (A.y - P.y) - (C.y - P.y) * (A.x - P.x)) / det;
  const w = 1 - u - v;
  if (isZero(u) || isZero(v) || isZero(w)) return undef('on_sideline');
  const u2 = 1 / u, v2 = 1 / v, w2 = 1 / w;
  const sum = u2 + v2 + w2;
  if (isZero(sum)) return undef('at_infinity');
  return ok({
    kind: 'point',
    x: (u2 * A.x + v2 * B.x + w2 * C.x) / sum,
    y: (u2 * A.y + v2 * B.y + w2 * C.y) / sum,
  });
}

function harmonicConjugateOf(A, B, C) {
  // Chiếu C lên đường thẳng AB thành C', dựng D sao cho (A, B; C', D) = -1
  const dx = B.x - A.x, dy = B.y - A.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < EPS_SQ) return undef('points_coincident');
  const t = ((C.x - A.x) * dx + (C.y - A.y) * dy) / l2;
  // C' = (1 - t)A + tB. (A,B;C',D) = -1 => tD = t / (2*t - 1)
  const denom = 2 * t - 1;
  if (isZero(denom)) return undef('harmonic_at_infinity');
  const tD = t / denom;
  return ok({ kind: 'point', x: A.x + tD * dx, y: A.y + tD * dy });
}

function simsonLineOf(P, A, B, C) {
  const lBC = lineFromTwoPoints(B, C);
  const lCA = lineFromTwoPoints(C, A);
  if (!lBC.defined || !lCA.defined) return undef('collinear');
  const f1 = footOfPerpendicular(P, lBC.value).value;
  const f2 = footOfPerpendicular(P, lCA.value).value;
  return lineFromTwoPoints(f1, f2);
}

function tangentLinesFromPoint(P, circle) {
  const dx = P.x - circle.center.x;
  const dy = P.y - circle.center.y;
  const dSq = dx * dx + dy * dy;
  const r = circle.radius;
  if (dSq < r * r - EPS) return [];
  const d = Math.sqrt(dSq);
  if (Math.abs(d - r) <= EPS) {
    const radLine = lineFromTwoPoints(circle.center, P);
    return radLine.defined ? [perpendicularLine(P, radLine.value).value] : [];
  }
  const baseAngle = Math.atan2(dy, dx);
  const alpha = Math.acos(Math.max(-1, Math.min(1, r / d)));
  const t1 = {
    x: circle.center.x + r * Math.cos(baseAngle + alpha),
    y: circle.center.y + r * Math.sin(baseAngle + alpha),
  };
  const t2 = {
    x: circle.center.x + r * Math.cos(baseAngle - alpha),
    y: circle.center.y + r * Math.sin(baseAngle - alpha),
  };
  const out = [];
  const l1 = lineFromTwoPoints(P, t1);
  const l2 = lineFromTwoPoints(P, t2);
  if (l1.defined) out.push(l1.value);
  if (l2.defined) out.push(l2.value);
  return out;
}

function commonTangentsOf(c1, c2) {
  // Trả về tối đa 4 tiếp tuyến chung (2 ngoài + 2 trong) dạng { kind:'line', a, b, c }
  const dx = c2.center.x - c1.center.x;
  const dy = c2.center.y - c1.center.y;
  const d2 = dx * dx + dy * dy;
  const d = Math.sqrt(d2);
  if (d < EPS) return [];
  const ux = dx / d, uy = dy / d;
  const out = [];

  for (const sign of [1, -1]) {
    // sign = 1 -> tiếp tuyến chung ngoài (r1 - r2); sign = -1 -> chung trong (r1 + r2)
    const rDiff = c1.radius - sign * c2.radius;
    const cosA = rDiff / d;
    if (Math.abs(cosA) > 1 + EPS) continue;
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    for (const k of [1, -1]) {
      const nx = ux * cosA - uy * (k * sinA);
      const ny = uy * cosA + ux * (k * sinA);
      // Đường thẳng nx*(x - x1) + ny*(y - y1) = r1
      const c = -(nx * c1.center.x + ny * c1.center.y + c1.radius);
      out.push({ kind: 'line', a: nx, b: ny, c });
      if (sinA < EPS) break; // Tiếp xúc -> chỉ 1 tiếp tuyến chung tại tiếp điểm
    }
  }
  return out;
}

function homothetyCentersOf(c1, c2) {
  const res = [];
  const r1 = c1.radius, r2 = c2.radius;
  // Tâm ngoài (khi r1 != r2)
  if (!isZero(r1 - r2)) {
    res.push({
      kind: 'point',
      x: (r1 * c2.center.x - r2 * c1.center.x) / (r1 - r2),
      y: (r1 * c2.center.y - r2 * c1.center.y) / (r1 - r2),
    });
  } else {
    res.push(null);
  }
  // Tâm trong (luôn tồn tại khi r1 + r2 > 0)
  res.push({
    kind: 'point',
    x: (r1 * c2.center.x + r2 * c1.center.x) / (r1 + r2),
    y: (r1 * c2.center.y + r2 * c1.center.y) / (r1 + r2),
  });
  return res;
}

function miquelSpiralCenterOf(A, B, C, D) {
  // Tâm vị tự quay Z biến A -> C và B -> D: Z = (A*D - B*C) / ((A - B) - (C - D)) trong C
  const cMul = (p, q) => ({ x: p.x * q.x - p.y * q.y, y: p.x * q.y + p.y * q.x });
  const ad = cMul(A, D), bc = cMul(B, C);
  const numX = ad.x - bc.x, numY = ad.y - bc.y;
  const denX = (A.x - B.x) - (C.x - D.x);
  const denY = (A.y - B.y) - (C.y - D.y);
  const den2 = denX * denX + denY * denY;
  if (den2 < EPS_SQ) return undef('parallel_translation');
  return ok({
    kind: 'point',
    x: (numX * denX + numY * denY) / den2,
    y: (numY * denX - numX * denY) / den2,
  });
}

function radicalAxisOf(c1, c2) {
  const dx = c2.center.x - c1.center.x;
  const dy = c2.center.y - c1.center.y;
  const d = Math.hypot(dx, dy);
  if (d < EPS) return undef('concentric');
  const A = 2 * dx;
  const B = 2 * dy;
  const C =
    c1.center.x * c1.center.x + c1.center.y * c1.center.y - c1.radius * c1.radius -
    (c2.center.x * c2.center.x + c2.center.y * c2.center.y - c2.radius * c2.radius);
  const norm = Math.hypot(A, B);
  return ok({ kind: 'line', a: A / norm, b: B / norm, c: C / norm });
}

function radicalCenterOf(c1, c2, c3) {
  const r12 = radicalAxisOf(c1, c2);
  const r23 = radicalAxisOf(c2, c3);
  if (!r12.defined || !r23.defined) return undef('concentric');
  const pts = intersectShapes(r12.value, r23.value);
  return pts.length ? ok(pts[0]) : undef('coaxial');
}

function polarLineOf(P, circle) {
  const dx = P.x - circle.center.x;
  const dy = P.y - circle.center.y;
  const norm = Math.hypot(dx, dy);
  if (norm < EPS) return undef('point_at_center');
  const a = dx / norm;
  const b = dy / norm;
  const c = -(dx * circle.center.x + dy * circle.center.y + circle.radius * circle.radius) / norm;
  return ok({ kind: 'line', a, b, c });
}

function poleOfLine(line, circle) {
  // H = hình chiếu của O lên d -> Cực P = I(O, R^2)(H)
  const H = footOfPerpendicular(circle.center, line).value;
  return invertPointPower(H, circle.center, circle.radius * circle.radius);
}

function intersectShapes(s1, s2) {
  const isL1 = s1.kind === 'line' || s1.kind === 'segment' || s1.kind === 'ray';
  const isL2 = s2.kind === 'line' || s2.kind === 'segment' || s2.kind === 'ray';

  if (isL1 && isL2) {
    const l1 = asLine(s1), l2 = asLine(s2);
    if (!l1.defined || !l2.defined) return [];
    const det = l1.value.a * l2.value.b - l2.value.a * l1.value.b;
    if (isZero(det)) return [];
    const x = (l1.value.b * l2.value.c - l2.value.b * l1.value.c) / det;
    const y = (l2.value.a * l1.value.c - l1.value.a * l2.value.c) / det;
    return [{ kind: 'point', x, y }];
  }

  if ((isL1 && s2.kind === 'circle') || (s1.kind === 'circle' && isL2)) {
    const lRes = asLine(isL1 ? s1 : s2);
    const c = isL1 ? s2 : s1;
    if (!lRes.defined) return [];
    const l = lRes.value;
    const sd = l.a * c.center.x + l.b * c.center.y + l.c;
    const px = c.center.x - l.a * sd;
    const py = c.center.y - l.b * sd;
    const hSq = c.radius * c.radius - sd * sd;
    if (hSq < -EPS) return [];
    if (hSq <= EPS) return [{ kind: 'point', x: px, y: py }];
    const h = Math.sqrt(hSq);
    return [
      { kind: 'point', x: px - l.b * h, y: py + l.a * h },
      { kind: 'point', x: px + l.b * h, y: py - l.a * h },
    ];
  }

  if (s1.kind === 'circle' && s2.kind === 'circle') {
    const dx = s2.center.x - s1.center.x;
    const dy = s2.center.y - s1.center.y;
    const d = Math.hypot(dx, dy);
    if (d < EPS || d > s1.radius + s2.radius + EPS || d < Math.abs(s1.radius - s2.radius) - EPS) {
      return [];
    }
    const a = (s1.radius * s1.radius - s2.radius * s2.radius + d * d) / (2 * d);
    const hSq = s1.radius * s1.radius - a * a;
    const mx = s1.center.x + (a * dx) / d;
    const my = s1.center.y + (a * dy) / d;
    if (hSq <= EPS) return [{ kind: 'point', x: mx, y: my }];
    const h = Math.sqrt(Math.max(0, hSq));
    const rx = (-dy * h) / d;
    const ry = (dx * h) / d;
    return [
      { kind: 'point', x: mx + rx, y: my + ry },
      { kind: 'point', x: mx - rx, y: my - ry },
    ];
  }
  return [];
}

// --- Điểm trượt ràng buộc trên đối tượng (Point-on-Object / Glider) ---
function projectParamOnShape(w, shape) {
  if (!shape) return 0;
  if (shape.kind === 'circle') {
    return Math.atan2(w.y - shape.center.y, w.x - shape.center.x);
  }
  if (shape.kind === 'segment') {
    const vx = shape.p2.x - shape.p1.x, vy = shape.p2.y - shape.p1.y;
    const l2 = vx * vx + vy * vy;
    if (l2 < EPS_SQ) return 0;
    const t = ((w.x - shape.p1.x) * vx + (w.y - shape.p1.y) * vy) / l2;
    return Math.max(0, Math.min(1, t));
  }
  if (shape.kind === 'ray') {
    const vx = shape.through.x - shape.origin.x, vy = shape.through.y - shape.origin.y;
    const len = Math.hypot(vx, vy);
    if (len < EPS) return 0;
    const s = ((w.x - shape.origin.x) * vx + (w.y - shape.origin.y) * vy) / len;
    return Math.max(0, s);
  }
  if (shape.kind === 'line') {
    // Foot of origin (0,0) on normalized line ax+by+c=0 is p0 = (-a*c, -b*c), unit tangent = (-b, a)
    const p0x = -shape.a * shape.c, p0y = -shape.b * shape.c;
    return (w.x - p0x) * (-shape.b) + (w.y - p0y) * shape.a;
  }
  return 0;
}

function evalPointOnShape(shape, param) {
  if (!shape || !Number.isFinite(param)) return undef('invalid');
  if (shape.kind === 'circle') {
    return ok({
      kind: 'point',
      x: shape.center.x + shape.radius * Math.cos(param),
      y: shape.center.y + shape.radius * Math.sin(param),
    });
  }
  if (shape.kind === 'segment') {
    const t = Math.max(0, Math.min(1, param));
    return ok({
      kind: 'point',
      x: shape.p1.x + t * (shape.p2.x - shape.p1.x),
      y: shape.p1.y + t * (shape.p2.y - shape.p1.y),
    });
  }
  if (shape.kind === 'ray') {
    const vx = shape.through.x - shape.origin.x, vy = shape.through.y - shape.origin.y;
    const len = Math.hypot(vx, vy);
    if (len < EPS) return undef('degenerate');
    const s = Math.max(0, param);
    return ok({
      kind: 'point',
      x: shape.origin.x + (s * vx) / len,
      y: shape.origin.y + (s * vy) / len,
    });
  }
  if (shape.kind === 'line') {
    const p0x = -shape.a * shape.c, p0y = -shape.b * shape.c;
    return ok({
      kind: 'point',
      x: p0x + param * (-shape.b),
      y: p0y + param * shape.a,
    });
  }
  return undef('unsupported');
}

// =========================================================================
// 2. POWER EXPRESSION PARSER (AB.AC, AB^2, -AB.AC, 2.5*AB.AC — ZERO EVAL)
// =========================================================================
function parsePowerExpression(raw, pointLabelMap) {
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

function evalPowerAst(ast, getPointById) {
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
function angleDegOfThreePoints(A, B, C) {
  const u1 = A.x - B.x, u2 = A.y - B.y;
  const v1 = C.x - B.x, v2 = C.y - B.y;
  const l1 = Math.hypot(u1, u2), l2 = Math.hypot(v1, v2);
  if (l1 < EPS || l2 < EPS) return NaN;
  const cosVal = Math.max(-1, Math.min(1, (u1 * v1 + u2 * v2) / (l1 * l2)));
  return (Math.acos(cosVal) * 180) / Math.PI;
}

function resolvePointLabelId(tokenStr, pointLabelMap) {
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

function parseAngleExpression(raw, pointLabelMap) {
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

function evalAngleAstDeg(ast, getPointById) {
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


import { camera, ctx, engine } from '../app/context.js';
import { uiState } from '../app/ui-state.js';

// === v13 Phase 2: High-Contrast Dark Mode Color Mapper & Coordinate Axes ===
export const DARK_COLOR_MAP = {
  '#1c1917': '#f8fafc',
  '#000000': '#f8fafc',
  '#64748b': '#cbd5e1',
  '#1d4ed8': '#60a5fa',
  '#1e3a8a': '#93c5fd',
  '#0284c7': '#38bdf8',
  '#0369a1': '#38bdf8',
  '#0f766e': '#2dd4bf',
  '#0d9488': '#2dd4bf',
  '#15803d': '#4ade80',
  '#b91c1c': '#f87171',
  '#be185d': '#f472b6',
  '#c2410c': '#fb923c',
  '#b45309': '#fbbf24',
  '#6d28d9': '#c084fc',
  '#9333ea': '#d8b4fe',
  '#4338ca': '#818cf8',
};

export function resolveCanvasColor(hex) {
  const isDark = document.documentElement.dataset.theme === 'dark';
  if (!isDark || !hex) return hex || '#1c1917';
  const key = String(hex).toLowerCase().trim();
  if (DARK_COLOR_MAP[key]) return DARK_COLOR_MAP[key];
  // Heuristic: if custom hex is too dark (luminance < 0.35), lighten it for dark canvas readability
  if (/^#[0-9a-f]{6}$/.test(key)) {
    const r = parseInt(key.slice(1, 3), 16);
    const g = parseInt(key.slice(3, 5), 16);
    const b = parseInt(key.slice(5, 7), 16);
    const lum = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    if (lum < 0.42) {
      const nr = Math.min(255, Math.round(r + (255 - r) * 0.55));
      const ng = Math.min(255, Math.round(g + (255 - g) * 0.55));
      const nb = Math.min(255, Math.round(b + (255 - b) * 0.55));
      return `rgb(${nr},${ng},${nb})`;
    }
  }
  return hex;
}

// ---------- Hệ trục toạ độ Oxy ----------
// Mặc định: gốc (0,0), Ox nằm ngang, 1 đơn vị = 1 đơn vị thế giới.
// Tuỳ chọn (uiState.oxy): gốc O tại một điểm, Ox hướng theo một điểm P hoặc một đường; Oy tự sinh vuông góc (ngược chiều kim đồng hồ).
// unitMode 'dir' (chỉ khi Ox xác định bằng điểm P): OP = 1 đơn vị. unitMode 'world': giữ đơn vị thế giới.
export function getOxyFrame() {
  const def = { ox: 0, oy: 0, ux: 1, uy: 0, s: 1, custom: false, originLabel: '', dirLabel: '' };
  const cfg = uiState.oxy;
  if (!cfg) return def;
  const O = engine.nodes.get(cfg.originId);
  const D = engine.nodes.get(cfg.dirId);
  if (!O || !D || !O.result.defined || !D.result.defined || O.result.value.kind !== 'point') return def;
  const o = O.result.value, dv = D.result.value;
  let dx, dy, s = 1;
  if (cfg.dirKind === 'point' && dv.kind === 'point') {
    dx = dv.x - o.x; dy = dv.y - o.y;
    const len = Math.hypot(dx, dy);
    if (len < 1e-9) return def;
    if (cfg.unitMode !== 'world') s = len;
  } else if (dv.kind === 'line') { dx = dv.b; dy = -dv.a; }
  else if (dv.kind === 'segment') { dx = dv.p2.x - dv.p1.x; dy = dv.p2.y - dv.p1.y; }
  else if (dv.kind === 'ray') { dx = dv.through.x - dv.origin.x; dy = dv.through.y - dv.origin.y; }
  else return def;
  const L = Math.hypot(dx, dy);
  if (!(L > 1e-12)) return def;
  return { ox: o.x, oy: o.y, ux: dx / L, uy: dy / L, s, custom: true, originLabel: O.label || 'O', dirLabel: D.label || '' };
}
export function worldToOxy(f, x, y) {
  const dx = x - f.ox, dy = y - f.oy;
  return { x: (dx * f.ux + dy * f.uy) / f.s, y: (-dx * f.uy + dy * f.ux) / f.s };
}

// Liang–Barsky: đoạn tham số t của đường thẳng o + t·d nằm trong hình chữ nhật [0,w]x[0,h]
export function clipLineToRect(ox, oy, dx, dy, w, h) {
  let t0 = -1e9, t1 = 1e9;
  const p = [-dx, dx, -dy, dy], q = [ox, w - ox, oy, h - oy];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return null; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
  }
  return t0 <= t1 ? [t0, t1] : null;
}
export function niceTickStep(minUnits) {
  const base = [1, 2, 5];
  let e = Math.floor(Math.log10(Math.max(minUnits, 1e-9))) - 1;
  for (let k = 0; k < 40; k++) {
    for (const m of base) { const v = m * Math.pow(10, e); if (v >= minUnits) return v; }
    e++;
  }
  return minUnits;
}
export function drawCoordinateAxes() {
  if (!uiState.showAxes) return;
  const w = camera.width, h = camera.height;
  const f = getOxyFrame();
  const isDark = document.documentElement.dataset.theme === 'dark';
  const col = isDark ? 'rgba(226, 232, 240, 0.72)' : 'rgba(30, 41, 59, 0.72)';
  const o = camera.worldToScreen(f.ox, f.oy, { x: 0, y: 0 });
  const axes = [
    { name: 'x', d: { x: f.ux, y: -f.uy } },     // hướng Ox trên màn hình (trục y màn hình quay xuống)
    { name: 'y', d: { x: -f.uy, y: -f.ux } },    // Oy = Ox quay +90° (ngược chiều kim đồng hồ)
  ];
  const ppu = f.s * camera.scale;                  // số pixel cho 1 đơn vị Oxy
  const step = niceTickStep(40 / ppu);
  ctx.save();
  ctx.strokeStyle = col; ctx.fillStyle = col; ctx.lineWidth = 1.4;
  for (const ax of axes) {
    const clip = clipLineToRect(o.x, o.y, ax.d.x, ax.d.y, w, h);
    if (!clip) continue;
    const [t0, t1] = clip;
    ctx.beginPath(); ctx.moveTo(o.x + ax.d.x * t0, o.y + ax.d.y * t0); ctx.lineTo(o.x + ax.d.x * (t1 - 6), o.y + ax.d.y * (t1 - 6)); ctx.stroke();
    if (t1 > 8) {
      const ex = o.x + ax.d.x * (t1 - 2), ey = o.y + ax.d.y * (t1 - 2);
      const nx = -ax.d.y, ny = ax.d.x;
      ctx.beginPath(); ctx.moveTo(ex, ey);
      ctx.lineTo(ex - ax.d.x * 9 + nx * 4, ey - ax.d.y * 9 + ny * 4);
      ctx.lineTo(ex - ax.d.x * 9 - nx * 4, ey - ax.d.y * 9 - ny * 4);
      ctx.closePath(); ctx.fill();
      ctx.font = 'italic 600 13px Georgia, serif';
      const lx = Math.max(8, Math.min(w - 16, ex - ax.d.x * 18 + nx * 12));
      const ly = Math.max(14, Math.min(h - 6, ey - ax.d.y * 18 + ny * 12));
      ctx.fillText(ax.name, lx, ly);
    }
    // vạch chia & số
    ctx.font = '500 10.5px -apple-system, sans-serif';
    const nx = -ax.d.y, ny = ax.d.x;
    const stepPx = step * ppu;
    const kMin = Math.ceil(t0 / stepPx), kMax = Math.floor((t1 - 14) / stepPx);
    if (kMax - kMin > 400) continue;
    for (let k = kMin; k <= kMax; k++) {
      if (k === 0) continue;
      const px = o.x + ax.d.x * k * stepPx, py = o.y + ax.d.y * k * stepPx;
      ctx.beginPath(); ctx.moveTo(px - nx * 3.5, py - ny * 3.5); ctx.lineTo(px + nx * 3.5, py + ny * 3.5); ctx.stroke();
      const v = Number((k * step).toPrecision(6));
      const txt = String(v).replace('-', '−');
      const tw = ctx.measureText(txt).width;
      const off = 9 + (tw * 0.5) * Math.abs(nx) + 6 * Math.abs(ny);
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(txt, px + nx * off, py + ny * off);
      ctx.textAlign = 'start'; ctx.textBaseline = 'alphabetic';
    }
  }
  if (f.custom) { ctx.font = 'italic 600 13px Georgia, serif'; ctx.fillText('O', o.x - 14, o.y + 15); }
  ctx.restore();
}


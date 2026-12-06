'use strict';

// =========================================================================
// 4. CAMERA, 30FPS SCHEDULER & COMPASS-ACCURATE ROUGH RENDERER
// =========================================================================
class Camera {
  constructor() {
    this.cx = 0;
    this.cy = 0;
    this.scale = 55;
    this.width = 800;
    this.height = 600;
  }
  worldToScreen(wx, wy, out) {
    out.x = (wx - this.cx) * this.scale + this.width * 0.5;
    out.y = this.height * 0.5 - (wy - this.cy) * this.scale;
    return out;
  }
  screenToWorld(sx, sy, out) {
    out.x = (sx - this.width * 0.5) / this.scale + this.cx;
    out.y = (this.height * 0.5 - sy) / this.scale + this.cy;
    return out;
  }
  zoomAt(sx, sy, factor) {
    const before = this.screenToWorld(sx, sy, { x: 0, y: 0 });
    this.scale = Math.min(4000, Math.max(2, this.scale * factor));
    const after = this.screenToWorld(sx, sy, { x: 0, y: 0 });
    this.cx += before.x - after.x;
    this.cy += before.y - after.y;
  }
}

const FPS_STEPS = [15, 24, 30, 45, 60, 90, 120, 144, 165];
let targetFps = 30;
let frameInterval = 1000 / targetFps;
class RenderScheduler {
  constructor(onRender, onStatus) {
    this.onRender = onRender;
    this.onStatus = onStatus;
    this.isDirty = false;
    this.rafId = null;
    this.lastRenderTime = 0;
    this.idleTimer = null;
  }
  requestRender() {
    this.isDirty = true;
    if (this.rafId === null) this.rafId = requestAnimationFrame(this.tick);
  }
  tick = (now) => {
    this.rafId = null;
    if (!this.isDirty) return;
    if (now - this.lastRenderTime < frameInterval) {
      this.rafId = requestAnimationFrame(this.tick);
      return;
    }
    this.isDirty = false;
    this.lastRenderTime = now;
    this.onRender();
    this.onStatus(true);
    if (this.idleTimer) clearTimeout(this.idleTimer);
    this.idleTimer = setTimeout(() => this.onStatus(false), 260);
  };
}

function hashId(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function makeRng(seed) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function drawRoughSegment(ctx, x1, y1, x2, y2, seed, isDashed) {
  // Nét chính thẳng chuẩn toán học 100% (0px chệch tiếp điểm), chỉ thêm lớp chì phụ lệch <= 0.55px
  const len = Math.hypot(x2 - x1, y2 - y1);
  if (len < 0.5) return;
  const baseAlpha = ctx.globalAlpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = baseAlpha * 0.94;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  if (!isDashed && len > 8) {
    const rng = makeRng(seed);
    const j1x = (rng() - 0.5) * 0.9, j1y = (rng() - 0.5) * 0.9;
    const j2x = (rng() - 0.5) * 0.9, j2y = (rng() - 0.5) * 0.9;
    ctx.globalAlpha = baseAlpha * 0.2;
    ctx.beginPath();
    ctx.moveTo(x1 + j1x, y1 + j1y);
    ctx.lineTo(x2 + j2x, y2 + j2y);
    ctx.stroke();
  }
  ctx.globalAlpha = baseAlpha;
}

function drawRoughCircle(ctx, cx, cy, r, seed, isDashed) {
  const baseAlpha = ctx.globalAlpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.globalAlpha = baseAlpha * 0.94;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();
  if (!isDashed && r > 6 && r < 2600) {
    const rng = makeRng(seed);
    const dx = (rng() - 0.5) * 0.7;
    const dy = (rng() - 0.5) * 0.7;
    const dr = (rng() - 0.5) * 0.5;
    const startAng = rng() * Math.PI * 2;
    ctx.globalAlpha = baseAlpha * 0.24;
    ctx.beginPath();
    ctx.arc(cx + dx, cy + dy, Math.max(1, r + dr), startAng, startAng + Math.PI * 2.08);
    ctx.stroke();
  }
  ctx.globalAlpha = baseAlpha;
}

// =========================================================================
// 5. CANVAS RENDERER, SMART SNAPPING & FREEHAND SKETCH RECOGNIZER
// =========================================================================
const canvas = document.getElementById('geoCanvas');
const ctx = canvas.getContext('2d');
const engine = new GeometryEngine();
const camera = new Camera();
const tmpPt1 = { x: 0, y: 0 };
const tmpPt2 = { x: 0, y: 0 };

const DASH_PATTERNS = [
  [],                // 0: Nét liền
  [12, 5],           // 1: Đứt dài
  [7, 5],            // 2: Đứt vừa
  [10, 4, 2, 4],     // 3: Chấm gạch
  [2, 4],            // 4: Chấm rời
];

const OLYMPIAD_COLORS = [
  { hex: '#1c1917', name: 'Đen mực' },
  { hex: '#64748b', name: 'Xám chì' },
  { hex: '#1d4ed8', name: 'Xanh dương' },
  { hex: '#0284c7', name: 'Xanh lam' },
  { hex: '#0f766e', name: 'Xanh ngọc' },
  { hex: '#15803d', name: 'Xanh lá' },
  { hex: '#b91c1c', name: 'Đỏ thẫm' },
  { hex: '#be185d', name: 'Hồng đậm' },
  { hex: '#c2410c', name: 'Cam đậm' },
  { hex: '#b45309', name: 'Vàng nâu' },
  { hex: '#6d28d9', name: 'Tím đậm' },
  { hex: '#9333ea', name: 'Tím sáng' },
];

function getDashArray(style) {
  const idx = style.dashStyle !== undefined ? style.dashStyle : (style.dashed ? 2 : 0);
  return DASH_PATTERNS[idx] || [];
}

let renderFrameBudget = 4; // 1..12 (v11 user-tunable draw/compute budget)
function triggerDraftingAnim(node) {
  if (!uiState.draftingAnim || !node) return;
  const baseDur = node.type === 'mixtilinear_in' ? 520 : 320;
  const factor = Math.max(0.35, Math.min(2.2, renderFrameBudget / 4));
  uiState.activeAnims.set(node.id, { start: performance.now(), dur: Math.round(baseDur * factor) });
  scheduler.requestRender();
}

const uiState = {
  tool: 'move',
  selection: [],
  multiSelected: new Set(),
  marquee: { active: false, x0: 0, y0: 0, x1: 0, y1: 0 },
  cropMode: { active: false, dragging: false, x0: 0, y0: 0, x1: 0, y1: 0 },
  cropRect: null,
  visDrag: { active: false, x0: 0, y0: 0, x1: 0, y1: 0, moved: false },
  hoverId: null,
  snapTarget: null,
  cursorScreen: { x: 0, y: 0 },
  cursorActive: false,
  draggingId: null,
  isPanning: false,
  panStartScreen: { x: 0, y: 0 },
  panStartCam: { cx: 0, cy: 0 },
  sketching: false,
  sketchPts: [],
  sketchTouchedIds: new Set(),
  activePointers: new Map(),
  pinchState: null,
  showGrid: true,
  showAxes: false,
  oxy: null, // {originId, dirId, dirKind:'point'|'line', unitMode:'dir'|'world'} — hệ trục do người dùng chọn
  showLabels: true,
  sketchStyle: true,
  draftingAnim: false,
  activeAnims: new Map(),
  popoverNodeId: null,
  moveDownPos: null,
  moveDidDrag: false,
  lastPointerType: 'mouse',
  // Active 3-step Inversion / 4-step Symmetry-Inversion session:
  // { mode: 'inversion' | 'sym_inversion', step: 'center'|'power'|'axis'|'pick', centerId, exprRaw, ast, exprDepIds, axisId }
  invSession: null,
};

function drawGrid() {
  if (!uiState.showGrid) return;
  const w = camera.width, h = camera.height;
  const stepWorld = camera.scale > 120 ? 0.5 : camera.scale < 25 ? 2 : 1;
  const tl = camera.screenToWorld(0, 0, { x: 0, y: 0 });
  const br = camera.screenToWorld(w, h, { x: 0, y: 0 });
  const xStart = Math.floor(tl.x / stepWorld) * stepWorld;
  const xEnd = Math.ceil(br.x / stepWorld) * stepWorld;
  const yStart = Math.floor(br.y / stepWorld) * stepWorld;
  const yEnd = Math.ceil(tl.y / stepWorld) * stepWorld;

  ctx.save();
  const isDark = document.documentElement.dataset.theme === 'dark';
  const customGridCol = (typeof customThemePrefs !== 'undefined' && customThemePrefs.gridColor) ? customThemePrefs.gridColor : (isDark ? '#25344d' : '#d6cfc0');
  if (uiState.sketchStyle) {
    ctx.fillStyle = customGridCol;
    for (let x = xStart; x <= xEnd; x += stepWorld) {
      const sx = (x - camera.cx) * camera.scale + w * 0.5;
      for (let y = yStart; y <= yEnd; y += stepWorld) {
        const sy = h * 0.5 - (y - camera.cy) * camera.scale;
        ctx.fillRect(sx - 0.8, sy - 0.8, 1.6, 1.6);
      }
    }
    ctx.strokeStyle = isDark ? 'rgba(71, 85, 105, 0.28)' : 'rgba(180, 170, 154, 0.28)';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    const ox = (0 - camera.cx) * camera.scale + w * 0.5;
    const oy = h * 0.5 - (0 - camera.cy) * camera.scale;
    ctx.moveTo(ox, 0); ctx.lineTo(ox, h);
    ctx.moveTo(0, oy); ctx.lineTo(w, oy);
    ctx.stroke();
  } else {
    ctx.lineWidth = 1;
    ctx.strokeStyle = '#ece9e1';
    ctx.beginPath();
    for (let x = xStart; x <= xEnd; x += stepWorld) {
      const sx = Math.round((x - camera.cx) * camera.scale + w * 0.5) + 0.5;
      ctx.moveTo(sx, 0); ctx.lineTo(sx, h);
    }
    for (let y = yStart; y <= yEnd; y += stepWorld) {
      const sy = Math.round(h * 0.5 - (y - camera.cy) * camera.scale) + 0.5;
      ctx.moveTo(0, sy); ctx.lineTo(w, sy);
    }
    ctx.stroke();
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    const ox = Math.round((0 - camera.cx) * camera.scale + w * 0.5) + 0.5;
    const oy = Math.round(h * 0.5 - (0 - camera.cy) * camera.scale) + 0.5;
    ctx.moveTo(ox, 0); ctx.lineTo(ox, h);
    ctx.moveTo(0, oy); ctx.lineTo(w, oy);
    ctx.stroke();
  }
  ctx.restore();
}

function getInfiniteLineScreenEndpoints(line) {
  const w = camera.width, h = camera.height;
  const tl = camera.screenToWorld(0, 0, { x: 0, y: 0 });
  const br = camera.screenToWorld(w, h, { x: 0, y: 0 });
  const pad = Math.max(br.x - tl.x, tl.y - br.y) * 0.35;
  const minX = tl.x - pad, maxX = br.x + pad;
  const minY = br.y - pad, maxY = tl.y + pad;
  let p1, p2;
  if (Math.abs(line.b) > Math.abs(line.a)) {
    p1 = { x: minX, y: -(line.a * minX + line.c) / line.b };
    p2 = { x: maxX, y: -(line.a * maxX + line.c) / line.b };
  } else {
    p1 = { x: -(line.b * minY + line.c) / line.a, y: minY };
    p2 = { x: -(line.b * maxY + line.c) / line.a, y: maxY };
  }
  camera.worldToScreen(p1.x, p1.y, tmpPt1);
  camera.worldToScreen(p2.x, p2.y, tmpPt2);
}

function getRayScreenEndpoints(ray) {
  const dx = ray.through.x - ray.origin.x;
  const dy = ray.through.y - ray.origin.y;
  const len = Math.hypot(dx, dy) || 1;
  const span = Math.max(camera.width, camera.height) / camera.scale * 2.5;
  const farPt = { x: ray.origin.x + (dx / len) * span, y: ray.origin.y + (dy / len) * span };
  camera.worldToScreen(ray.origin.x, ray.origin.y, tmpPt1);
  camera.worldToScreen(farPt.x, farPt.y, tmpPt2);
}

function drawGhostLine(lineVal) {
  if (!lineVal) return;
  getInfiniteLineScreenEndpoints(lineVal);
  ctx.beginPath();
  ctx.moveTo(tmpPt1.x, tmpPt1.y);
  ctx.lineTo(tmpPt2.x, tmpPt2.y);
  ctx.stroke();
}

function drawGhostCircle(cVal) {
  if (!cVal || !cVal.center || !Number.isFinite(cVal.radius)) return;
  const cp = camera.worldToScreen(cVal.center.x, cVal.center.y, { x: 0, y: 0 });
  const sr = cVal.radius * camera.scale;
  if (sr > 2 && sr < 25000) {
    ctx.beginPath();
    ctx.arc(cp.x, cp.y, sr, 0, Math.PI * 2);
    ctx.stroke();
  }
}

function drawGhostAngleLive(pAw, pBw, pCw, color = 'rgba(180, 83, 9, 0.85)') {
  const ux = pAw.x - pBw.x, uy = pAw.y - pBw.y;
  const vx = pCw.x - pBw.x, vy = pCw.y - pBw.y;
  const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
  if (lu <= EPS || lv <= EPS) return;
  const dot = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
  const deg = (Math.acos(dot) * 180) / Math.PI;
  const isRight = Math.abs(deg - 90) < 0.35;

  const sA = camera.worldToScreen(pAw.x, pAw.y, { x: 0, y: 0 });
  const sB = camera.worldToScreen(pBw.x, pBw.y, { x: 0, y: 0 });
  const sC = camera.worldToScreen(pCw.x, pCw.y, { x: 0, y: 0 });
  const angA = Math.atan2(sA.y - sB.y, sA.x - sB.x);
  const angC = Math.atan2(sC.y - sB.y, sC.x - sB.x);
  let diff = angC - angA;
  while (diff <= -Math.PI) diff += Math.PI * 2;
  while (diff > Math.PI) diff -= Math.PI * 2;
  const r = Math.max(14, Math.min(28, Math.min(Math.hypot(sA.x - sB.x, sA.y - sB.y), Math.hypot(sC.x - sB.x, sC.y - sB.y)) * 0.45));

  ctx.save();
  ctx.strokeStyle = 'rgba(29, 78, 216, 0.42)';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 5]);
  ctx.beginPath(); ctx.moveTo(sB.x, sB.y); ctx.lineTo(sA.x, sA.y); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(sB.x, sB.y); ctx.lineTo(sC.x, sC.y); ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = color;
  ctx.fillStyle = 'rgba(180, 83, 9, 0.14)';
  ctx.lineWidth = 1.7;
  if (isRight) {
    const s = Math.min(16, r * 0.72);
    const u1x = Math.cos(angA) * s, u1y = Math.sin(angA) * s;
    const u2x = Math.cos(angC) * s, u2y = Math.sin(angC) * s;
    ctx.beginPath();
    ctx.moveTo(sB.x + u1x, sB.y + u1y);
    ctx.lineTo(sB.x + u1x + u2x, sB.y + u1y + u2y);
    ctx.lineTo(sB.x + u2x, sB.y + u2y);
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.moveTo(sB.x, sB.y);
    ctx.arc(sB.x, sB.y, r, angA, angA + diff, diff < 0);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.arc(sB.x, sB.y, r, angA, angA + diff, diff < 0);
    ctx.stroke();
  }
  const midAng = angA + diff * 0.5;
  const lx = sB.x + Math.cos(midAng) * (r + 18);
  const ly = sB.y + Math.sin(midAng) * (r + 18);
  const txt = isRight ? '90°' : `${deg.toFixed(1)}°`;
  ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  const tw = ctx.measureText(txt).width;
  ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
  ctx.fillRect(lx - tw / 2 - 4, ly - 9, tw + 8, 18);
  ctx.fillStyle = color;
  ctx.fillText(txt, lx, ly + 0.5);
  ctx.restore();
}

let ghostPreviewMode = 'full'; // 'full' | 'light' | 'off'
function drawGhostPreview() {
  if (!uiState.cursorActive || ghostPreviewMode === 'off') return;
  const tool = uiState.tool;
  const targetScreen = uiState.snapTarget ? uiState.snapTarget.screenPt : uiState.cursorScreen;
  const mouseW = uiState.snapTarget
    ? uiState.snapTarget.worldPt
    : camera.screenToWorld(targetScreen.x, targetScreen.y, { x: 0, y: 0 });

  // v13 Phase 3: Live Ghost Preview for Custom Macros (when picking final point input)
  if (ghostPreviewMode === 'full' && tool && tool.startsWith('macro:')) {
    const macro = customMacros.find((m) => m.id === tool.slice(6));
    if (macro && uiState.selection.length === macro.inputs.length - 1) {
      const lastInp = macro.inputs[macro.inputs.length - 1];
      if (lastInp && lastInp.kind === 'point') {
        const simVals = new Map();
        macro.inputs.forEach((inp, idx) => {
          if (idx < uiState.selection.length) {
            const rn = engine.nodes.get(uiState.selection[idx]);
            if (rn && rn.result.defined) simVals.set(inp.key, rn.result.value);
          } else {
            simVals.set(inp.key, { kind: 'point', x: mouseW.x, y: mouseW.y });
          }
        });
        // Pure read-only evaluation of common macro steps (zero DAG mutation!)
        for (const st of macro.steps) {
          const gv = (i) => simVals.get(st.deps[i]);
          let out = null;
          try {
            if (st.type === 'midpoint') {
              const a = gv(0), b = gv(1);
              if (a && b && a.kind === 'point' && b.kind === 'point') out = { kind: 'point', x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            } else if (st.type === 'segment' && gv(0) && gv(1)) out = { kind: 'segment', p1: gv(0), p2: gv(1) };
            else if (st.type === 'line' && gv(0) && gv(1)) { const r = lineFromTwoPoints(gv(0), gv(1)); if (r.defined) out = r.value; }
            else if (st.type === 'circumcircle' && gv(0) && gv(1) && gv(2)) { const r = circumcircleOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'incircle' && gv(0) && gv(1) && gv(2)) { const r = incircleOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'euler_circle' && gv(0) && gv(1) && gv(2)) { const r = eulerCircleOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'mixtilinear_in' && gv(0) && gv(1) && gv(2)) { const r = mixtilinearIncircleOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'orthocenter' && gv(0) && gv(1) && gv(2)) { const r = orthocenterOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'incenter' && gv(0) && gv(1) && gv(2)) { const r = incenterOf(gv(0), gv(1), gv(2)); if (r.defined) out = r.value; }
            else if (st.type === 'centroid' && gv(0) && gv(1) && gv(2)) { out = { kind: 'point', x: (gv(0).x + gv(1).x + gv(2).x) / 3, y: (gv(0).y + gv(1).y + gv(2).y) / 3 }; }
            else if (st.type === 'find_center' && gv(0) && gv(0).kind === 'circle') out = { kind: 'point', x: gv(0).center.x, y: gv(0).center.y };
            else if (st.type === 'perp' && gv(0) && gv(1)) { const l = asLine(gv(1)); if (l.defined) { const r = perpendicularLine(gv(0), l.value); if (r.defined) out = r.value; } }
            else if (st.type === 'parallel' && gv(0) && gv(1)) { const l = asLine(gv(1)); if (l.defined) { const r = parallelLine(gv(0), l.value); if (r.defined) out = r.value; } }
            else if (st.type === 'foot_perp' && gv(0) && gv(1)) { const l = asLine(gv(1)); if (l.defined) { const r = footOfPerpendicular(gv(0), l.value); if (r.defined) out = r.value; } }
          } catch (_) {}
          if (out) {
            simVals.set(st.key, out);
            if (st.isOutput) {
              ctx.save();
              ctx.strokeStyle = 'rgba(13, 148, 136, 0.72)';
              ctx.fillStyle = 'rgba(13, 148, 136, 0.25)';
              ctx.lineWidth = 1.7;
              ctx.setLineDash([5, 4]);
              if (out.kind === 'point') {
                const sp = camera.worldToScreen(out.x, out.y, { x: 0, y: 0 });
                ctx.setLineDash([]); ctx.beginPath(); ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
              } else if (out.kind === 'circle') {
                drawGhostCircle(out);
              } else if (out.kind === 'line') {
                drawGhostLine(out);
              } else if (out.kind === 'segment') {
                const p1 = camera.worldToScreen(out.p1.x, out.p1.y, { x: 0, y: 0 });
                const p2 = camera.worldToScreen(out.p2.x, out.p2.y, { x: 0, y: 0 });
                ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
              }
              ctx.restore();
            }
          }
        }
      }
    }
    return;
  }

  // Phase 3: Live Ghost Preview for polygon_fill
  if (tool === 'polygon_fill' && uiState.selection.length >= 1) {
    ctx.save();
    ctx.beginPath();
    for (let i = 0; i < uiState.selection.length; i++) {
      const pn = engine.nodes.get(uiState.selection[i]);
      if (!pn || !pn.result.defined) continue;
      const sp = camera.worldToScreen(pn.result.value.x, pn.result.value.y, { x: 0, y: 0 });
      if (i === 0) ctx.moveTo(sp.x, sp.y);
      else ctx.lineTo(sp.x, sp.y);
    }
    ctx.lineTo(targetScreen.x, targetScreen.y);
    if (uiState.selection.length >= 2) ctx.closePath();
    ctx.fillStyle = 'rgba(29, 78, 216, 0.14)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(29, 78, 216, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([5, 4]);
    ctx.stroke();
    ctx.restore();
    return;
  }

  // Live ghost for Compare Angle tool (uses comparePickBuf.pts)
  if (tool === 'cmp_angle' && typeof comparePickBuf !== 'undefined' && comparePickBuf.pts && comparePickBuf.pts.length === 2) {
    const nA = engine.nodes.get(comparePickBuf.pts[0]);
    const nB = engine.nodes.get(comparePickBuf.pts[1]);
    if (nA?.result.defined && nB?.result.defined) {
      drawGhostAngleLive(nA.result.value, nB.result.value, mouseW, 'rgba(109, 40, 217, 0.85)');
    }
    return;
  }

  if (uiState.selection.length === 0) return;
  const n0 = engine.nodes.get(uiState.selection[0]);
  if (!n0 || !n0.result.defined) return;
  const v0 = n0.result.value;

  ctx.save();
  ctx.strokeStyle = customGhostColor || (document.documentElement.dataset.theme === 'dark' ? 'rgba(56, 189, 248, 0.82)' : 'rgba(29, 78, 216, 0.52)');
  ctx.lineWidth = 1.6;
  ctx.setLineDash([5, 5]);

  // Phase 2: Live Ghost Preview for perp, parallel, foot_perp (bidirectional)
  if (uiState.selection.length === 1 && (tool === 'perp' || tool === 'parallel' || tool === 'foot_perp')) {
    const isLin0 = ['line', 'segment', 'ray'].includes(v0.kind);
    let ptW = null, linShape = null;
    if (isLin0) {
      ptW = mouseW;
      linShape = v0;
    } else if (v0.kind === 'point') {
      const hov = uiState.hoverId ? engine.nodes.get(uiState.hoverId) : null;
      if (hov && hov.result.defined && ['line', 'segment', 'ray'].includes(hov.result.value.kind)) {
        ptW = v0;
        linShape = hov.result.value;
      }
    }
    if (ptW && linShape) {
      const lr = asLine(linShape);
      if (lr.defined) {
        if (tool === 'perp') {
          const pr = perpendicularLine(ptW, lr.value);
          if (pr.defined) drawGhostLine(pr.value);
        } else if (tool === 'parallel') {
          const par = parallelLine(ptW, lr.value);
          if (par.defined) drawGhostLine(par.value);
        } else if (tool === 'foot_perp') {
          const fr = footOfPerpendicular(ptW, lr.value);
          if (fr.defined) {
            const sP = camera.worldToScreen(ptW.x, ptW.y, { x: 0, y: 0 });
            const sH = camera.worldToScreen(fr.value.x, fr.value.y, { x: 0, y: 0 });
            ctx.beginPath(); ctx.moveTo(sP.x, sP.y); ctx.lineTo(sH.x, sH.y); ctx.stroke();
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(sH.x, sH.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(29, 78, 216, 0.25)'; ctx.fill(); ctx.stroke();
          }
        }
      }
    }
    ctx.restore();
    return;
  }

  // 1-point-selected tools (segment, line, ray, circle_cp, circle_diam, midpoint, perp_bisector, measure_dist)
  if (uiState.selection.length === 1 && v0.kind === 'point') {
    camera.worldToScreen(v0.x, v0.y, tmpPt1);
    if (tool === 'segment' || tool === 'midpoint' || tool === 'measure_dist') {
      ctx.beginPath(); ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(targetScreen.x, targetScreen.y); ctx.stroke();
      if (tool === 'midpoint') {
        const mx = (tmpPt1.x + targetScreen.x) * 0.5, my = (tmpPt1.y + targetScreen.y) * 0.5;
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(mx, my, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(29, 78, 216, 0.25)'; ctx.fill(); ctx.stroke();
      } else if (tool === 'measure_dist') {
        const dVal = Math.hypot(mouseW.x - v0.x, mouseW.y - v0.y);
        const mx = (tmpPt1.x + targetScreen.x) * 0.5, my = (tmpPt1.y + targetScreen.y) * 0.5 - 14;
        const txt = `d = ${dVal.toFixed(2)}`;
        ctx.setLineDash([]);
        ctx.font = '700 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        const tw = ctx.measureText(txt).width;
        ctx.fillStyle = 'rgba(255, 253, 248, 0.94)';
        ctx.fillRect(mx - tw / 2 - 5, my - 9, tw + 10, 18);
        ctx.fillStyle = '#1e3a8a';
        ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(txt, mx, my + 0.5);
      }
    } else if (tool === 'line') {
      const lr = lineFromTwoPoints(v0, mouseW);
      if (lr.defined) drawGhostLine(lr.value);
    } else if (tool === 'ray') {
      if (dist(v0, mouseW) >= EPS) {
        getRayScreenEndpoints({ origin: v0, through: mouseW });
        ctx.beginPath(); ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(tmpPt2.x, tmpPt2.y); ctx.stroke();
      }
    } else if (tool === 'circle_cp') {
      const rPx = Math.hypot(targetScreen.x - tmpPt1.x, targetScreen.y - tmpPt1.y);
      if (rPx > 2) { ctx.beginPath(); ctx.arc(tmpPt1.x, tmpPt1.y, rPx, 0, Math.PI * 2); ctx.stroke(); }
    } else if (tool === 'circle_diam') {
      const mx = (tmpPt1.x + targetScreen.x) * 0.5, my = (tmpPt1.y + targetScreen.y) * 0.5;
      const rPx = Math.hypot(targetScreen.x - tmpPt1.x, targetScreen.y - tmpPt1.y) * 0.5;
      if (rPx > 2) { ctx.beginPath(); ctx.arc(mx, my, rPx, 0, Math.PI * 2); ctx.stroke(); }
    } else if (tool === 'perp_bisector') {
      const pb = perpBisectorOf(v0, mouseW);
      if (pb.defined) drawGhostLine(pb.value);
    } else if (tool === 'measure_angle' || tool === 'angle_bisector' || tool === 'ext_bisector') {
      ctx.beginPath(); ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(targetScreen.x, targetScreen.y); ctx.stroke();
    }
  }

  // 2-point-selected tools: Measure Angle, Internal/External Bisector, Triangle Circles, Translate Vector
  if (uiState.selection.length === 2) {
    const n1 = engine.nodes.get(uiState.selection[1]);
    if (n1 && n1.result.defined) {
      const v1 = n1.result.value;
      if (v0.kind === 'point' && v1.kind === 'point') {
        if (tool === 'measure_angle') {
          ctx.restore();
          drawGhostAngleLive(v0, v1, mouseW);
          return;
        } else if (tool === 'angle_bisector' || tool === 'ext_bisector') {
          const sA = camera.worldToScreen(v0.x, v0.y, { x: 0, y: 0 });
          const sB = camera.worldToScreen(v1.x, v1.y, { x: 0, y: 0 });
          ctx.strokeStyle = 'rgba(100, 116, 139, 0.45)';
          ctx.beginPath(); ctx.moveTo(sB.x, sB.y); ctx.lineTo(sA.x, sA.y); ctx.stroke();
          ctx.beginPath(); ctx.moveTo(sB.x, sB.y); ctx.lineTo(targetScreen.x, targetScreen.y); ctx.stroke();
          const bisRes = tool === 'angle_bisector' ? angleBisectorOf(v0, v1, mouseW) : extAngleBisectorOf(v0, v1, mouseW);
          if (bisRes && bisRes.defined) {
            ctx.strokeStyle = 'rgba(29, 78, 216, 0.72)';
            ctx.lineWidth = 1.8;
            drawGhostLine(bisRes.value);
          }
        } else if (ghostPreviewMode === 'full' && tool === 'circumcircle') {
          const r = circumcircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'incircle') {
          const r = incircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'excircle') {
          const r = excircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'euler_circle') {
          const r = eulerCircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'mixtilinear_in') {
          const r = mixtilinearIncircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'mixtilinear_ex') {
          const r = mixtilinearExcircleOf(v0, v1, mouseW);
          if (r && r.defined) drawGhostCircle(r.value);
        } else if (tool === 'apollonius') {
          const r = apolloniusCircleOf(v0, v1, mouseW);
          if (r && r.defined) {
            if (r.value.kind === 'line') drawGhostLine(r.value); else drawGhostCircle(r.value);
          }
        } else if (tool === 'feuerbach') {
          const r = feuerbachPointOf(v0, v1, mouseW);
          if (r && r.defined) {
            const fp = camera.worldToScreen(r.value.x, r.value.y, { x: 0, y: 0 });
            ctx.beginPath(); ctx.arc(fp.x, fp.y, 5, 0, Math.PI * 2); ctx.stroke();
            // Vẽ mờ (I) và (N) để thấy tiếp điểm
            const ic = incircleOf(v0, v1, mouseW), eu = eulerCircleOf(v0, v1, mouseW);
            ctx.save(); ctx.globalAlpha = 0.45;
            if (ic.defined) drawGhostCircle(ic.value);
            if (eu.defined) drawGhostCircle(eu.value);
            ctx.restore();
          }
        }
      }
      // Translate vector live preview: selection = [src, A], mouse = B
      if (tool === 'translate_vec' && v1.kind === 'point') {
        const sA = camera.worldToScreen(v1.x, v1.y, { x: 0, y: 0 });
        ctx.strokeStyle = 'rgba(13, 148, 136, 0.7)';
        ctx.beginPath(); ctx.moveTo(sA.x, sA.y); ctx.lineTo(targetScreen.x, targetScreen.y); ctx.stroke();
        const dx = mouseW.x - v1.x, dy = mouseW.y - v1.y;
        const tr = translateShape(v0, dx, dy);
        if (tr && tr.defined) {
          const tv = tr.value;
          ctx.strokeStyle = 'rgba(13, 148, 136, 0.65)';
          ctx.lineWidth = 1.8;
          if (tv.kind === 'point') {
            const sp = camera.worldToScreen(tv.x, tv.y, { x: 0, y: 0 });
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(sp.x, sp.y, 5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(13, 148, 136, 0.25)'; ctx.fill(); ctx.stroke();
          } else if (tv.kind === 'segment') {
            const p1 = camera.worldToScreen(tv.p1.x, tv.p1.y, { x: 0, y: 0 });
            const p2 = camera.worldToScreen(tv.p2.x, tv.p2.y, { x: 0, y: 0 });
            ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
          } else if (tv.kind === 'line') {
            drawGhostLine(tv);
          } else if (tv.kind === 'circle') {
            drawGhostCircle(tv);
          }
        }
      }
    }
  }
  ctx.restore();
}

function drawLiveSketchTrail() {
  if (!uiState.sketching || uiState.sketchPts.length < 2) return;
  const pts = uiState.sketchPts;
  ctx.save();
  ctx.strokeStyle = 'rgba(28, 25, 23, 0.72)';
  ctx.lineWidth = 2.4;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length - 1; i++) {
    const mx = (pts[i].x + pts[i + 1].x) * 0.5;
    const my = (pts[i].y + pts[i + 1].y) * 0.5;
    ctx.quadraticCurveTo(pts[i].x, pts[i].y, mx, my);
  }
  ctx.lineTo(pts[pts.length - 1].x, pts[pts.length - 1].y);
  ctx.stroke();
  ctx.restore();
}

function drawSnapIndicator() {
  const snap = uiState.snapTarget;
  if (!snap || !uiState.cursorActive || uiState.draggingId || uiState.draggingLabelId || uiState.isPanning || snap.kind === 'existing_point') return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  ctx.save();
  const { x, y } = snap.screenPt;
  if (snap.kind === 'intersection') {
    const col = isDark ? '#f87171' : '#b91c1c';
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.arc(x, y, 7.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x - 4.2, y - 4.2); ctx.lineTo(x + 4.2, y + 4.2);
    ctx.moveTo(x + 4.2, y - 4.2); ctx.lineTo(x - 4.2, y + 4.2);
    ctx.stroke();
  } else {
    const col = isDark ? '#60a5fa' : '#1d4ed8';
    ctx.beginPath();
    ctx.arc(x, y, 6.5, 0, Math.PI * 2);
    ctx.strokeStyle = col;
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = col;
    ctx.fill();
  }
  ctx.restore();
}

// Phân tách nhãn hỗ trợ cả A_{1} lẫn A_1, M_a, I_12
function parseLabelSegments(label) {
  if (!label) return [];
  const segs = [];
  const re = /_\{([^}]+)\}|_([A-Za-z0-9]+)/g;
  let lastIdx = 0;
  let m;
  while ((m = re.exec(label)) !== null) {
    if (m.index > lastIdx) segs.push({ text: label.slice(lastIdx, m.index), sub: false });
    segs.push({ text: m[1] !== undefined ? m[1] : m[2], sub: true });
    lastIdx = m.index + m[0].length;
  }
  if (lastIdx < label.length) segs.push({ text: label.slice(lastIdx), sub: false });
  return segs;
}

function drawFormattedLabel(ctx, label, x, y, baseFont, subFont, fillStyle) {
  const segs = parseLabelSegments(label);
  if (segs.length === 0) return;
  const isDark = document.documentElement.dataset.theme === 'dark';
  let curX = x;
  for (const seg of segs) {
    ctx.font = seg.sub ? subFont : baseFont;
    const yy = seg.sub ? y + 3.5 : y;
    ctx.lineWidth = 3.2;
    ctx.strokeStyle = isDark ? 'rgba(11, 17, 32, 0.92)' : 'rgba(251, 250, 245, 0.92)';
    ctx.strokeText(seg.text, curX, yy);
    ctx.fillStyle = fillStyle;
    ctx.fillText(seg.text, curX, yy);
    curX += ctx.measureText(seg.text).width;
  }
}

function formatLabelHtml(label) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return parseLabelSegments(label)
    .map((seg) => (seg.sub ? `<sub style="font-size:0.72em;">${esc(seg.text)}</sub>` : esc(seg.text)))
    .join('');
}

function formatLabelSvgTspans(label) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const segs = parseLabelSegments(label);
  let out = '';
  let inSub = false;
  for (const seg of segs) {
    if (seg.sub) {
      out += `<tspan dy="${inSub ? 0 : 3.5}" font-size="10">${esc(seg.text)}</tspan>`;
      inSub = true;
    } else {
      out += `<tspan dy="${inSub ? -3.5 : 0}" font-size="14">${esc(seg.text)}</tspan>`;
      inSub = false;
    }
  }
  return out;
}

function renderCanvas() {
  ctx.clearRect(0, 0, camera.width, camera.height);
  drawGrid();
  drawCoordinateAxes();

  const showGhostHidden = uiState.tool === 'toggle_vis';
  const nowTs = performance.now();
  let hasRunningAnim = false;

  drawFilledPolygonsPass();
  // Pass 1: Shapes
  for (let i = 0; i < engine.order.length; i++) {
    const node = engine.nodes.get(engine.order[i]);
    if (!node || !node.result.defined || node.result.skipRender) continue;
    const isGhostHidden = !node.style.visible;
    if (isGhostHidden && !showGhostHidden) continue;
    const val = node.result.value;
    if (val.kind === 'point') continue;

    // Kiểm tra hoạt ảnh "Vẽ dựng hình trên giấy"
    let animP = 1;
    const anim = uiState.activeAnims.get(node.id);
    if (anim) {
      const rawP = (nowTs - anim.start) / anim.dur;
      if (rawP >= 1) {
        uiState.activeAnims.delete(node.id);
      } else {
        animP = 1 - Math.pow(1 - Math.max(0, rawP), 3);
        hasRunningAnim = true;
      }
    }

    const isSelected = uiState.selection.includes(node.id) || uiState.multiSelected.has(node.id) ||
      uiState.popoverNodeId === node.id ||
      (uiState.invSession && uiState.invSession.axisId === node.id);
    const isHover = uiState.hoverId === node.id;
    const seed = hashId(node.id);
    const dashArr = isGhostHidden ? [6, 5] : getDashArray(node.style);
    const isDashed = dashArr.length > 0;

    ctx.save();
    if (isGhostHidden) ctx.globalAlpha = 0.22;
    else if (Number.isFinite(node.style.alpha)) ctx.globalAlpha = node.style.alpha;
    const shapeCol = resolveCanvasColor(node.style.color);
    ctx.strokeStyle = isSelected ? '#38bdf8' : shapeCol;
    ctx.lineWidth = isHover || isSelected ? node.style.width + 1.3 : node.style.width;
    if (isDashed) ctx.setLineDash(dashArr);

    if (val.kind === 'line' || val.kind === 'ray' || val.kind === 'segment') {
      if (val.kind === 'line') getInfiniteLineScreenEndpoints(val);
      else if (val.kind === 'ray') getRayScreenEndpoints(val);
      else {
        camera.worldToScreen(val.p1.x, val.p1.y, tmpPt1);
        camera.worldToScreen(val.p2.x, val.p2.y, tmpPt2);
      }

      if (animP < 1) {
        const ex = tmpPt1.x + (tmpPt2.x - tmpPt1.x) * animP;
        const ey = tmpPt1.y + (tmpPt2.y - tmpPt1.y) * animP;
        ctx.beginPath(); ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(ex, ey); ctx.stroke();
        ctx.setLineDash([]);
        ctx.beginPath(); ctx.arc(ex, ey, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#1c1917'; ctx.fill();
      } else {
        if (uiState.sketchStyle) drawRoughSegment(ctx, tmpPt1.x, tmpPt1.y, tmpPt2.x, tmpPt2.y, seed, isDashed);
        else { ctx.beginPath(); ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(tmpPt2.x, tmpPt2.y); ctx.stroke(); }

        if (uiState.showLabels && !node.style.hideLabel && node.label) {
          ctx.setLineDash([]);
          const frac = val.kind === 'ray' ? 0.22 : 0.5;
          const lx = tmpPt1.x + (tmpPt2.x - tmpPt1.x) * frac + 7;
          const ly = tmpPt1.y + (tmpPt2.y - tmpPt1.y) * frac - 7;
          drawFormattedLabel(ctx, node.label, lx, ly,
            'italic 13px Georgia, "Times New Roman", serif',
            'italic 9.5px Georgia, "Times New Roman", serif',
            shapeCol);
        }
      }
    } else if (val.kind === 'locus' && Array.isArray(val.polylines)) {
      for (const poly of val.polylines) {
        if (!poly || poly.length < 2) continue;
        ctx.beginPath();
        for (let k = 0; k < poly.length; k++) {
          camera.worldToScreen(poly[k].x, poly[k].y, tmpPt1);
          if (k === 0) ctx.moveTo(tmpPt1.x, tmpPt1.y);
          else ctx.lineTo(tmpPt1.x, tmpPt1.y);
        }
        ctx.stroke();
      }
    } else if (val.kind === 'circle') {
      camera.worldToScreen(val.center.x, val.center.y, tmpPt1);
      const sr = val.radius * camera.scale;

      // Nếu là Mixtilinear đang chạy hiệu ứng dựng hình trên giấy: hiện thoáng nét dựng phụ X, Y, M
      if (animP < 1 && node.type === 'mixtilinear_in' && node.result.aux) {
        const aux = node.result.aux;
        const auxAlpha = animP < 0.5 ? Math.min(0.55, animP * 1.4) : Math.max(0, (1 - animP) * 1.1);
        if (auxAlpha > 0.02) {
          ctx.save();
          ctx.globalAlpha = auxAlpha;
          ctx.strokeStyle = '#64748b';
          ctx.lineWidth = 1.1;
          ctx.setLineDash([4, 4]);
          const pX = camera.worldToScreen(aux.X.x, aux.X.y, { x: 0, y: 0 });
          const pY = camera.worldToScreen(aux.Y.x, aux.Y.y, { x: 0, y: 0 });
          const pM = camera.worldToScreen(aux.M.x, aux.M.y, { x: 0, y: 0 });
          const pI = camera.worldToScreen(aux.I.x, aux.I.y, { x: 0, y: 0 });
          ctx.beginPath(); ctx.moveTo(pX.x, pX.y); ctx.lineTo(pY.x, pY.y); ctx.stroke();
          ctx.fillStyle = '#64748b';
          for (const p of [pI, pX, pY, pM]) {
            ctx.beginPath(); ctx.arc(p.x, p.y, 2.8, 0, Math.PI * 2); ctx.fill();
          }
          ctx.restore();
        }
      }

      if (sr < 50000) {
        if (animP < 1) {
          const sweepP = node.type === 'mixtilinear_in' ? Math.max(0, (animP - 0.3) / 0.7) : animP;
          if (sweepP > 0) {
            const endAng = -Math.PI * 0.5 + sweepP * Math.PI * 2;
            ctx.beginPath(); ctx.arc(tmpPt1.x, tmpPt1.y, sr, -Math.PI * 0.5, endAng); ctx.stroke();
            const tipX = tmpPt1.x + sr * Math.cos(endAng);
            const tipY = tmpPt1.y + sr * Math.sin(endAng);
            ctx.setLineDash([]);
            ctx.beginPath(); ctx.arc(tipX, tipY, 3.2, 0, Math.PI * 2); ctx.fillStyle = '#1c1917'; ctx.fill();
          }
        } else if (uiState.sketchStyle) {
          drawRoughCircle(ctx, tmpPt1.x, tmpPt1.y, sr, seed, isDashed);
        } else {
          ctx.beginPath(); ctx.arc(tmpPt1.x, tmpPt1.y, sr, 0, Math.PI * 2); ctx.stroke();
        }
      }

      if (animP >= 1 && uiState.showLabels && !node.style.hideLabel && node.label && sr > 14 && sr < 2000) {
        ctx.setLineDash([]);
        const lx = tmpPt1.x + sr * 0.72 + 5;
        const ly = tmpPt1.y - sr * 0.72 - 5;
        drawFormattedLabel(ctx, node.label, lx, ly,
          'italic 13px Georgia, "Times New Roman", serif',
          'italic 9.5px Georgia, "Times New Roman", serif',
          node.style.color);
      }
    }
    ctx.restore();
  }

  drawGhostPreview();
  drawLiveSketchTrail();
  drawSnapIndicator();

  // Pass 2: Points
  for (let i = 0; i < engine.order.length; i++) {
    const node = engine.nodes.get(engine.order[i]);
    if (!node || !node.result.defined || node.result.skipRender) continue;
    const isGhostHidden = !node.style.visible;
    if (isGhostHidden && !showGhostHidden) continue;
    const val = node.result.value;
    if (val.kind !== 'point') continue;

    camera.worldToScreen(val.x, val.y, tmpPt1);
    const isFree = node.type === 'free_point' || node.type === 'point_on_object';
    const isSelected = uiState.selection.includes(node.id) || uiState.multiSelected.has(node.id) ||
      uiState.popoverNodeId === node.id ||
      (uiState.invSession && uiState.invSession.centerId === node.id);
    const isHover = uiState.hoverId === node.id;
    const r = Number.isFinite(node.style.size) ? node.style.size : (isFree ? 5.2 : 3.9);
    const ptAlpha = Number.isFinite(node.style.alpha) ? node.style.alpha : 1;

    ctx.save();
    if (isGhostHidden) {
      ctx.globalAlpha = 0.32;
      ctx.beginPath(); ctx.arc(tmpPt1.x, tmpPt1.y, r + 4, 0, Math.PI * 2);
      ctx.setLineDash([3, 2]); ctx.lineWidth = 1.2; ctx.strokeStyle = '#64748b'; ctx.stroke(); ctx.setLineDash([]);
    }
    const isSketchTouched = uiState.sketching && uiState.sketchTouchedIds.has(node.id);
    if (isHover || isSelected || isSketchTouched) {
      ctx.beginPath();
      ctx.arc(tmpPt1.x, tmpPt1.y, r + (isSketchTouched ? 6.5 : 5), 0, Math.PI * 2);
      ctx.fillStyle = isSketchTouched ? 'rgba(21, 128, 61, 0.24)' : 'rgba(29, 78, 216, 0.16)';
      ctx.fill();
      if (isSketchTouched) {
        ctx.lineWidth = 1.6;
        ctx.strokeStyle = '#15803d';
        ctx.stroke();
      }
    }

    const ptAlphaBase = ctx.globalAlpha;
    if (!isGhostHidden) ctx.globalAlpha = ptAlphaBase * ptAlpha;
    ctx.beginPath();
    ctx.arc(tmpPt1.x, tmpPt1.y, r, 0, Math.PI * 2);
    const ptCol = resolveCanvasColor(node.style.color);
    const ptBg = document.documentElement.dataset.theme === 'dark' ? '#0b1120' : '#ffffff';
    ctx.fillStyle = isSelected ? '#38bdf8' : (uiState.sketchStyle && !isFree ? ptBg : ptCol);
    ctx.fill();
    ctx.lineWidth = uiState.sketchStyle && !isFree ? 2.0 : 1.7;
    ctx.strokeStyle = uiState.sketchStyle && !isFree ? ptCol : ptBg;
    ctx.stroke();
    ctx.globalAlpha = ptAlphaBase;

    const isTouchDragging = uiState.draggingId === node.id && uiState.lastPointerType === 'touch';
    if (isTouchDragging) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(tmpPt1.x, tmpPt1.y, r + 14, 0, Math.PI * 2);
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#1d4ed8';
      ctx.stroke();
      ctx.restore();
    }

    if (uiState.showLabels && !node.style.hideLabel && node.label) {
      const baseF = uiState.sketchStyle
        ? 'italic 600 14px Georgia, "Times New Roman", serif'
        : '600 13px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const subF = uiState.sketchStyle
        ? 'italic 600 10px Georgia, "Times New Roman", serif'
        : '600 9.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const offX = Number.isFinite(node.style.labelDx) ? node.style.labelDx : 8;
      const offY = Number.isFinite(node.style.labelDy) ? node.style.labelDy : -7;
      const lx = isTouchDragging ? tmpPt1.x - 5 : tmpPt1.x + offX;
      const ly = isTouchDragging ? tmpPt1.y - 26 : tmpPt1.y + offY;
      const lblCol = document.documentElement.dataset.theme === 'dark' ? '#f1f5f9' : '#1c1917';
      drawFormattedLabel(ctx, node.label, lx, ly, baseF, subF, lblCol);
    }
    ctx.restore();
  }
  if (hasRunningAnim) scheduler.requestRender();

  // Pass 3: Live Measurements & Free Ink Annotations
  drawMeasurementsPass();
  drawFreeInkPass();
    if (typeof drawEraserCursor === 'function') drawEraserCursor();

  // Pass 4: Touch Magnifier Loupe & Marquee Selection Rectangle
  drawTouchMagnifier();
  drawMarqueeSelection();
  drawCropOverlay();
  drawVisDragOverlay();

  // Sync Live Comparison Panel values if open
  if (typeof updateComparePanelLive === 'function') updateComparePanelLive();
}

// === v13 Phase 2: High-Contrast Dark Mode Color Mapper & Coordinate Axes ===
const DARK_COLOR_MAP = {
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

function resolveCanvasColor(hex) {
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
function getOxyFrame() {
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
function worldToOxy(f, x, y) {
  const dx = x - f.ox, dy = y - f.oy;
  return { x: (dx * f.ux + dy * f.uy) / f.s, y: (-dx * f.uy + dy * f.ux) / f.s };
}

// Liang–Barsky: đoạn tham số t của đường thẳng o + t·d nằm trong hình chữ nhật [0,w]x[0,h]
function clipLineToRect(ox, oy, dx, dy, w, h) {
  let t0 = -1e9, t1 = 1e9;
  const p = [-dx, dx, -dy, dy], q = [ox, w - ox, oy, h - oy];
  for (let i = 0; i < 4; i++) {
    if (Math.abs(p[i]) < 1e-12) { if (q[i] < 0) return null; continue; }
    const r = q[i] / p[i];
    if (p[i] < 0) t0 = Math.max(t0, r); else t1 = Math.min(t1, r);
  }
  return t0 <= t1 ? [t0, t1] : null;
}
function niceTickStep(minUnits) {
  const base = [1, 2, 5];
  let e = Math.floor(Math.log10(Math.max(minUnits, 1e-9))) - 1;
  for (let k = 0; k < 40; k++) {
    for (const m of base) { const v = m * Math.pow(10, e); if (v >= minUnits) return v; }
    e++;
  }
  return minUnits;
}
function drawCoordinateAxes() {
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

function drawFilledPolygonsPass() {
  const showGhostHidden = uiState.tool === 'toggle_vis';
  for (let i = 0; i < engine.order.length; i++) {
    const node = engine.nodes.get(engine.order[i]);
    if (!node || !node.result.defined || node.result.skipRender) continue;
    const isGhostHidden = !node.style.visible;
    if (isGhostHidden && !showGhostHidden) continue;
    const v = node.result.value;
    if (v.kind !== 'polygon' || !v.points || v.points.length < 3) continue;
    const isSel = uiState.selection.includes(node.id) || uiState.multiSelected.has(node.id) || uiState.popoverNodeId === node.id;
    ctx.save();
    ctx.beginPath();
    for (let j = 0; j < v.points.length; j++) {
      camera.worldToScreen(v.points[j].x, v.points[j].y, tmpPt1);
      if (j === 0) ctx.moveTo(tmpPt1.x, tmpPt1.y);
      else ctx.lineTo(tmpPt1.x, tmpPt1.y);
    }
    ctx.closePath();
    const op = isGhostHidden ? 0.08 : (Number.isFinite(node.style.opacity) ? node.style.opacity : 0.22);
    const polyCol = resolveCanvasColor(node.style.color || '#1d4ed8');
    ctx.fillStyle = polyCol;
    ctx.globalAlpha = Math.max(0.04, Math.min(0.9, op));
    ctx.fill();
    const polyAlpha = Number.isFinite(node.style.alpha) ? node.style.alpha : 1;
    ctx.globalAlpha = isGhostHidden ? 0.32 : (isSel ? 0.95 : 0.72) * polyAlpha;
    if (isGhostHidden) ctx.setLineDash([4, 4]);
    ctx.strokeStyle = polyCol;
    const polyW = Math.max(0.5, (Number(node.style.width) || 1.7) - 0.5); // viền đa giác mảnh hơn nét thường 0.5px
    ctx.lineWidth = isSel ? polyW + 1 : polyW;
    ctx.stroke();
    ctx.restore();
  }
}

function drawMeasurementsPass() {
  const showGhostHidden = uiState.tool === 'toggle_vis';
  for (let i = 0; i < engine.order.length; i++) {
    const node = engine.nodes.get(engine.order[i]);
    if (!node || !node.result.defined || node.result.skipRender) continue;
    const isGhostHidden = !node.style.visible;
    if (isGhostHidden && !showGhostHidden) continue;
    const v = node.result.value;
    if (v.kind === 'measure_dist') {
      camera.worldToScreen(v.p1.x, v.p1.y, tmpPt1);
      camera.worldToScreen(v.p2.x, v.p2.y, tmpPt2);
      const mx = (tmpPt1.x + tmpPt2.x) * 0.5 + (node.params.offsetX || 0);
      const my = (tmpPt1.y + tmpPt2.y) * 0.5 + (node.params.offsetY !== undefined ? node.params.offsetY : -14);
      const txt = `${v.name} = ${v.dist.toFixed(2)}`;
      ctx.save();
      if (isGhostHidden) ctx.globalAlpha = 0.3;
      ctx.font = '600 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      const tw = ctx.measureText(txt).width;
      const padX = 6, h = 20;
      ctx.fillStyle = 'rgba(255, 253, 248, 0.92)';
      ctx.strokeStyle = node.style.color || '#1e3a8a';
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.roundRect ? ctx.roundRect(mx - tw / 2 - padX, my - h / 2, tw + padX * 2, h, 5) : ctx.rect(mx - tw / 2 - padX, my - h / 2, tw + padX * 2, h);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = node.style.color || '#1e3a8a';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(txt, mx, my + 0.5);
      ctx.restore();
    } else if (v.kind === 'measure_angle') {
      const pA = camera.worldToScreen(v.a.x, v.a.y, { x: 0, y: 0 });
      const pB = camera.worldToScreen(v.b.x, v.b.y, { x: 0, y: 0 });
      const pC = camera.worldToScreen(v.c.x, v.c.y, { x: 0, y: 0 });
      const angA = Math.atan2(pA.y - pB.y, pA.x - pB.x);
      const angC = Math.atan2(pC.y - pB.y, pC.x - pB.x);
      let diff = angC - angA;
      while (diff <= -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      const minSide = Math.min(Math.hypot(pA.x - pB.x, pA.y - pB.y), Math.hypot(pC.x - pB.x, pC.y - pB.y));
      const r = Math.max(12, Math.min(node.params.arcRadius || 24, minSide * 0.45));
      const col = node.style.color || '#b45309';

      ctx.save();
      if (isGhostHidden) ctx.globalAlpha = 0.3;
      ctx.strokeStyle = col;
      ctx.fillStyle = 'rgba(180, 83, 9, 0.12)';
      ctx.lineWidth = 1.5;
      if (v.isRight) {
        const s = Math.min(16, r * 0.72);
        const u1x = Math.cos(angA) * s, u1y = Math.sin(angA) * s;
        const u2x = Math.cos(angC) * s, u2y = Math.sin(angC) * s;
        ctx.beginPath();
        ctx.moveTo(pB.x + u1x, pB.y + u1y);
        ctx.lineTo(pB.x + u1x + u2x, pB.y + u1y + u2y);
        ctx.lineTo(pB.x + u2x, pB.y + u2y);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(pB.x, pB.y);
        ctx.arc(pB.x, pB.y, r, angA, angA + diff, diff < 0);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.arc(pB.x, pB.y, r, angA, angA + diff, diff < 0);
        ctx.stroke();
      }
      const midAng = angA + diff * 0.5;
      const lx = pB.x + Math.cos(midAng) * (r + 16);
      const ly = pB.y + Math.sin(midAng) * (r + 16);
      const txt = v.isRight ? '90°' : `${v.deg.toFixed(1)}°`;
      ctx.font = '600 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = 'rgba(255, 253, 248, 0.88)';
      const tw = ctx.measureText(txt).width;
      ctx.fillRect(lx - tw / 2 - 3, ly - 8, tw + 6, 16);
      ctx.fillStyle = col;
      ctx.fillText(txt, lx, ly + 0.5);
      ctx.restore();
    }
  }
}

function drawCropOverlay() {
  const cm = uiState.cropMode;
  const rect = (cm && cm.dragging)
    ? { x: Math.min(cm.x0, cm.x1), y: Math.min(cm.y0, cm.y1), w: Math.abs(cm.x1 - cm.x0), h: Math.abs(cm.y1 - cm.y0) }
    : (cm && cm.active && uiState.cropRect ? uiState.cropRect : null);
  if (!rect || (rect.w < 2 && rect.h < 2)) return;
  ctx.save();
  ctx.fillStyle = 'rgba(15, 23, 42, 0.25)';
  ctx.fillRect(0, 0, camera.width, rect.y);
  ctx.fillRect(0, rect.y + rect.h, camera.width, camera.height - (rect.y + rect.h));
  ctx.fillRect(0, rect.y, rect.x, rect.h);
  ctx.fillRect(rect.x + rect.w, rect.y, camera.width - (rect.x + rect.w), rect.h);
  ctx.strokeStyle = '#d97706';
  ctx.lineWidth = 2;
  ctx.setLineDash([6, 4]);
  ctx.strokeRect(rect.x, rect.y, rect.w, rect.h);
  ctx.restore();
}

function drawMarqueeSelection() {
  if (!uiState.marquee || !uiState.marquee.active) return;
  const m = uiState.marquee;
  const x = Math.min(m.x0, m.x1), y = Math.min(m.y0, m.y1);
  const w = Math.abs(m.x1 - m.x0), h = Math.abs(m.y1 - m.y0);
  if (w < 2 && h < 2) return;
  ctx.save();
  ctx.fillStyle = 'rgba(29, 78, 216, 0.11)';
  ctx.strokeStyle = '#1d4ed8';
  ctx.lineWidth = 1.4;
  ctx.setLineDash([5, 4]);
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function segIntersectsRect(x1, y1, x2, y2, minX, minY, maxX, maxY, isRay = false) {
  let t0 = 0, t1 = isRay ? 1e6 : 1;
  const dx = x2 - x1, dy = y2 - y1;
  const checks = [
    [-dx, x1 - minX],
    [dx, maxX - x1],
    [-dy, y1 - minY],
    [dy, maxY - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-12) {
      if (q < 0) return false;
    } else {
      const r = q / p;
      if (p < 0) {
        if (r > t1) return false;
        if (r > t0) t0 = r;
      } else {
        if (r < t0) return false;
        if (r < t1) t1 = r;
      }
    }
  }
  return t0 <= t1;
}

function collectNodesInRect(minX, minY, maxX, maxY, includeHidden = false) {
  const found = new Set();
  if (maxX - minX < 3 && maxY - minY < 3) return found;
  const inBox = (sx, sy) => sx >= minX && sx <= maxX && sy >= minY && sy <= maxY;
  const wCorners = [
    camera.screenToWorld(minX, minY, { x: 0, y: 0 }),
    camera.screenToWorld(maxX, minY, { x: 0, y: 0 }),
    camera.screenToWorld(maxX, maxY, { x: 0, y: 0 }),
    camera.screenToWorld(minX, maxY, { x: 0, y: 0 }),
  ];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || (!n.style.visible && !includeHidden) || !n.result.defined || n.result.skipRender) continue;
    const v = n.result.value;
    if (v.kind === 'point') {
      const sp = camera.worldToScreen(v.x, v.y, { x: 0, y: 0 });
      if (inBox(sp.x, sp.y)) found.add(id);
    } else if (v.kind === 'segment') {
      const p1 = camera.worldToScreen(v.p1.x, v.p1.y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(v.p2.x, v.p2.y, { x: 0, y: 0 });
      if (inBox(p1.x, p1.y) || inBox(p2.x, p2.y) || segIntersectsRect(p1.x, p1.y, p2.x, p2.y, minX, minY, maxX, maxY, false)) found.add(id);
    } else if (v.kind === 'ray') {
      const p1 = camera.worldToScreen(v.origin.x, v.origin.y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(v.through.x, v.through.y, { x: 0, y: 0 });
      if (inBox(p1.x, p1.y) || segIntersectsRect(p1.x, p1.y, p2.x, p2.y, minX, minY, maxX, maxY, true)) found.add(id);
    } else if (v.kind === 'line') {
      let hasPos = false, hasNeg = false;
      for (const c of wCorners) {
        const s = v.a * c.x + v.b * c.y + v.c;
        if (s >= -EPS) hasPos = true;
        if (s <= EPS) hasNeg = true;
      }
      if (hasPos && hasNeg) found.add(id);
    } else if (v.kind === 'circle') {
      const cp = camera.worldToScreen(v.center.x, v.center.y, { x: 0, y: 0 });
      const rPx = v.radius * camera.scale;
      if (inBox(cp.x, cp.y)) {
        found.add(id);
      } else {
        const closestX = Math.max(minX, Math.min(cp.x, maxX));
        const closestY = Math.max(minY, Math.min(cp.y, maxY));
        const minDist = Math.hypot(cp.x - closestX, cp.y - closestY);
        const maxDist = Math.max(
          Math.hypot(cp.x - minX, cp.y - minY),
          Math.hypot(cp.x - maxX, cp.y - minY),
          Math.hypot(cp.x - maxX, cp.y - maxY),
          Math.hypot(cp.x - minX, cp.y - maxY)
        );
        if (minDist <= rPx && maxDist >= rPx) found.add(id);
      }
    } else if (v.kind === 'polygon' && v.points && v.points.length >= 3) {
      const pts = v.points.map((p) => camera.worldToScreen(p.x, p.y, { x: 0, y: 0 }));
      for (let i = 0; i < pts.length; i++) {
        const a = pts[i], b = pts[(i + 1) % pts.length];
        if (inBox(a.x, a.y) || segIntersectsRect(a.x, a.y, b.x, b.y, minX, minY, maxX, maxY, false)) { found.add(id); break; }
      }
    } else if (v.kind === 'measure_dist') {
      const p1 = camera.worldToScreen(v.p1.x, v.p1.y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(v.p2.x, v.p2.y, { x: 0, y: 0 });
      if (inBox((p1.x + p2.x) * 0.5, (p1.y + p2.y) * 0.5)) found.add(id);
    } else if (v.kind === 'measure_angle') {
      const pb = camera.worldToScreen(v.b.x, v.b.y, { x: 0, y: 0 });
      if (inBox(pb.x, pb.y)) found.add(id);
    }
  }
  return found;
}

function drawVisDragOverlay() {
  const vd = uiState.visDrag;
  if (!vd || !vd.active || !vd.moved) return;
  const x = Math.min(vd.x0, vd.x1), y = Math.min(vd.y0, vd.y1);
  const w = Math.abs(vd.x1 - vd.x0), h = Math.abs(vd.y1 - vd.y0);
  if (w < 4 && h < 4) return;
  ctx.save();
  ctx.fillStyle = 'rgba(100, 116, 139, 0.14)';
  ctx.strokeStyle = '#475569';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([5, 4]);
  ctx.fillRect(x, y, w, h);
  ctx.strokeRect(x, y, w, h);
  ctx.restore();
}

function finalizeVisDrag() {
  const vd = uiState.visDrag;
  if (!vd || !vd.active) return false;
  vd.active = false;
  if (!vd.moved) {
    handleToolClick(vd.x0, vd.y0);
    return true;
  }
  const minX = Math.min(vd.x0, vd.x1), maxX = Math.max(vd.x0, vd.x1);
  const minY = Math.min(vd.y0, vd.y1), maxY = Math.max(vd.y0, vd.y1);
  const ids = collectNodesInRect(minX, minY, maxX, maxY, true);
  if (ids.size > 0) {
    const nodes = Array.from(ids).map((id) => engine.nodes.get(id)).filter(Boolean);
    const anyVisible = nodes.some((n) => n.style.visible);
    const targetVis = !anyVisible;
    engine.pushHistory();
    for (const n of nodes) n.style.visible = targetVis;
    showToast(targetVis ? `Đã hiện lại ${nodes.length} đối tượng` : `Đã ẩn ${nodes.length} đối tượng (Ctrl+Z để hoàn tác)`);
    syncUI();
  }
  scheduler.requestRender();
  return true;
}

function updateMarqueeSelectionSet() {
  const m = uiState.marquee;
  const minX = Math.min(m.x0, m.x1), maxX = Math.max(m.x0, m.x1);
  const minY = Math.min(m.y0, m.y1), maxY = Math.max(m.y0, m.y1);
  uiState.multiSelected.clear();
  if (m.baseSelected) { for (const bid of m.baseSelected) uiState.multiSelected.add(bid); }
  const found = collectNodesInRect(minX, minY, maxX, maxY, false);
  for (const id of found) uiState.multiSelected.add(id);
  updateBulkDeleteBtn();
}

function finalizeCropDrag() {
  if (!uiState.cropMode || !uiState.cropMode.dragging) return false;
  uiState.cropMode.dragging = false;
  uiState.cropMode.active = false;
  const rx = Math.min(uiState.cropMode.x0, uiState.cropMode.x1);
  const ry = Math.min(uiState.cropMode.y0, uiState.cropMode.y1);
  const rw = Math.abs(uiState.cropMode.x1 - uiState.cropMode.x0);
  const rh = Math.abs(uiState.cropMode.y1 - uiState.cropMode.y0);
  if (rw >= 24 && rh >= 24) {
    uiState.cropRect = { x: rx, y: ry, w: rw, h: rh };
    const clearBtn = document.getElementById('btnClearCropRegion');
    if (clearBtn) clearBtn.style.display = 'inline-flex';
    showToast(`Đã chọn vùng cắt (${Math.round(rw)}×${Math.round(rh)}px) cho LaTeX/SVG`);
  } else {
    showToast('Vùng chọn quá nhỏ — giữ nguyên khung đầy đủ');
  }
  canvas.style.cursor = uiState.tool === 'move' ? 'grab' : 'crosshair';
  updateHint();
  scheduler.requestRender();
  document.getElementById('studioBackdrop').classList.add('open');
  renderStudioPreview();
  return true;
}

function finalizeMarqueeSelection() {
  if (!uiState.marquee || !uiState.marquee.active) return false;
  uiState.marquee.active = false;
  updateMarqueeSelectionSet();
  canvas.style.cursor = uiState.tool === 'move' ? 'grab' : 'crosshair';
  updateBulkDeleteBtn();
  if (uiState.multiSelected.size > 0) {
    showToast(`Đã chọn ${uiState.multiSelected.size} đối tượng — nhấn Delete/Backspace để xóa`);
  }
  scheduler.requestRender();
  return true;
}

function updateBulkDeleteBtn() {
  const btn = document.getElementById('btnBulkDelete');
  if (!btn) return;
  const cnt = uiState.multiSelected.size;
  btn.classList.toggle('visible', cnt > 0);
  if (cnt > 0) btn.textContent = `🗑 Xóa ${cnt} đối tượng`;
}

function deleteMultiSelected() {
  if (!uiState.multiSelected.size) return;
  const removed = engine.deleteNodesBulk(uiState.multiSelected);
  uiState.multiSelected.clear();
  updateBulkDeleteBtn();
  closeStylePopover();
  syncUI();
  scheduler.requestRender();
  if (removed > 0) showToast(`Đã xóa ${removed} đối tượng (Ctrl+Z để hoàn tác)`);
}

const touchMagnifier = { active: false, x: 0, y: 0, snapped: false };
let mobileLoupeEnabled = true;
function drawTouchMagnifier() {
  if (!mobileLoupeEnabled || !touchMagnifier.active || uiState.lastPointerType !== 'touch') return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const mx = touchMagnifier.x, my = touchMagnifier.y;
  const radius = 52;
  const zoom = 2.2;
  let lx = mx;
  let ly = my - 82;
  if (ly - radius < 8) ly = my + 82;
  if (lx - radius < 8) lx = radius + 8;
  if (lx + radius > camera.width - 8) lx = camera.width - radius - 8;

  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.fillStyle = '#fcfaf5';
  ctx.fill();
  ctx.clip();

  const srcW = (radius * 2) / zoom;
  const srcH = (radius * 2) / zoom;
  try {
    ctx.drawImage(
      canvas,
      (mx - srcW / 2) * dpr, (my - srcH / 2) * dpr, srcW * dpr, srcH * dpr,
      lx - radius, ly - radius, radius * 2, radius * 2
    );
  } catch (_) {}

  // Crosshair inside loupe
  ctx.strokeStyle = touchMagnifier.snapped ? '#15803d' : '#1d4ed8';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.moveTo(lx - 10, ly); ctx.lineTo(lx + 10, ly);
  ctx.moveTo(lx, ly - 10); ctx.lineTo(lx, ly + 10);
  ctx.stroke();
  if (touchMagnifier.snapped) {
    ctx.beginPath();
    ctx.arc(lx, ly, 7, 0, Math.PI * 2);
    ctx.stroke();
  }
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(lx, ly, radius, 0, Math.PI * 2);
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = touchMagnifier.snapped ? '#15803d' : '#1d4ed8';
  ctx.stroke();
  ctx.restore();
}

const scheduler = new RenderScheduler(renderCanvas, (active) => {
  const dot = document.getElementById('fpsDot');
  const txt = document.getElementById('fpsStatus');
  dot.style.background = active ? '#1d4ed8' : '#15803d';
  txt.textContent = active ? `${targetFps}fps · Active` : `${targetFps}fps · Idle (0% CPU)`;
});

function hitTestPointLabel(sx, sy) {
  if (!uiState.showLabels) return null;
  for (let i = engine.order.length - 1; i >= 0; i--) {
    const n = engine.nodes.get(engine.order[i]);
    if (!n || !n.style.visible || n.style.hideLabel || !n.label || !n.result.defined || n.result.value.kind !== 'point') continue;
    const sp = camera.worldToScreen(n.result.value.x, n.result.value.y, { x: 0, y: 0 });
    const offX = Number.isFinite(n.style.labelDx) ? n.style.labelDx : 8;
    const offY = Number.isFinite(n.style.labelDy) ? n.style.labelDy : -7;
    const lx = sp.x + offX, ly = sp.y + offY;
    const w = Math.max(18, n.label.length * 8.5);
    if (sx >= lx - 4 && sx <= lx + w + 4 && sy >= ly - 15 && sy <= ly + 6) {
      return { node: n, dx: sx - lx, dy: sy - ly };
    }
  }
  return null;
}

function hitTest(sx, sy, filterFn = null) {
  const isTouch = uiState.lastPointerType === 'touch';
  const ptTol = isTouch ? 24 : 14, shapeTol = isTouch ? 18 : 10;
  let bestPoint = null, bestPtDist = ptTol;
  let bestShape = null, bestShapeDist = shapeTol;

  const includeHidden = uiState.tool === 'toggle_vis';
  for (let i = engine.order.length - 1; i >= 0; i--) {
    const node = engine.nodes.get(engine.order[i]);
    if (!node || (!node.style.visible && !includeHidden) || !node.result.defined || node.result.skipRender) continue;
    if (filterFn && !filterFn(node)) continue;
    const val = node.result.value;

    if (val.kind === 'point') {
      camera.worldToScreen(val.x, val.y, tmpPt1);
      const d = Math.hypot(sx - tmpPt1.x, sy - tmpPt1.y);
      if (d < bestPtDist) { bestPtDist = d; bestPoint = node; }
    } else if (val.kind === 'line') {
      const w = camera.screenToWorld(sx, sy, { x: 0, y: 0 });
      const dPx = Math.abs(val.a * w.x + val.b * w.y + val.c) * camera.scale;
      if (dPx < bestShapeDist) { bestShapeDist = dPx; bestShape = node; }
    } else if (val.kind === 'ray') {
      camera.worldToScreen(val.origin.x, val.origin.y, tmpPt1);
      camera.worldToScreen(val.through.x, val.through.y, tmpPt2);
      const vx = tmpPt2.x - tmpPt1.x, vy = tmpPt2.y - tmpPt1.y;
      const l2 = vx * vx + vy * vy;
      let t = l2 > 0 ? ((sx - tmpPt1.x) * vx + (sy - tmpPt1.y) * vy) / l2 : 0;
      t = Math.max(0, t);
      const dPx = Math.hypot(sx - (tmpPt1.x + t * vx), sy - (tmpPt1.y + t * vy));
      if (dPx < bestShapeDist) { bestShapeDist = dPx; bestShape = node; }
    } else if (val.kind === 'segment') {
      camera.worldToScreen(val.p1.x, val.p1.y, tmpPt1);
      camera.worldToScreen(val.p2.x, val.p2.y, tmpPt2);
      const vx = tmpPt2.x - tmpPt1.x, vy = tmpPt2.y - tmpPt1.y;
      const l2 = vx * vx + vy * vy;
      let t = l2 > 0 ? ((sx - tmpPt1.x) * vx + (sy - tmpPt1.y) * vy) / l2 : 0;
      t = Math.max(0, Math.min(1, t));
      const dPx = Math.hypot(sx - (tmpPt1.x + t * vx), sy - (tmpPt1.y + t * vy));
      if (dPx < bestShapeDist) { bestShapeDist = dPx; bestShape = node; }
    } else if (val.kind === 'circle') {
      camera.worldToScreen(val.center.x, val.center.y, tmpPt1);
      const sr = val.radius * camera.scale;
      const dPx = Math.abs(Math.hypot(sx - tmpPt1.x, sy - tmpPt1.y) - sr);
      if (dPx < bestShapeDist) { bestShapeDist = dPx; bestShape = node; }
    }
  }
  if (!bestPoint && !bestShape) {
    for (let i = engine.order.length - 1; i >= 0; i--) {
      const node = engine.nodes.get(engine.order[i]);
      if (!node || (!node.style.visible && !includeHidden) || !node.result.defined || node.result.value.kind !== 'polygon') continue;
      if (filterFn && !filterFn(node)) continue;
      const pts = node.result.value.points.map((p) => camera.worldToScreen(p.x, p.y, { x: 0, y: 0 }));
      let inside = false;
      for (let a = 0, b = pts.length - 1; a < pts.length; b = a++) {
        const xi = pts[a].x, yi = pts[a].y, xj = pts[b].x, yj = pts[b].y;
        const inter = ((yi > sy) !== (yj > sy)) && (sx < ((xj - xi) * (sy - yi)) / (yj - yi + 1e-12) + xi);
        if (inter) inside = !inside;
      }
      if (inside) return node;
    }
  }
  return bestPoint || bestShape;
}

function findSmartSnap(sx, sy) {
  const ptHit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
  if (ptHit) {
    const sp = camera.worldToScreen(ptHit.result.value.x, ptHit.result.value.y, { x: 0, y: 0 });
    return { kind: 'existing_point', node: ptHit, worldPt: ptHit.result.value, screenPt: sp, hint: ptHit.label };
  }

  const nearShapes = [];
  const wCursor = camera.screenToWorld(sx, sy, { x: 0, y: 0 });
  for (let i = engine.order.length - 1; i >= 0; i--) {
    const n = engine.nodes.get(engine.order[i]);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender || n.result.value.kind === 'point') continue;
    const v = n.result.value;
    let dPx = Infinity, projW = null;
    if (v.kind === 'line') {
      const sd = v.a * wCursor.x + v.b * wCursor.y + v.c;
      dPx = Math.abs(sd) * camera.scale;
      projW = { x: wCursor.x - v.a * sd, y: wCursor.y - v.b * sd };
    } else if (v.kind === 'segment' || v.kind === 'ray') {
      const pA = v.kind === 'segment' ? v.p1 : v.origin;
      const pB = v.kind === 'segment' ? v.p2 : v.through;
      const vx = pB.x - pA.x, vy = pB.y - pA.y;
      const l2 = vx * vx + vy * vy;
      let t = l2 > 0 ? ((wCursor.x - pA.x) * vx + (wCursor.y - pA.y) * vy) / l2 : 0;
      t = v.kind === 'segment' ? Math.max(0, Math.min(1, t)) : Math.max(0, t);
      projW = { x: pA.x + t * vx, y: pA.y + t * vy };
      dPx = dist(wCursor, projW) * camera.scale;
    } else if (v.kind === 'circle') {
      const dc = dist(wCursor, v.center);
      dPx = Math.abs(dc - v.radius) * camera.scale;
      if (dc > EPS) {
        projW = {
          x: v.center.x + ((wCursor.x - v.center.x) * v.radius) / dc,
          y: v.center.y + ((wCursor.y - v.center.y) * v.radius) / dc,
        };
      }
    }
    if (dPx < 22) nearShapes.push({ node: n, dPx, projW });
    if (nearShapes.length >= 6) break;
  }

  const isTouch = uiState.lastPointerType === 'touch';
  let bestInt = null, bestIntDist = isTouch ? 22 : 14;
  for (let i = 0; i < nearShapes.length; i++) {
    for (let j = i + 1; j < nearShapes.length; j++) {
      const n1 = nearShapes[i].node, n2 = nearShapes[j].node;
      const pts = intersectShapes(n1.result.value, n2.result.value);
      for (let k = 0; k < pts.length; k++) {
        const sp = camera.worldToScreen(pts[k].x, pts[k].y, { x: 0, y: 0 });
        const d = Math.hypot(sp.x - sx, sp.y - sy);
        if (d < bestIntDist) {
          bestIntDist = d;
          bestInt = { kind: 'intersection', node1: n1, node2: n2, index: k, worldPt: pts[k], screenPt: sp, hint: 'Giao điểm' };
        }
      }
    }
  }
  if (bestInt) return bestInt;

  if (nearShapes.length > 0) {
    nearShapes.sort((a, b) => a.dPx - b.dPx);
    const best = nearShapes[0];
    if (best.dPx < (isTouch ? 18 : 10) && best.projW) {
      const sp = camera.worldToScreen(best.projW.x, best.projW.y, { x: 0, y: 0 });
      const kindLabel = best.node.result.value.kind === 'circle' ? 'Trên đường tròn'
        : best.node.result.value.kind === 'segment' ? 'Trên đoạn thẳng'
        : best.node.result.value.kind === 'ray' ? 'Trên tia' : 'Trên đường thẳng';
      return { kind: 'on_shape', node: best.node, worldPt: best.projW, screenPt: sp, hint: kindLabel };
    }
  }
  return null;
}

function resolveSmartPointAt(sx, sy, recordHistory = true) {
  const snap = findSmartSnap(sx, sy);
  if (snap && snap.kind === 'existing_point') return snap.node;
  if (snap && snap.kind === 'intersection') {
    return engine.addNode({
      type: 'intersection',
      deps: [snap.node1.id, snap.node2.id],
      params: { index: snap.index },
      recordHistory,
    });
  }
  if (snap && snap.kind === 'on_shape' && snap.node && snap.node.result.defined) {
    const param = projectParamOnShape(snap.worldPt, snap.node.result.value);
    return engine.addNode({
      type: 'point_on_object',
      deps: [snap.node.id],
      params: { param },
      recordHistory,
    });
  }
  const w = snap ? snap.worldPt : camera.screenToWorld(sx, sy, { x: 0, y: 0 });
  return engine.addNode({ type: 'free_point', params: { x: w.x, y: w.y }, recordHistory });
}

function recognizeAndApplySketch(pts) {
  if (pts.length === 0) return;
  const first = pts[0], last = pts[pts.length - 1];
  let minX = first.x, maxX = first.x, minY = first.y, maxY = first.y;
  let totalLen = 0;
  for (let i = 1; i < pts.length; i++) {
    totalLen += dist(pts[i - 1], pts[i]);
    if (pts[i].x < minX) minX = pts[i].x;
    if (pts[i].x > maxX) maxX = pts[i].x;
    if (pts[i].y < minY) minY = pts[i].y;
    if (pts[i].y > maxY) maxY = pts[i].y;
  }
  const bboxDiag = Math.hypot(maxX - minX, maxY - minY);
  const endDist = dist(first, last);

  if (totalLen < 14 || bboxDiag < 12) {
    const p = resolveSmartPointAt(first.x, first.y);
    showToast(p.type === 'intersection' ? `Bắt giao điểm ${p.label}` : p.type === 'point_on_object' ? `Gắn điểm ${p.label} trượt trên hình` : `Tạo điểm ${p.label}`);
    return;
  }

  // Zig-zag erase
  const resampled = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (dist(resampled[resampled.length - 1], pts[i]) >= 12) resampled.push(pts[i]);
  }
  let reversals = 0;
  for (let i = 2; i < resampled.length; i++) {
    const v1x = resampled[i - 1].x - resampled[i - 2].x, v1y = resampled[i - 1].y - resampled[i - 2].y;
    const v2x = resampled[i].x - resampled[i - 1].x, v2y = resampled[i].y - resampled[i - 1].y;
    const l1 = Math.hypot(v1x, v1y), l2 = Math.hypot(v2x, v2y);
    if (l1 > 1 && l2 > 1 && (v1x * v2x + v1y * v2y) / (l1 * l2) < -0.32) reversals++;
  }
  if (reversals >= 3 && totalLen > bboxDiag * 2.15) {
    const hitCounts = new Map();
    for (const p of resampled) {
      const h = hitTest(p.x, p.y);
      if (h) hitCounts.set(h.id, (hitCounts.get(h.id) || 0) + 1);
    }
    let bestId = null, bestCnt = 0;
    for (const [id, cnt] of hitCounts.entries()) {
      if (cnt > bestCnt) { bestCnt = cnt; bestId = id; }
    }
    if (bestId) {
      const lbl = engine.nodes.get(bestId)?.label || bestId;
      engine.deleteNode(bestId);
      showToast(`Gạch xóa: đã xóa ${lbl}`);
    }
    return;
  }

  // Circle through 1/2/3+ existing points
  if (endDist < Math.max(32, bboxDiag * 0.42) && totalLen > bboxDiag * 1.95) {
    let sx = 0, sy = 0;
    for (const p of pts) { sx += p.x; sy += p.y; }
    const cx = sx / pts.length, cy = sy / pts.length;
    let sumR = 0;
    for (const p of pts) sumR += Math.hypot(p.x - cx, p.y - cy);
    const meanR = sumR / pts.length;
    let varR = 0;
    for (const p of pts) {
      const diff = Math.hypot(p.x - cx, p.y - cy) - meanR;
      varR += diff * diff;
    }
    const stdR = Math.sqrt(varR / pts.length);
    if (meanR > 12 && stdR / meanR < 0.36) {
      const rimTol = Math.max(20, Math.min(34, meanR * 0.24)) + (uiState.lastPointerType === 'touch' ? 6 : 0);
      const rimHits = [];
      for (const id of engine.order) {
        const n = engine.nodes.get(id);
        if (!n || !n.style.visible || !n.result.defined || n.result.value.kind !== 'point') continue;
        const sp = camera.worldToScreen(n.result.value.x, n.result.value.y, { x: 0, y: 0 });
        let minD = Infinity;
        for (let i = 0; i < pts.length; i += 2) {
          const d = Math.hypot(sp.x - pts[i].x, sp.y - pts[i].y);
          if (d < minD) minD = d;
        }
        const lastD = Math.hypot(sp.x - last.x, sp.y - last.y);
        if (lastD < minD) minD = lastD;
        if (minD <= rimTol) rimHits.push({ node: n, d: minD });
      }
      rimHits.sort((a, b) => a.d - b.d);

      if (rimHits.length >= 3) {
        let chosen3 = null;
        for (let i = 0; i < rimHits.length - 2 && !chosen3; i++) {
          for (let j = i + 1; j < rimHits.length - 1 && !chosen3; j++) {
            for (let k = j + 1; k < rimHits.length && !chosen3; k++) {
              if (circumcircleOf(rimHits[i].node.result.value, rimHits[j].node.result.value, rimHits[k].node.result.value).defined) {
                chosen3 = [rimHits[i].node, rimHits[j].node, rimHits[k].node];
              }
            }
          }
        }
        if (chosen3) {
          const [nA, nB, nC] = chosen3;
          engine.addNode({ type: 'circumcircle', deps: [nA.id, nB.id, nC.id], label: `(${nA.label}${nB.label}${nC.label})` });
          showToast(`Đường tròn đi qua (${nA.label}${nB.label}${nC.label})`);
          return;
        }
      }

      if (rimHits.length === 2) {
        const [nA, nB] = [rimHits[0].node, rimHits[1].node];
        const pA = nA.result.value, pB = nB.result.value;
        const cWorld = camera.screenToWorld(cx, cy, { x: 0, y: 0 });
        const dx = pB.x - pA.x, dy = pB.y - pA.y, len = Math.hypot(dx, dy);
        if (len >= EPS) {
          const mx = (pA.x + pB.x) * 0.5, my = (pA.y + pB.y) * 0.5;
          const nx = -dy / len, ny = dx / len;
          const t = (cWorld.x - mx) * nx + (cWorld.y - my) * ny;
          engine.addNode({ type: 'circle_2pt', deps: [nA.id, nB.id], params: { t }, label: `(${nA.label}${nB.label})` });
          showToast(`Đường tròn đi qua ${nA.label}, ${nB.label}`);
          return;
        }
      }

      if (rimHits.length === 1) {
        const rimNode = rimHits[0].node;
        const centerHit = hitTest(cx, cy, (n) => n.result.defined && n.result.value.kind === 'point' && n.id !== rimNode.id);
        const centerNode = centerHit || engine.addNode({
          type: 'free_point',
          params: camera.screenToWorld(cx, cy, { x: 0, y: 0 }),
          recordHistory: true,
        });
        engine.addNode({ type: 'circle_cp', deps: [centerNode.id, rimNode.id], recordHistory: Boolean(centerHit) });
        showToast(`Đường tròn tâm ${centerNode.label} đi qua ${rimNode.label}`);
        return;
      }

      const centerNode = resolveSmartPointAt(cx, cy, true);
      const cPos = camera.worldToScreen(centerNode.result.value.x, centerNode.result.value.y, { x: 0, y: 0 });
      const edgeNode = resolveSmartPointAt(cPos.x + meanR, cPos.y, false);
      const cNode = engine.addNode({ type: 'circle_cp', deps: [centerNode.id, edgeNode.id], recordHistory: false });
      showToast(`Nhận diện Đường tròn ${cNode.label}`);
      return;
    }
  }

  if (endDist >= 14) {
    const p1 = resolveSmartPointAt(first.x, first.y, true);
    const p2 = resolveSmartPointAt(last.x, last.y, false);
    if (p1.id !== p2.id) {
      engine.addNode({ type: 'segment', deps: [p1.id, p2.id], recordHistory: false });
      showToast(`Đoạn thẳng ${p1.label}${p2.label}`);
    }
  }
}


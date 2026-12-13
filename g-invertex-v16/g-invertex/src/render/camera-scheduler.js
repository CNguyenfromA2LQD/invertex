import { state } from '../app/state.js';

// =========================================================================
// 4. CAMERA, 30FPS SCHEDULER & COMPASS-ACCURATE ROUGH RENDERER
// =========================================================================
export class Camera {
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

export const FPS_STEPS = [15, 24, 30, 45, 60, 90, 120, 144, 165];
state.targetFps = 30;

export class RenderScheduler {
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
    if (now - this.lastRenderTime < state.frameInterval) {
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

export function hashId(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function makeRng(seed) {
  let a = seed || 1;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function drawRoughSegment(ctx, x1, y1, x2, y2, seed, isDashed) {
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

export function drawRoughCircle(ctx, cx, cy, r, seed, isDashed) {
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

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  state.frameInterval = 1000 / state.targetFps;
}

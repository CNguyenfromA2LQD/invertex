import { camera, canvas, ctx, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';
import { EPS } from '../core/math.js';
import { tmpPt1, tmpPt2 } from './renderer.js';
import { resolveCanvasColor } from './axes.js';
import { handleToolClick, showToast, syncUI, updateHint } from '../tools/interaction.js';
import { closeStylePopover } from '../ui/controls.js';
import { renderStudioPreview } from '../studio/latex-studio.js';

export function drawFilledPolygonsPass() {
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

export function drawMeasurementsPass() {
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

export function drawCropOverlay() {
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

export function drawMarqueeSelection() {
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

export function segIntersectsRect(x1, y1, x2, y2, minX, minY, maxX, maxY, isRay = false) {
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

export function collectNodesInRect(minX, minY, maxX, maxY, includeHidden = false) {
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

export function drawVisDragOverlay() {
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

export function finalizeVisDrag() {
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

export function updateMarqueeSelectionSet() {
  const m = uiState.marquee;
  const minX = Math.min(m.x0, m.x1), maxX = Math.max(m.x0, m.x1);
  const minY = Math.min(m.y0, m.y1), maxY = Math.max(m.y0, m.y1);
  uiState.multiSelected.clear();
  if (m.baseSelected) { for (const bid of m.baseSelected) uiState.multiSelected.add(bid); }
  const found = collectNodesInRect(minX, minY, maxX, maxY, false);
  for (const id of found) uiState.multiSelected.add(id);
  updateBulkDeleteBtn();
}

export function finalizeCropDrag() {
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

export function finalizeMarqueeSelection() {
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

export function updateBulkDeleteBtn() {
  const btn = document.getElementById('btnBulkDelete');
  if (!btn) return;
  const cnt = uiState.multiSelected.size;
  btn.classList.toggle('visible', cnt > 0);
  if (cnt > 0) btn.textContent = `🗑 Xóa ${cnt} đối tượng`;
}

export function deleteMultiSelected() {
  if (!uiState.multiSelected.size) return;
  const removed = engine.deleteNodesBulk(uiState.multiSelected);
  uiState.multiSelected.clear();
  updateBulkDeleteBtn();
  closeStylePopover();
  syncUI();
  scheduler.requestRender();
  if (removed > 0) showToast(`Đã xóa ${removed} đối tượng (Ctrl+Z để hoàn tác)`);
}

export const touchMagnifier = { active: false, x: 0, y: 0, snapped: false };
state.mobileLoupeEnabled = true;
export function drawTouchMagnifier() {
  if (!state.mobileLoupeEnabled || !touchMagnifier.active || uiState.lastPointerType !== 'touch') return;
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

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
}

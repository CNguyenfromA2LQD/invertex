import { camera, ctx, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { onEvent } from '../app/events.js';
import { state } from '../app/state.js';
import { EPS, angleBisectorOf, apolloniusCircleOf, asLine, circumcircleOf, dist, eulerCircleOf, excircleOf, extAngleBisectorOf, feuerbachPointOf, footOfPerpendicular, incircleOf, lineFromTwoPoints, mixtilinearExcircleOf, mixtilinearIncircleOf, orthocenterOf, parallelLine, perpBisectorOf, perpendicularLine, translateShape } from '../core/math.js';
import { drawRoughCircle, drawRoughSegment, hashId } from './camera-scheduler.js';
import { drawCoordinateAxes, resolveCanvasColor } from './axes.js';
import { drawCropOverlay, drawFilledPolygonsPass, drawMarqueeSelection, drawMeasurementsPass, drawTouchMagnifier, drawVisDragOverlay } from './overlays.js';
import { updateComparePanelLive } from '../tools/compare.js';
import { customMacros } from '../tools/macros.js';
import { customThemePrefs } from '../ui/theme-mod.js';
import { drawFreeInkPass } from '../annotations/ink-images.js';
import { drawEraserCursor } from '../annotations/overlay-cards.js';
import { customGhostColor } from '../ui/dark-mode.js';

// =========================================================================
// 5. CANVAS RENDERER, SMART SNAPPING & FREEHAND SKETCH RECOGNIZER
// =========================================================================
export const tmpPt1 = { x: 0, y: 0 };
export const tmpPt2 = { x: 0, y: 0 };

export const DASH_PATTERNS = [
  [],                // 0: Nét liền
  [12, 5],           // 1: Đứt dài
  [7, 5],            // 2: Đứt vừa
  [10, 4, 2, 4],     // 3: Chấm gạch
  [2, 4],            // 4: Chấm rời
];

export const OLYMPIAD_COLORS = [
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

export function getDashArray(style) {
  const idx = style.dashStyle !== undefined ? style.dashStyle : (style.dashed ? 2 : 0);
  return DASH_PATTERNS[idx] || [];
}

state.renderFrameBudget = 4; // 1..12 (v11 user-tunable draw/compute budget)
export function triggerDraftingAnim(node) {
  if (!uiState.draftingAnim || !node) return;
  const baseDur = node.type === 'mixtilinear_in' ? 520 : 320;
  const factor = Math.max(0.35, Math.min(2.2, state.renderFrameBudget / 4));
  uiState.activeAnims.set(node.id, { start: performance.now(), dur: Math.round(baseDur * factor) });
  scheduler.requestRender();
}

export function drawGrid() {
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

export function getInfiniteLineScreenEndpoints(line) {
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

export function getRayScreenEndpoints(ray) {
  const dx = ray.through.x - ray.origin.x;
  const dy = ray.through.y - ray.origin.y;
  const len = Math.hypot(dx, dy) || 1;
  const span = Math.max(camera.width, camera.height) / camera.scale * 2.5;
  const farPt = { x: ray.origin.x + (dx / len) * span, y: ray.origin.y + (dy / len) * span };
  camera.worldToScreen(ray.origin.x, ray.origin.y, tmpPt1);
  camera.worldToScreen(farPt.x, farPt.y, tmpPt2);
}

export function drawGhostLine(lineVal) {
  if (!lineVal) return;
  getInfiniteLineScreenEndpoints(lineVal);
  ctx.beginPath();
  ctx.moveTo(tmpPt1.x, tmpPt1.y);
  ctx.lineTo(tmpPt2.x, tmpPt2.y);
  ctx.stroke();
}

export function drawGhostCircle(cVal) {
  if (!cVal || !cVal.center || !Number.isFinite(cVal.radius)) return;
  const cp = camera.worldToScreen(cVal.center.x, cVal.center.y, { x: 0, y: 0 });
  const sr = cVal.radius * camera.scale;
  if (sr > 2 && sr < 25000) {
    ctx.beginPath();
    ctx.arc(cp.x, cp.y, sr, 0, Math.PI * 2);
    ctx.stroke();
  }
}

export function drawGhostAngleLive(pAw, pBw, pCw, color = 'rgba(180, 83, 9, 0.85)') {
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

state.ghostPreviewMode = 'full'; // 'full' | 'light' | 'off'
export function drawGhostPreview() {
  if (!uiState.cursorActive || state.ghostPreviewMode === 'off') return;
  const tool = uiState.tool;
  const targetScreen = uiState.snapTarget ? uiState.snapTarget.screenPt : uiState.cursorScreen;
  const mouseW = uiState.snapTarget
    ? uiState.snapTarget.worldPt
    : camera.screenToWorld(targetScreen.x, targetScreen.y, { x: 0, y: 0 });

  // v13 Phase 3: Live Ghost Preview for Custom Macros (when picking final point input)
  if (state.ghostPreviewMode === 'full' && tool && tool.startsWith('macro:')) {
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
            else if (st.type === 'incenter' && gv(0) && gv(1) && gv(2)) { const r = incircleOf(gv(0), gv(1), gv(2)); if (r.defined) out = { kind: 'point', x: r.value.center.x, y: r.value.center.y }; }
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
  if (tool === 'cmp_angle' && typeof state.comparePickBuf !== 'undefined' && state.comparePickBuf.pts && state.comparePickBuf.pts.length === 2) {
    const nA = engine.nodes.get(state.comparePickBuf.pts[0]);
    const nB = engine.nodes.get(state.comparePickBuf.pts[1]);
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
        } else if (state.ghostPreviewMode === 'full' && tool === 'circumcircle') {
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

export function drawLiveSketchTrail() {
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

export function drawSnapIndicator() {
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
export function parseLabelSegments(label) {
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

export function drawFormattedLabel(ctx, label, x, y, baseFont, subFont, fillStyle) {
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

export function formatLabelHtml(label) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  return parseLabelSegments(label)
    .map((seg) => (seg.sub ? `<sub style="font-size:0.72em;">${esc(seg.text)}</sub>` : esc(seg.text)))
    .join('');
}

export function formatLabelSvgTspans(label) {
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

export function renderCanvas() {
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
    drawEraserCursor();

  // Pass 4: Touch Magnifier Loupe & Marquee Selection Rectangle
  drawTouchMagnifier();
  drawMarqueeSelection();
  drawCropOverlay();
  drawVisDragOverlay();

  // Sync Live Comparison Panel values if open
  updateComparePanelLive();
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  onEvent('node:created', triggerDraftingAnim);
}

import { camera, engine } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { EPS, circumcircleOf, dist, intersectShapes, projectParamOnShape } from '../core/math.js';
import { tmpPt1, tmpPt2 } from './renderer.js';
import { showToast } from '../tools/interaction.js';

export function hitTestPointLabel(sx, sy) {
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

export function hitTest(sx, sy, filterFn = null) {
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

export function findSmartSnap(sx, sy) {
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

export function resolveSmartPointAt(sx, sy, recordHistory = true) {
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

export function recognizeAndApplySketch(pts) {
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


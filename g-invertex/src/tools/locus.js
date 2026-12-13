import { engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { registerLocusSolver } from '../core/engine.js';

import { showToast, syncUI, updateHint } from './interaction.js';

// === v14: LOCUS ENGINE (1 or Multiple Driver Points + Asymptote Break) ===
export function computeLocusPolylines(targetId, driverIds, engRef) {
  const tNode = engRef.nodes.get(targetId);
  const drivers = driverIds.map((id) => engRef.nodes.get(id)).filter((d) => d && (d.type === 'point_on_object' || d.type === 'free_point'));
  if (!tNode || !drivers.length) return [];

  // Backup driver params & prevPos
  const backups = drivers.map((d) => ({ node: d, params: JSON.parse(JSON.stringify(d.params || {})) }));
  const prevPosBackup = new Map();
  for (const n of engRef.nodes.values()) {
    prevPosBackup.set(n.id, n.prevPos ? { ...n.prevPos } : null);
  }

  const polylines = [];
  const evalDriverRange = (drv) => {
    if (drv.type === 'point_on_object') {
      const host = engRef.nodes.get(drv.deps[0]);
      const hk = host && host.result.defined ? host.result.value.kind : '';
      if (hk === 'circle') return { kind: 't', min: 0, max: Math.PI * 2, closed: true };
      if (hk === 'segment') return { kind: 't', min: 0, max: 1, closed: false };
      if (hk === 'ray') return { kind: 't', min: 0, max: 12, closed: false };
      return { kind: 't', min: -12, max: 12, closed: false };
    }
    // Free point: sample a circle around its current position if used as driver
    return { kind: 'free_x', cx: drv.params.x, cy: drv.params.y, min: -6, max: 6, closed: false };
  };

  const setDriverVal = (drv, range, v) => {
    if (range.kind === 't') drv.params.param = v;
    else drv.params.x = range.cx + v;
  };

  try {
    if (drivers.length === 1) {
      const d0 = drivers[0], r0 = evalDriverRange(d0);
      const steps = 260;
      let curPoly = [];
      for (let i = 0; i <= steps; i++) {
        const v = r0.min + ((r0.max - r0.min) * i) / steps;
        setDriverVal(d0, r0, v);
        for (const id of engRef.order) {
          const n = engRef.nodes.get(id);
          if (n && n.type !== 'locus') engRef.evaluateNode(n);
        }
        if (tNode.result.defined && tNode.result.value.kind === 'point') {
          const pt = { x: tNode.result.value.x, y: tNode.result.value.y };
          if (curPoly.length > 0 && Math.hypot(pt.x - curPoly[curPoly.length - 1].x, pt.y - curPoly[curPoly.length - 1].y) > 4.5) {
            if (curPoly.length >= 2) polylines.push(curPoly);
            curPoly = [pt];
          } else {
            curPoly.push(pt);
          }
        } else if (curPoly.length >= 2) {
          polylines.push(curPoly);
          curPoly = [];
        }
      }
      if (curPoly.length >= 2) polylines.push(curPoly);
    } else {
      // Multiple drivers: family of curves (bounded sample budget for smooth performance)
      const d0 = drivers[0], r0 = evalDriverRange(d0);
      const d1 = drivers[1], r1 = evalDriverRange(d1);
      const outerSteps = 10, innerSteps = 80;
      for (let o = 0; o <= outerSteps; o++) {
        setDriverVal(d1, r1, r1.min + ((r1.max - r1.min) * o) / outerSteps);
        let curPoly = [];
        for (let i = 0; i <= innerSteps; i++) {
          setDriverVal(d0, r0, r0.min + ((r0.max - r0.min) * i) / innerSteps);
          for (const id of engRef.order) {
            const n = engRef.nodes.get(id);
            if (n && n.type !== 'locus') engRef.evaluateNode(n);
          }
          if (tNode.result.defined && tNode.result.value.kind === 'point') {
            const pt = { x: tNode.result.value.x, y: tNode.result.value.y };
            if (curPoly.length > 0 && Math.hypot(pt.x - curPoly[curPoly.length - 1].x, pt.y - curPoly[curPoly.length - 1].y) > 5) {
              if (curPoly.length >= 2) polylines.push(curPoly);
              curPoly = [pt];
            } else curPoly.push(pt);
          } else if (curPoly.length >= 2) {
            polylines.push(curPoly); curPoly = [];
          }
        }
        if (curPoly.length >= 2) polylines.push(curPoly);
      }
    }
  } finally {
    for (const b of backups) b.node.params = b.params;
    for (const [id, pp] of prevPosBackup.entries()) {
      const n = engRef.nodes.get(id);
      if (n) n.prevPos = pp;
    }
    for (const id of engRef.order) {
      const n = engRef.nodes.get(id);
      if (n && n.type !== 'locus') engRef.evaluateNode(n);
    }
  }
  return polylines;
}

export function finalizeLocusSelection() {
  if (uiState.selection.length < 2) {
    showToast('Cần chọn 1 điểm quỹ tích và ít nhất 1 điểm di chuyển');
    return;
  }
  const created = engine.addNode({
    type: 'locus',
    deps: [...uiState.selection],
    label: '',
    style: { color: '#7c3aed', hideLabel: true },
  });
  uiState.selection = [];
  document.getElementById('btnConfirmLocus').classList.remove('visible');
  updateHint();
  syncUI(); scheduler.requestRender();
  showToast('Đã vẽ quỹ tích động (tự cập nhật khi kéo hình)');
  return created;
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  registerLocusSolver(computeLocusPolylines);
  document.getElementById('btnConfirmLocus').addEventListener('click', finalizeLocusSelection);
}

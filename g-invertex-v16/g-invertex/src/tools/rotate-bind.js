import { engine, scheduler } from '../app/context.js';
import { state } from '../app/state.js';
import { parseAngleExpression } from '../core/expr-parser.js';
import { triggerDraftingAnim } from '../render/renderer.js';

import { showToast, syncUI } from './interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { buildPointLabelMapForExpr } from './expr-dialogs.js';

// === v13 Phase 3: Rotate Shape, Move Connected Component & Bind Point Property ===
export function createRotateShapeNode(srcId, centerId, rawExpr, dir) {
  const ptMap = buildPointLabelMapForExpr();
  const parsed = parseAngleExpression(rawExpr, ptMap);
  if (!parsed || !parsed.ok) return { ok: false, error: parsed?.error || 'Biểu thức góc quay không hợp lệ' };
  const deps = Array.from(new Set([srcId, centerId, ...Array.from(parsed.pointIds || [])]));
  const src = engine.nodes.get(srcId);
  const isPt = src?.result?.value?.kind === 'point';
  const node = engine.addNode({
    type: 'rotate_shape_expr',
    deps,
    params: { srcId, centerId, angRaw: rawExpr.trim(), angAst: parsed.ast, dir: dir === -1 ? -1 : 1 },
    label: isPt && src.label ? `${src.label}'` : '',
    style: { hideLabel: !isPt },
  });
  return { ok: true, node };
}

export function openRotateShapeModal(srcId, centerId) {
  let dir = 1;
  const cLbl = engine.nodes.get(centerId)?.label || 'O';
  openModal(
    `⟳ Phép quay tâm ${cLbl}`,
    `<div style="display:flex; flex-direction:column; gap:10px;">
      <label style="font-size:var(--fs-md);">Góc quay (số độ hoặc biểu thức động, vd: <code>60</code>, <code>90</code>, <code>goc(A,B,C)</code>):
        <input type="text" id="rotShapeAngInput" class="expr-input" value="60" style="margin-top:4px;" />
      </label>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn primary" id="rotShapeCcw" style="flex:1;">↺ Ngược chiều KĐH</button>
        <button type="button" class="btn" id="rotShapeCw" style="flex:1;">↻ Cùng chiều KĐH</button>
      </div>
    </div>`,
    [
      {
        label: 'Thực hiện phép quay',
        primary: true,
        onClick: () => {
          const raw = document.getElementById('rotShapeAngInput').value.trim();
          const res = createRotateShapeNode(srcId, centerId, raw, dir);
          if (!res.ok) { showToast(res.error); return; }
          triggerDraftingAnim(res.node);
          closeModal();
          syncUI(); scheduler.requestRender();
          showToast(`Đã quay đối tượng quanh ${cLbl} góc ${raw}`);
        },
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  const ccw = document.getElementById('rotShapeCcw'), cw = document.getElementById('rotShapeCw');
  ccw.addEventListener('click', () => { dir = 1; ccw.classList.add('primary'); cw.classList.remove('primary'); });
  cw.addEventListener('click', () => { dir = -1; cw.classList.add('primary'); ccw.classList.remove('primary'); });
}

export function collectConnectedFreePoints(startId) {
  const visited = new Set();
  const freePts = new Set();
  const queue = [startId];
  while (queue.length) {
    const cur = queue.shift();
    if (visited.has(cur)) continue;
    visited.add(cur);
    const n = engine.nodes.get(cur);
    if (!n) continue;
    if (n.type === 'free_point') freePts.add(cur);
    for (const d of (n.deps || [])) { if (!visited.has(d)) queue.push(d); }
    if (n.children) { for (const ch of n.children) { if (!visited.has(ch)) queue.push(ch); } }
  }
  return freePts;
}

export function isAncestorInDag(ancestorId, nodeId) {
  if (ancestorId === nodeId) return true;
  const visited = new Set();
  const stack = [nodeId];
  while (stack.length) {
    const cur = stack.pop();
    if (cur === ancestorId) return true;
    if (visited.has(cur)) continue;
    visited.add(cur);
    const n = engine.nodes.get(cur);
    if (n && n.deps) { for (const d of n.deps) stack.push(d); }
  }
  return false;
}

export function bindPointToTarget(freePointId, targetPointId) {
  const fp = engine.nodes.get(freePointId);
  const tp = engine.nodes.get(targetPointId);
  if (!fp || !tp || fp.id === tp.id) return { ok: false, error: 'Cần chọn 2 điểm phân biệt' };
  if (fp.type !== 'free_point') return { ok: false, error: 'Điểm nguồn phải là điểm tự do' };
  if (isAncestorInDag(freePointId, targetPointId)) {
    return { ok: false, error: `Không thể gán ${fp.label} theo ${tp.label} vì ${tp.label} đang phụ thuộc vào ${fp.label} (tránh vòng lặp DAG)` };
  }
  engine.pushHistory();
  fp.params = { _prevFree: { x: fp.params.x, y: fp.params.y }, boundTo: targetPointId };
  fp.type = 'bound_point';
  fp.deps = [targetPointId];
  tp.children.add(freePointId);
  // Ensure topological order: freePointId appears after targetPointId
  const ti = engine.order.indexOf(targetPointId);
  const fi = engine.order.indexOf(freePointId);
  if (fi !== -1 && ti !== -1 && fi < ti) {
    engine.order.splice(fi, 1);
    engine.order.splice(engine.order.indexOf(targetPointId) + 1, 0, freePointId);
  }
  engine.evaluateAll();
  return { ok: true, msg: `Đã gán ${fp.label} chạy theo tính chất của ${tp.label} (bấm lại ${fp.label} để gỡ)` };
}

export function unbindPointProperty(boundId) {
  const bp = engine.nodes.get(boundId);
  if (!bp || bp.type !== 'bound_point') return false;
  engine.pushHistory();
  for (const d of bp.deps) {
    const p = engine.nodes.get(d);
    if (p && p.children) p.children.delete(boundId);
  }
  const curPos = bp.result.defined ? bp.result.value : (bp.params._prevFree || { x: 0, y: 0 });
  bp.type = 'free_point';
  bp.deps = [];
  bp.params = { x: curPos.x, y: curPos.y };
  engine.evaluateAll();
  showToast(`Đã gỡ ràng buộc — ${bp.label} trở lại thành điểm tự do`);
  return true;
}

export const GHOST_MODE_KEY = 'ginvertex_ghost_mode';

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('ghostModeSelect').addEventListener('change', (e) => {
    state.ghostPreviewMode = e.target.value || 'full';
    try { localStorage.setItem(GHOST_MODE_KEY, state.ghostPreviewMode); } catch (_) {}
    showToast(state.ghostPreviewMode === 'off' ? 'Đã tắt đường dự kiến' : (state.ghostPreviewMode === 'light' ? 'Đường dự kiến: Chế độ nhẹ' : 'Đường dự kiến: Đầy đủ'));
  });
}

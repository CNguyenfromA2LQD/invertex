import { engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { parseAngleExpression, parsePowerExpression } from '../core/expr-parser.js';
import { triggerDraftingAnim } from '../render/renderer.js';

import { showToast, syncUI, updateHint } from './interaction.js';
import { closeModal, openModal } from '../export/exporters.js';

export function buildPointLabelMapForExpr() {
  const list = [];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (n && n.label && n.result.defined && n.result.value.kind === 'point') {
      list.push({ label: n.label, id: n.id });
    }
  }
  return list.sort((a, b) => b.label.length - a.label.length);
}

export function buildRegularPolygonNodes(aId, bId, nSides, dir) {
  const n = Math.max(3, Math.min(24, Math.round(Number(nSides) || 5)));
  const d = dir === -1 ? -1 : 1;
  const verts = [aId, bId];
  for (let k = 2; k < n; k++) {
    const vn = engine.addNode({
      type: 'reg_poly_vertex',
      deps: [aId, bId],
      params: { n, k, dir: d },
      recordHistory: k === 2,
    });
    verts.push(vn.id);
  }
  for (let i = 0; i < n; i++) {
    engine.addNode({
      type: 'segment',
      deps: [verts[i], verts[(i + 1) % n]],
      label: '',
      style: { hideLabel: true },
      recordHistory: false,
    });
  }
  return verts;
}

export function openRegularPolygonModal(aId, bId) {
  let dir = 1;
  openModal(
    '⬠ Dựng Đa giác đều',
    `<div style="display:flex; flex-direction:column; gap:10px;">
      <label style="font-size:var(--fs-md);">Số cạnh <strong>n</strong> (3 – 24):
        <input type="number" id="regPolyN" class="expr-input" min="3" max="24" value="5" style="margin-top:4px;" />
      </label>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn primary" id="regPolyCcw" style="flex:1;">↺ Ngược chiều KĐH</button>
        <button type="button" class="btn" id="regPolyCw" style="flex:1;">↻ Cùng chiều KĐH</button>
      </div>
    </div>`,
    [
      {
        label: 'Dựng đa giác',
        primary: true,
        onClick: () => {
          const n = Number(document.getElementById('regPolyN').value) || 5;
          buildRegularPolygonNodes(aId, bId, n, dir);
          closeModal();
          syncUI(); scheduler.requestRender();
          showToast(`Đã dựng đa giác đều ${Math.max(3, Math.min(24, Math.round(n)))} cạnh (động theo A, B)`);
        },
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  const ccw = document.getElementById('regPolyCcw'), cw = document.getElementById('regPolyCw');
  ccw.addEventListener('click', () => { dir = 1; ccw.classList.add('primary'); cw.classList.remove('primary'); });
  cw.addEventListener('click', () => { dir = -1; cw.classList.add('primary'); ccw.classList.remove('primary'); });
}

export function createDirectedAngleRay(aId, bId, rawExpr, dir) {
  const ptMap = buildPointLabelMapForExpr();
  const parsed = parseAngleExpression(rawExpr, ptMap);
  if (!parsed || !parsed.ok) return { ok: false, error: parsed?.error || 'Biểu thức góc không hợp lệ' };
  const extraDeps = Array.from(parsed.pointIds || []);
  const deps = Array.from(new Set([aId, bId, ...extraDeps]));
  const srcA = engine.nodes.get(aId);
  const rotPt = engine.addNode({
    type: 'rotate_point_expr',
    deps,
    params: { ptId: aId, centerId: bId, angRaw: rawExpr.trim(), angAst: parsed.ast, dir: dir === -1 ? -1 : 1 },
    label: srcA && srcA.label ? `${srcA.label}'` : undefined,
  });
  const rayNode = engine.addNode({
    type: 'ray',
    deps: [bId, rotPt.id],
    label: '',
    style: { hideLabel: true },
    recordHistory: false,
  });
  return { ok: true, rotPt, rayNode };
}

export function openDirectedAngleModal(aId, bId) {
  let dir = 1;
  openModal(
    '∡ Tạo Góc có hướng động',
    `<div style="display:flex; flex-direction:column; gap:10px;">
      <label style="font-size:var(--fs-md);">Số đo góc (độ hoặc biểu thức động, vd: <code>60</code>, <code>goc(A,B,C)</code>, <code>goc(A,B,C)/2</code>):
        <input type="text" id="dirAngleInput" class="expr-input" value="60" style="margin-top:4px;" />
      </label>
      <div style="display:flex; gap:8px;">
        <button type="button" class="btn primary" id="dirAngCcw" style="flex:1;">↺ Ngược chiều KĐH</button>
        <button type="button" class="btn" id="dirAngCw" style="flex:1;">↻ Cùng chiều KĐH</button>
      </div>
    </div>`,
    [
      {
        label: 'Tạo tia góc',
        primary: true,
        onClick: () => {
          const raw = document.getElementById('dirAngleInput').value.trim();
          const res = createDirectedAngleRay(aId, bId, raw, dir);
          if (!res.ok) { showToast(res.error); return; }
          closeModal();
          syncUI(); scheduler.requestRender();
          showToast(`Đã tạo tia góc động (${raw})`);
        },
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  const ccw = document.getElementById('dirAngCcw'), cw = document.getElementById('dirAngCw');
  ccw.addEventListener('click', () => { dir = 1; ccw.classList.add('primary'); cw.classList.remove('primary'); });
  cw.addEventListener('click', () => { dir = -1; cw.classList.add('primary'); ccw.classList.remove('primary'); });
}

export function createCircleRadiusExpr(centerId, rawExpr) {
  const ptMap = buildPointLabelMapForExpr();
  const parsed = parsePowerExpression(rawExpr, ptMap);
  if (!parsed || !parsed.ok) return { ok: false, error: parsed?.error || 'Biểu thức bán kính không hợp lệ' };
  const deps = Array.from(new Set([centerId, ...Array.from(parsed.pointIds || [])]));
  const node = engine.addNode({
    type: 'circle_radius_expr',
    deps,
    params: { centerId, rRaw: rawExpr.trim(), rAst: parsed.ast },
  });
  return { ok: true, node };
}

export function openCircleRadiusModal(centerId) {
  const cLbl = engine.nodes.get(centerId)?.label || 'O';
  openModal(
    `⊙ Đường tròn tâm ${cLbl} biết bán kính`,
    `<div style="display:flex; flex-direction:column; gap:10px;">
      <label style="font-size:var(--fs-md);">Nhập bán kính (số thực hoặc biểu thức động, vd: <code>3</code>, <code>AB</code>, <code>AB/2</code>):
        <input type="text" id="circRadInput" class="expr-input" value="3" style="margin-top:4px;" />
      </label>
      <button type="button" class="btn" id="btnPickSegForRad">📏 Hoặc chọn trực tiếp 1 đoạn thẳng trên hình</button>
    </div>`,
    [
      {
        label: 'Dựng đường tròn',
        primary: true,
        onClick: () => {
          const raw = document.getElementById('circRadInput').value.trim();
          const res = createCircleRadiusExpr(centerId, raw);
          if (!res.ok) { showToast(res.error); return; }
          triggerDraftingAnim(res.node);
          closeModal();
          syncUI(); scheduler.requestRender();
          showToast(`Đã dựng đường tròn tâm ${cLbl}, R = ${raw}`);
        },
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  document.getElementById('btnPickSegForRad').addEventListener('click', () => {
    closeModal();
    uiState.selection = [centerId];
    uiState.circleRadPickSeg = true;
    updateHint(`Đường tròn tâm ${cLbl}: Bấm vào một đoạn thẳng trên hình để lấy bán kính động`);
  });
}


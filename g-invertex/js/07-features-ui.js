'use strict';

// =========================================================================
// 10. v10: DYNAMIC FPS, TOUCH GESTURES, LIVE COMPARISON & MOBILE UX
// =========================================================================
const FPS_STORAGE_KEY = 'olympiad_dgs_target_fps';
const multiTapState = { maxFingers: 0, startTime: 0, moved: false, startPos: null };
let longPressTimer = null;

function cancelLongPressTimer() {
  if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
}

function startLongPressTimer(sx, sy) {
  cancelLongPressTimer();
  longPressTimer = setTimeout(() => {
    longPressTimer = null;
    if (multiTapState.moved || uiState.activePointers.size !== 1) return;
    const hit = hitTest(sx, sy);
    if (hit && typeof openStylePopover === 'function') {
      uiState.draggingId = null;
      uiState.isPanning = false;
      touchMagnifier.active = false;
      openStylePopover(hit, sx, sy);
      scheduler.requestRender();
    }
  }, 450);
}

const FRAME_BUDGET_STORAGE_KEY = 'olympiad_dgs_frame_budget';

function getFpsTierLabel(fps) {
  if (fps <= 20) return 'Tiết kiệm pin';
  if (fps <= 35) return 'Cân bằng';
  if (fps <= 65) return 'Mượt cao';
  return 'Siêu mượt';
}

function setTargetFps(fps, shouldSync = true) {
  const clamped = Math.max(10, Math.min(165, Math.round(Number(fps) || 30)));
  targetFps = clamped;
  frameInterval = targetFps >= 144 ? 0 : (1000 / targetFps);
  const sel = document.getElementById('fpsSelect');
  if (sel) {
    const nearest = FPS_STEPS.reduce((a, b) => Math.abs(b - targetFps) < Math.abs(a - targetFps) ? b : a, 30);
    sel.value = String(nearest);
  }
  const slider = document.getElementById('fpsSlider');
  if (slider) slider.value = String(targetFps);
  const sVal = document.getElementById('fpsSliderVal');
  if (sVal) sVal.textContent = `${targetFps} fps · ${getFpsTierLabel(targetFps)}`;
  const badge = document.getElementById('brandFpsBadge');
  if (badge) badge.textContent = `${targetFps}fps · VMO/IMO`;
  const mobFps = document.getElementById('mobFpsReadout');
  if (mobFps) mobFps.textContent = `${targetFps} fps`;
  const txt = document.getElementById('fpsStatus');
  if (txt) txt.textContent = `${targetFps}fps · Idle (0% CPU)`;
  try { localStorage.setItem(FPS_STORAGE_KEY, String(targetFps)); } catch (_) {}
  if (shouldSync && typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
}

function setRenderFrameBudget(val, shouldSync = true) {
  const clamped = Math.max(1, Math.min(12, Math.round(Number(val) || 4)));
  renderFrameBudget = clamped;
  const slider = document.getElementById('frameBudgetSlider');
  if (slider) slider.value = String(clamped);
  const lbl = document.getElementById('frameBudgetVal');
  if (lbl) {
    const desc = clamped <= 2 ? 'Nhẹ CPU' : (clamped <= 5 ? 'Chuẩn' : (clamped <= 8 ? 'Mịn cao' : 'Tối đa'));
    lbl.textContent = `Mức ${clamped} (${desc})`;
  }
  try { localStorage.setItem(FRAME_BUDGET_STORAGE_KEY, String(clamped)); } catch (_) {}
  if (shouldSync && typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
}

function stepFps(delta) {
  const idx = FPS_STEPS.indexOf(targetFps);
  const nextIdx = Math.max(0, Math.min(FPS_STEPS.length - 1, (idx === -1 ? 2 : idx) + delta));
  setTargetFps(FPS_STEPS[nextIdx], true);
  showToast(`Đã đặt giới hạn hiển thị: ${FPS_STEPS[nextIdx]} FPS`);
}

document.getElementById('fpsSelect').addEventListener('change', (e) => {
  setTargetFps(Number(e.target.value) || 30, true);
  showToast(`Đã đặt giới hạn hiển thị: ${targetFps} FPS`);
});
document.getElementById('btnFpsDown').addEventListener('click', () => stepFps(-1));
document.getElementById('btnFpsUp').addEventListener('click', () => stepFps(1));
document.getElementById('mobFpsDown').addEventListener('click', () => stepFps(-1));
document.getElementById('mobFpsUp').addEventListener('click', () => stepFps(1));

// --- 10.2 Live Comparison Engine (Distances & Angles) ---
let compareList = [];
let comparePickBuf = { kind: null, first: null, pts: [] };

function evalDistRef(ref) {
  if (!ref) return null;
  if (ref.type === 'seg') {
    const n = engine.nodes.get(ref.id);
    if (!n || !n.result.defined || n.result.value.kind !== 'segment') return null;
    const v = n.result.value;
    return Math.hypot(v.p2.x - v.p1.x, v.p2.y - v.p1.y);
  }
  if (ref.type === 'pts' && ref.ids && ref.ids.length === 2) {
    const n0 = engine.nodes.get(ref.ids[0]), n1 = engine.nodes.get(ref.ids[1]);
    if (!n0 || !n1 || !n0.result.defined || !n1.result.defined) return null;
    const p0 = n0.result.value, p1 = n1.result.value;
    if (p0.kind !== 'point' || p1.kind !== 'point') return null;
    return Math.hypot(p1.x - p0.x, p1.y - p0.y);
  }
  return null;
}

function evalAngleRef(ref) {
  if (!ref) return null;
  if (ref.type === 'angle_node') {
    const n = engine.nodes.get(ref.id);
    if (!n || !n.result.defined || n.result.value.kind !== 'measure_angle') return null;
    return n.result.value.deg;
  }
  if (ref.type === 'pts3' && ref.ids && ref.ids.length === 3) {
    const nA = engine.nodes.get(ref.ids[0]), nB = engine.nodes.get(ref.ids[1]), nC = engine.nodes.get(ref.ids[2]);
    if (!nA || !nB || !nC || !nA.result.defined || !nB.result.defined || !nC.result.defined) return null;
    const A = nA.result.value, B = nB.result.value, C = nC.result.value;
    if (A.kind !== 'point' || B.kind !== 'point' || C.kind !== 'point') return null;
    const ux = A.x - B.x, uy = A.y - B.y, vx = C.x - B.x, vy = C.y - B.y;
    const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
    if (lu <= EPS || lv <= EPS) return null;
    const dot = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
    return (Math.acos(dot) * 180) / Math.PI;
  }
  return null;
}

function classifyDistComparison(d1, d2) {
  const tol = 1e-4 * Math.max(1, d1, d2);
  if (Math.abs(d1 - d2) <= tol) return { cls: 'eq', text: '= Bằng nhau' };
  if (Math.abs(d1 - 2 * d2) <= tol) return { cls: 'dbl', text: 'Gấp đôi (a = 2b)' };
  if (Math.abs(d2 - 2 * d1) <= tol) return { cls: 'dbl', text: 'Một nửa (b = 2a)' };
  return { cls: 'ineq', text: d1 > d2 ? 'Cạnh 1 > Cạnh 2' : 'Cạnh 1 < Cạnh 2' };
}

function classifyAngleComparison(a1, a2) {
  const tol = 0.05;
  if (Math.abs(a1 - a2) <= tol) return { cls: 'eq', text: '= Bằng nhau' };
  if (Math.abs(a1 + a2 - 180) <= tol) return { cls: 'supp', text: 'Bù nhau (180° · Nội tiếp)' };
  if (Math.abs(a1 + a2 - 90) <= tol) return { cls: 'comp', text: 'Phụ nhau (90°)' };
  if (Math.abs(a1 - 2 * a2) <= tol) return { cls: 'dbl', text: 'Gấp đôi (∠1 = 2·∠2)' };
  if (Math.abs(a2 - 2 * a1) <= tol) return { cls: 'dbl', text: 'Gấp đôi (∠2 = 2·∠1)' };
  return { cls: 'ineq', text: a1 > a2 ? '∠1 > ∠2' : '∠1 < ∠2' };
}

function describeDistRef(ref) {
  if (ref.type === 'seg') {
    const s = engine.nodes.get(ref.id);
    if (s && s.deps && s.deps.length === 2) {
      const p0 = engine.nodes.get(s.deps[0]), p1 = engine.nodes.get(s.deps[1]);
      if (p0 && p1 && p0.label && p1.label) return `${p0.label}${p1.label}`;
    }
    return s && s.label ? s.label : 'Đoạn';
  }
  const p0 = engine.nodes.get(ref.ids[0]), p1 = engine.nodes.get(ref.ids[1]);
  return `${p0?.label || '?'}${p1?.label || '?'}`;
}

function describeAngleRef(ref) {
  if (ref.type === 'angle_node') {
    const n = engine.nodes.get(ref.id);
    return (n && n.result.defined && n.result.value.name) ? n.result.value.name : '∠';
  }
  const pA = engine.nodes.get(ref.ids[0]), pB = engine.nodes.get(ref.ids[1]), pC = engine.nodes.get(ref.ids[2]);
  return `∠${pA?.label || '?'}${pB?.label || '?'}${pC?.label || '?'}`;
}

function handleComparePick(tool, sx, sy) {
  if (comparePickBuf.kind !== tool) {
    comparePickBuf = { kind: tool, first: null, pts: [] };
  }
  if (tool === 'cmp_dist') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    const hitSeg = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'segment');
    let pickedRef = null;
    if (comparePickBuf.pts.length === 0 && hitSeg && !hitPt) {
      pickedRef = { type: 'seg', id: hitSeg.id };
    } else if (hitPt) {
      comparePickBuf.pts.push(hitPt.id);
      if (comparePickBuf.pts.length === 2) {
        pickedRef = { type: 'pts', ids: [...comparePickBuf.pts] };
        comparePickBuf.pts = [];
      } else {
        setHint(comparePickBuf.first ? 'So sánh cạnh: Chọn điểm thứ 2 của cạnh 2' : 'So sánh cạnh: Chọn điểm thứ 2 của cạnh 1');
        return;
      }
    } else {
      showToast('Chọn 1 đoạn thẳng hoặc 2 điểm');
      return;
    }
    if (!comparePickBuf.first) {
      comparePickBuf.first = pickedRef;
      setHint(`Đã chọn ${describeDistRef(pickedRef)} — chọn cạnh thứ 2 để so sánh`);
    } else {
      compareList.push({
        id: 'cmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        kind: 'dist',
        a: comparePickBuf.first,
        b: pickedRef,
      });
      comparePickBuf = { kind: null, first: null, pts: [] };
      document.getElementById('comparePanel').classList.add('open');
      renderComparePanel();
      setHint();
      markProjectDirty('scene');
      showToast('Đã thêm cặp so sánh cạnh vào bảng Live');
    }
  } else if (tool === 'cmp_angle') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hitPt) { showToast('Chọn lần lượt 3 điểm của góc (A → đỉnh B → C)'); return; }
    comparePickBuf.pts.push(hitPt.id);
    if (comparePickBuf.pts.length < 3) {
      const ord = comparePickBuf.first ? 'góc 2' : 'góc 1';
      setHint(`So sánh góc (${comparePickBuf.pts.length}/3 ${ord}): Chọn tiếp điểm ${comparePickBuf.pts.length === 1 ? 'đỉnh B' : 'thứ 3 C'}`);
      return;
    }
    const pickedRef = { type: 'pts3', ids: [...comparePickBuf.pts] };
    comparePickBuf.pts = [];
    if (!comparePickBuf.first) {
      comparePickBuf.first = pickedRef;
      setHint(`Đã chọn ${describeAngleRef(pickedRef)} — chọn 3 điểm của góc thứ 2`);
    } else {
      compareList.push({
        id: 'cmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        kind: 'angle',
        a: comparePickBuf.first,
        b: pickedRef,
      });
      comparePickBuf = { kind: null, first: null, pts: [] };
      document.getElementById('comparePanel').classList.add('open');
      renderComparePanel();
      setHint();
      markProjectDirty('scene');
      showToast('Đã thêm cặp so sánh góc vào bảng Live');
    }
  }
}

function renderComparePanel() {
  const listEl = document.getElementById('compareList');
  if (!listEl) return;
  if (!compareList.length) {
    listEl.innerHTML = '<div style="font-size:var(--fs-sm); color:var(--muted); text-align:center; padding:10px 4px;">Bấm <strong>+ So sánh 2 cạnh</strong> hoặc <strong>+ So sánh 2 góc</strong> rồi chọn trực tiếp trên hình để kiểm chứng bất biến live.</div>';
    return;
  }
  listEl.innerHTML = compareList.map((item) => {
    if (item.kind === 'dist') {
      const d1 = evalDistRef(item.a), d2 = evalDistRef(item.b);
      const l1 = describeDistRef(item.a), l2 = describeDistRef(item.b);
      if (d1 === null || d2 === null) {
        return `<div class="cmp-item" data-cmp-id="${item.id}"><div class="cmp-row-top"><strong>${l1} vs ${l2}</strong><button class="mini-btn" data-del-cmp="${item.id}">✕</button></div><div class="cmp-vals">Không xác định</div></div>`;
      }
      const rel = classifyDistComparison(d1, d2);
      const ratio = d2 > EPS ? (d1 / d2).toFixed(3) : '∞';
      const delta = Math.abs(d1 - d2).toFixed(2);
      return `<div class="cmp-item" data-cmp-id="${item.id}">
        <div class="cmp-row-top">
          <strong>${l1} vs ${l2}</strong>
          <span class="cmp-badge ${rel.cls}">${rel.text}</span>
          <button class="mini-btn" data-del-cmp="${item.id}" title="Xóa">✕</button>
        </div>
        <div class="cmp-vals">${l1} = ${d1.toFixed(2)} · ${l2} = ${d2.toFixed(2)} · Δ = ${delta} · tỉ số ${ratio}</div>
      </div>`;
    } else {
      const a1 = evalAngleRef(item.a), a2 = evalAngleRef(item.b);
      const l1 = describeAngleRef(item.a), l2 = describeAngleRef(item.b);
      if (a1 === null || a2 === null) {
        return `<div class="cmp-item" data-cmp-id="${item.id}"><div class="cmp-row-top"><strong>${l1} vs ${l2}</strong><button class="mini-btn" data-del-cmp="${item.id}">✕</button></div><div class="cmp-vals">Không xác định</div></div>`;
      }
      const rel = classifyAngleComparison(a1, a2);
      return `<div class="cmp-item" data-cmp-id="${item.id}">
        <div class="cmp-row-top">
          <strong>${l1} vs ${l2}</strong>
          <span class="cmp-badge ${rel.cls}">${rel.text}</span>
          <button class="mini-btn" data-del-cmp="${item.id}" title="Xóa">✕</button>
        </div>
        <div class="cmp-vals">${l1} = ${a1.toFixed(1)}° · ${l2} = ${a2.toFixed(1)}° · Tổng ${(a1 + a2).toFixed(1)}°</div>
      </div>`;
    }
  }).join('');
}

function updateComparePanelLive() {
  const panel = document.getElementById('comparePanel');
  if (panel && panel.classList.contains('open') && compareList.length > 0) {
    renderComparePanel();
  }
}

document.getElementById('btnCompareLive').addEventListener('click', () => {
  document.getElementById('comparePanel').classList.toggle('open');
  renderComparePanel();
});
document.getElementById('mobCompare').addEventListener('click', () => {
  document.getElementById('comparePanel').classList.toggle('open');
  renderComparePanel();
});
document.getElementById('btnCloseComparePanel').addEventListener('click', () => {
  document.getElementById('comparePanel').classList.remove('open');
});
document.getElementById('btnAddCmpDist').addEventListener('click', () => {
  comparePickBuf = { kind: 'cmp_dist', first: null, pts: [] };
  setTool('cmp_dist');
  showToast('Chọn cạnh 1 (1 đoạn hoặc 2 điểm), rồi chọn cạnh 2 trên hình');
});
document.getElementById('btnAddCmpAngle').addEventListener('click', () => {
  comparePickBuf = { kind: 'cmp_angle', first: null, pts: [] };
  setTool('cmp_angle');
  showToast('Chọn 3 điểm góc 1 (A→B→C), rồi 3 điểm góc 2 trên hình');
});
document.getElementById('btnClearCmps').addEventListener('click', () => {
  compareList = [];
  renderComparePanel();
  markProjectDirty('scene');
});
document.getElementById('compareList').addEventListener('click', (e) => {
  const btn = e.target.closest('[data-del-cmp]');
  if (!btn) return;
  compareList = compareList.filter((c) => c.id !== btn.dataset.delCmp);
  renderComparePanel();
  markProjectDirty('scene');
});

// --- 10.3 Mobile More Menu & LaTeX Studio Mobile Switcher ---
document.getElementById('btnMobileMore').addEventListener('click', (e) => {
  e.stopPropagation();
  document.getElementById('mobileMoreMenu').classList.toggle('open');
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#mobileMoreWrap') && !e.target.closest('#mobileMoreMenu')) {
    document.getElementById('mobileMoreMenu').classList.remove('open');
  }
});
document.querySelectorAll('#mobileMoreMenu [data-mob-ori]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const ori = btn.dataset.mobOri;
    document.getElementById('orientationSelect').value = ori;
    applyOrientationMode(ori);
    try { localStorage.setItem('olympiad_dgs_orientation', ori); } catch (_) {}
    document.getElementById('mobileMoreMenu').classList.remove('open');
  });
});
const mobForwardMap = [
  ['mobActSketch', 'btnSketchMode'],
  ['mobActDraft', 'btnDraftingAnim'],
  ['mobActGrid', 'btnGrid'],
  ['mobActLabels', 'btnLabels'],
  ['mobActObjects', 'btnObjects'],
  ['mobActCustomize', 'btnCustomizeTools'],
  ['mobActSvg', 'btnExportSvg'],
  ['mobActAsy', 'btnExportAsy'],
  ['mobActTikz', 'btnExportTikz'],
];
for (const [mId, tId] of mobForwardMap) {
  const mBtn = document.getElementById(mId);
  if (mBtn) mBtn.addEventListener('click', () => {
    document.getElementById('mobileMoreMenu').classList.remove('open');
    const tBtn = document.getElementById(tId);
    if (tBtn) tBtn.click();
  });
}

document.getElementById('btnStudioMobEditor').addEventListener('click', () => {
  const sb = document.getElementById('studioBody');
  sb.classList.add('mob-view-editor');
  sb.classList.remove('mob-view-preview');
  document.getElementById('btnStudioMobEditor').classList.add('primary');
  document.getElementById('btnStudioMobPreview').classList.remove('primary');
});
document.getElementById('btnStudioMobPreview').addEventListener('click', () => {
  const sb = document.getElementById('studioBody');
  sb.classList.remove('mob-view-editor');
  sb.classList.add('mob-view-preview');
  document.getElementById('btnStudioMobPreview').classList.add('primary');
  document.getElementById('btnStudioMobEditor').classList.remove('primary');
  if (typeof renderStudioPreview === 'function') renderStudioPreview();
});

function buildPointLabelMapForExpr() {
  const list = [];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (n && n.label && n.result.defined && n.result.value.kind === 'point') {
      list.push({ label: n.label, id: n.id });
    }
  }
  return list.sort((a, b) => b.label.length - a.label.length);
}

function buildRegularPolygonNodes(aId, bId, nSides, dir) {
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

function openRegularPolygonModal(aId, bId) {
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

function createDirectedAngleRay(aId, bId, rawExpr, dir) {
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

function openDirectedAngleModal(aId, bId) {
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

function createCircleRadiusExpr(centerId, rawExpr) {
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

function openCircleRadiusModal(centerId) {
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

// =========================================================================
// 11. PHASE 4: CUSTOM TOOL / MACRO SYSTEM (Sub-DAG Extraction & Replay)
// =========================================================================
const MACROS_STORAGE_KEY = 'olympiad_dgs_custom_macros';
let customMacros = [];

function saveCustomMacros() {
  try { localStorage.setItem(MACROS_STORAGE_KEY, JSON.stringify(customMacros)); } catch (_) {}
  if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
}

function loadCustomMacrosFromArray(arr) {
  if (!Array.isArray(arr)) return;
  customMacros = arr.filter((m) => m && m.id && m.name && Array.isArray(m.inputs) && Array.isArray(m.steps));
  renderCustomMacrosUI();
}

function loadCustomMacros() {
  try {
    const raw = localStorage.getItem(MACROS_STORAGE_KEY);
    if (raw) loadCustomMacrosFromArray(JSON.parse(raw));
  } catch (_) {}
  renderCustomMacrosUI();
}

function remapParamIds(params, idMap) {
  if (!params || typeof params !== 'object') return {};
  const out = JSON.parse(JSON.stringify(params));
  for (const k of ['srcId', 'centerId', 'axisId', 'ptId', 'segId']) {
    if (out[k] && idMap.has(out[k])) out[k] = idMap.get(out[k]);
  }
  return out;
}

function extractMacroDefinition(name, inputIds, outputIds) {
  const cleanName = (name || '').trim();
  if (!cleanName) return { ok: false, error: 'Hãy nhập tên công cụ' };
  if (!inputIds.length || !outputIds.length) {
    return { ok: false, error: 'Cần chọn ít nhất 1 Đầu vào và 1 Đầu ra' };
  }
  const inputSet = new Set(inputIds);
  const outputSet = new Set(outputIds);
  const needed = new Set();

  function collectDeps(id) {
    if (inputSet.has(id) || needed.has(id)) return true;
    const n = engine.nodes.get(id);
    if (!n) return false;
    if (!n.deps || n.deps.length === 0) return false; // Unselected free object!
    for (const d of n.deps) {
      if (!collectDeps(d)) return false;
    }
    needed.add(id);
    return true;
  }

  for (const oid of outputIds) {
    if (!collectDeps(oid)) {
      return { ok: false, error: 'Đầu ra đang phụ thuộc vào điểm/hình gốc chưa được chọn làm Đầu vào.' };
    }
  }

  const orderedSteps = engine.order.filter((id) => needed.has(id));
  const idMap = new Map();
  const inputs = inputIds.map((id, idx) => {
    const n = engine.nodes.get(id);
    const kind = n?.result?.defined ? n.result.value.kind : 'point';
    const key = `in_${idx}`;
    idMap.set(id, key);
    return { key, kind, label: n?.label || `In${idx + 1}` };
  });

  orderedSteps.forEach((id, idx) => idMap.set(id, `st_${idx}`));
  const steps = orderedSteps.map((id, idx) => {
    const n = engine.nodes.get(id);
    const isOut = outputSet.has(id);
    return {
      key: `st_${idx}`,
      type: n.type,
      deps: n.deps.map((d) => idMap.get(d)),
      params: remapParamIds(n.params, idMap),
      isOutput: isOut,
      style: isOut ? { color: n.style.color, dashed: n.style.dashed, dashStyle: n.style.dashStyle, opacity: n.style.opacity } : {},
    };
  });

  return {
    ok: true,
    macro: {
      id: 'mac_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
      name: cleanName,
      inputs,
      steps,
    },
  };
}

function replayMacroOnInputs(macro, pickedInputIds) {
  if (!macro || pickedInputIds.length !== macro.inputs.length) return [];
  const idMap = new Map();
  macro.inputs.forEach((inp, idx) => idMap.set(inp.key, pickedInputIds[idx]));
  engine.pushHistory();
  const createdOutputs = [];
  for (const st of macro.steps) {
    const realDeps = st.deps.map((k) => idMap.get(k));
    const realParams = remapParamIds(st.params, idMap);
    const style = st.isOutput
      ? { ...st.style, visible: true }
      : { visible: false, hideLabel: true };
    const node = engine.addNode({
      type: st.type,
      deps: realDeps,
      params: realParams,
      label: st.isOutput ? undefined : '',
      style,
      recordHistory: false,
    });
    idMap.set(st.key, node.id);
    if (st.isOutput) {
      createdOutputs.push(node);
      triggerDraftingAnim(node);
    }
  }
  return createdOutputs;
}

function handleMacroToolClick(macroId, sx, sy) {
  const macro = customMacros.find((m) => m.id === macroId);
  if (!macro) { setTool('move'); return; }
  const stepIdx = uiState.selection.length;
  const expected = macro.inputs[stepIdx];
  if (!expected) { uiState.selection = []; return; }

  let hit = null;
  if (expected.kind === 'point') {
    hit = resolveSmartPointAt(sx, sy, true);
  } else if (expected.kind === 'circle') {
    hit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
  } else if (['line', 'segment', 'ray'].includes(expected.kind)) {
    hit = hitTest(sx, sy, (n) => n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind));
  } else {
    hit = hitTest(sx, sy);
  }
  if (!hit) {
    showToast(`Cần chọn đối tượng kiểu ${expected.kind} (${expected.label})`);
    return;
  }
  uiState.selection.push(hit.id);
  if (uiState.selection.length < macro.inputs.length) {
    const nxt = macro.inputs[uiState.selection.length];
    updateHint(`Macro "${macro.name}" (${uiState.selection.length + 1}/${macro.inputs.length}): Chọn ${nxt.label} (${nxt.kind})`);
  } else {
    const outs = replayMacroOnInputs(macro, [...uiState.selection]);
    uiState.selection = [];
    updateHint(`Macro "${macro.name}": Đã dựng ${outs.length} đối tượng đầu ra`);
    showToast(`Đã chạy công cụ "${macro.name}"`);
  }
  syncUI(); scheduler.requestRender();
}

function renderCustomMacrosUI() {
  const grid = document.getElementById('customMacroGrid');
  if (!grid) return;
  if (!customMacros.length) {
    grid.innerHTML = '<div style="grid-column:1/-1; font-size:var(--fs-xs); color:var(--muted); padding:2px 4px;">Chưa có công cụ tự tạo nào.</div>';
    return;
  }
  grid.innerHTML = customMacros.map((m) => {
    const safe = m.name.replace(/&/g, '&amp;').replace(/</g, '&lt;');
    const toolId = 'macro:' + m.id;
    return `<div style="grid-column:1/-1; display:flex; gap:4px; align-items:center;">
      <button class="tool-btn ${uiState.tool === toolId ? 'active' : ''}" data-tool="${toolId}" style="flex:1; justify-content:flex-start;" title="Inputs: ${m.inputs.map((i) => i.label).join(', ')}"><span class="tool-icon">⚙</span>${safe}</button>
      <button type="button" class="mini-btn" data-del-macro="${m.id}" title="Xóa công cụ" style="color:#b91c1c;">✕</button>
    </div>`;
  }).join('');
}

function openCreateMacroModal() {
  const nodes = engine.order.map((id) => engine.nodes.get(id)).filter((n) => n && n.result.defined);
  if (nodes.length < 2) {
    showToast('Hãy dựng sẵn một cấu hình hình học trên bảng trước khi tạo công cụ mới');
    return;
  }
  let orderedInputIds = nodes.filter((n) => n.type === 'free_point' || n.type === 'point_on_object').map((n) => n.id);
  const inputItems = nodes.map((n) => {
    const isFree = n.type === 'free_point' || n.type === 'point_on_object';
    const lbl = `${n.label || n.id} (${n.result.value.kind})`;
    return `<label style="display:flex; gap:6px; align-items:center; font-size:var(--fs-sm); padding:2px 0;"><input type="checkbox" class="mac-in-cb" value="${n.id}" ${isFree ? 'checked' : ''} /> ${lbl}</label>`;
  }).join('');
  const outputItems = nodes.filter((n) => n.deps && n.deps.length > 0).map((n) => {
    const lbl = `${n.label || n.id} (${n.type})`;
    return `<label style="display:flex; gap:6px; align-items:center; font-size:var(--fs-sm); padding:2px 0;"><input type="checkbox" class="mac-out-cb" value="${n.id}" /> ${lbl}</label>`;
  }).join('');

  openModal(
    '✨ Tạo Công cụ mới (Macro có Thứ tự Đầu vào)',
    `<div style="display:flex; flex-direction:column; gap:10px;">
      <label style="font-size:var(--fs-md);">Tên công cụ mới:
        <input type="text" id="macroNameInput" class="expr-input" placeholder="Ví dụ: Điểm Vanox, Đường tròn phụ..." style="margin-top:4px;" />
      </label>
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px;">
        <div style="border:1px solid var(--border); border-radius:8px; padding:8px; max-height:150px; overflow-y:auto;">
          <strong style="font-size:var(--fs-sm);">1. Chọn Đầu vào (Inputs)</strong>
          <div id="macInCheckboxWrap" style="margin-top:6px;">${inputItems}</div>
        </div>
        <div style="border:1px solid var(--border); border-radius:8px; padding:8px; max-height:150px; overflow-y:auto;">
          <strong style="font-size:var(--fs-sm);">2. Chọn Đầu ra (Outputs)</strong>
          <div style="margin-top:6px;">${outputItems || '<span style="font-size:var(--fs-xs);color:var(--muted);">Chưa có đối tượng dựng phụ thuộc</span>'}</div>
        </div>
      </div>
      <div style="border:1px solid var(--border); border-radius:8px; padding:8px;">
        <strong style="font-size:var(--fs-sm);">3. Thứ tự chọn Đầu vào khi dùng công cụ (bấm ↑ / ↓ để đổi thứ tự)</strong>
        <div id="macInputOrderList" style="display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;"></div>
      </div>
    </div>`,
    [
      {
        label: 'Lưu công cụ',
        primary: true,
        onClick: () => {
          const name = document.getElementById('macroNameInput').value.trim();
          const outIds = Array.from(document.querySelectorAll('.mac-out-cb:checked')).map((el) => el.value);
          const res = extractMacroDefinition(name, orderedInputIds, outIds);
          if (!res.ok) { showToast(res.error); return; }
          customMacros.push(res.macro);
          saveCustomMacros();
          renderCustomMacrosUI();
          closeModal();
          showToast(`Đã lưu công cụ "${res.macro.name}" (Thứ tự: ${res.macro.inputs.map((i, idx) => `#${idx+1} ${i.label}`).join(' → ')})`);
        },
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  function renderMacOrderList() {
    const box = document.getElementById('macInputOrderList');
    if (!box) return;
    if (!orderedInputIds.length) {
      box.innerHTML = '<span style="font-size:var(--fs-xs);color:var(--muted);">Chưa chọn đầu vào nào</span>';
      return;
    }
    box.innerHTML = orderedInputIds.map((id, idx) => {
      const n = engine.nodes.get(id);
      const lbl = n ? (n.label || n.id) : id;
      return `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border-radius:999px;border:1px solid var(--border);font-size:var(--fs-sm);font-weight:600;">
        <span>#${idx + 1} ${lbl}</span>
        <button type="button" class="mini-btn" data-mord-up="${idx}" style="padding:0 4px;" ${idx === 0 ? 'disabled' : ''}>↑</button>
        <button type="button" class="mini-btn" data-mord-dn="${idx}" style="padding:0 4px;" ${idx === orderedInputIds.length - 1 ? 'disabled' : ''}>↓</button>
      </span>`;
    }).join('');
  }
  renderMacOrderList();
  document.getElementById('macInCheckboxWrap').addEventListener('change', (e) => {
    const cb = e.target.closest('.mac-in-cb');
    if (!cb) return;
    if (cb.checked) { if (!orderedInputIds.includes(cb.value)) orderedInputIds.push(cb.value); }
    else orderedInputIds = orderedInputIds.filter((x) => x !== cb.value);
    renderMacOrderList();
  });
  document.getElementById('macInputOrderList').addEventListener('click', (e) => {
    const up = e.target.closest('[data-mord-up]');
    const dn = e.target.closest('[data-mord-dn]');
    if (up) {
      const i = Number(up.dataset.mordUp);
      if (i > 0) { [orderedInputIds[i - 1], orderedInputIds[i]] = [orderedInputIds[i], orderedInputIds[i - 1]]; renderMacOrderList(); }
    } else if (dn) {
      const i = Number(dn.dataset.mordDn);
      if (i < orderedInputIds.length - 1) { [orderedInputIds[i + 1], orderedInputIds[i]] = [orderedInputIds[i], orderedInputIds[i + 1]]; renderMacOrderList(); }
    }
  });
}

document.getElementById('btnCreateMacro').addEventListener('click', openCreateMacroModal);
document.getElementById('customMacroGrid').addEventListener('click', (e) => {
  const delBtn = e.target.closest('[data-del-macro]');
  if (delBtn) {
    const mid = delBtn.dataset.delMacro;
    customMacros = customMacros.filter((m) => m.id !== mid);
    if (uiState.tool === 'macro:' + mid) setTool('move');
    saveCustomMacros();
    renderCustomMacrosUI();
    showToast('Đã xóa công cụ tự tạo');
    return;
  }
  const toolBtn = e.target.closest('[data-tool]');
  if (toolBtn) {
    const tid = toolBtn.dataset.tool;
    setTool(tid);
    const mac = customMacros.find((m) => 'macro:' + m.id === tid);
    if (mac && mac.inputs.length) {
      updateHint(`Macro "${mac.name}" (1/${mac.inputs.length}): Chọn ${mac.inputs[0].label} (${mac.inputs[0].kind})`);
    }
  }
});

// =========================================================================
// 12. PHASE 5: CUSTOM CROP REGION & UI CUSTOMIZATION (Resize/Drag/Collapse)
// =========================================================================
const UI_LAYOUT_STORAGE_KEY = 'olympiad_dgs_ui_layout_v1';
let uiLayoutPrefs = {
  sidebarWidth: null,
  compactTopbar: false,
  hintMode: 'top', // 'top' | 'bottom' | 'hidden'
  groupOrder: [],
  toolOrders: {},
};

function saveUiLayoutPrefs() {
  try { localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(uiLayoutPrefs)); } catch (_) {}
}

function applyUiLayoutPrefs() {
  const sidebarEl = document.getElementById('sidebar');
  const isClassicLeftUi = document.getElementById('appRoot')?.classList.contains('ui-classic-left');
  if (sidebarEl) {
    if (isClassicLeftUi && Number.isFinite(uiLayoutPrefs.sidebarWidth) && window.innerWidth > 780) {
      sidebarEl.style.width = `${Math.max(190, Math.min(380, uiLayoutPrefs.sidebarWidth))}px`;
      sidebarEl.style.flexBasis = sidebarEl.style.width;
    } else if (!isClassicLeftUi) {
      sidebarEl.style.width = '';
      sidebarEl.style.flexBasis = '';
    }
  }
  const topbar = document.querySelector('.topbar');
  const cBtn = document.getElementById('btnCompactTopbar');
  if (topbar && cBtn) {
    topbar.classList.toggle('compact-mode', !!uiLayoutPrefs.compactTopbar);
    cBtn.classList.toggle('active', !!uiLayoutPrefs.compactTopbar);
    cBtn.textContent = uiLayoutPrefs.compactTopbar ? '▸ Mở thanh' : '▾ Gọn thanh';
  }
  const overlay = document.querySelector('.stage-overlay-top');
  const hBtn = document.getElementById('btnToggleHint');
  if (overlay) {
    overlay.classList.toggle('hint-bottom', uiLayoutPrefs.hintMode === 'bottom');
    overlay.classList.toggle('hint-hidden', uiLayoutPrefs.hintMode === 'hidden');
  }
  if (hBtn) {
    hBtn.textContent = uiLayoutPrefs.hintMode === 'hidden' ? '💬 Hiện gợi ý' : (uiLayoutPrefs.hintMode === 'bottom' ? '💬 Gợi ý: Dưới' : '💬 Gợi ý');
  }
  // Apply saved group order
  if (sidebarEl && Array.isArray(uiLayoutPrefs.groupOrder) && uiLayoutPrefs.groupOrder.length) {
    for (const gKey of uiLayoutPrefs.groupOrder) {
      const gEl = sidebarEl.querySelector(`.tool-group[data-group="${gKey}"]`);
      if (gEl) sidebarEl.appendChild(gEl);
    }
  }
  // Apply saved tool button order inside each group
  if (sidebarEl && uiLayoutPrefs.toolOrders) {
    for (const [gKey, tList] of Object.entries(uiLayoutPrefs.toolOrders)) {
      const grid = sidebarEl.querySelector(`.tool-group[data-group="${gKey}"] .tool-grid`);
      if (!grid || !Array.isArray(tList)) continue;
      for (const tid of tList) {
        const btn = grid.querySelector(`.tool-btn[data-tool="${tid}"]`);
        if (btn) grid.appendChild(btn);
      }
    }
  }
}

function loadUiLayoutPrefs() {
  try {
    const raw = localStorage.getItem(UI_LAYOUT_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') Object.assign(uiLayoutPrefs, p);
    }
  } catch (_) {}
  applyUiLayoutPrefs();
}

// Custom Crop buttons in LaTeX Studio
document.getElementById('btnPickCropRegion').addEventListener('click', () => {
  document.getElementById('studioBackdrop').classList.remove('open');
  uiState.cropMode = { active: true, dragging: false, x0: 0, y0: 0, x1: 0, y1: 0 };
  updateHint('✂ Kéo khung chữ nhật trên hình để chọn vùng xuất LaTeX/PDF (Esc để hủy)');
  canvas.style.cursor = 'crosshair';
  scheduler.requestRender();
});
document.getElementById('btnClearCropRegion').addEventListener('click', () => {
  uiState.cropRect = null;
  document.getElementById('btnClearCropRegion').style.display = 'none';
  renderStudioPreview();
  showToast('Đã bỏ vùng cắt — xuất toàn bộ khung hình');
});

// Compact Topbar & Hint Pill Mode Cycle
document.getElementById('btnCompactTopbar').addEventListener('click', () => {
  uiLayoutPrefs.compactTopbar = !uiLayoutPrefs.compactTopbar;
  saveUiLayoutPrefs();
  applyUiLayoutPrefs();
  resizeCanvas();
});
document.getElementById('btnToggleHint').addEventListener('click', () => {
  const order = ['top', 'bottom', 'hidden'];
  const next = order[(order.indexOf(uiLayoutPrefs.hintMode) + 1) % order.length];
  uiLayoutPrefs.hintMode = next;
  saveUiLayoutPrefs();
  applyUiLayoutPrefs();
  showToast(next === 'top' ? 'Khung hướng dẫn: Ở trên' : (next === 'bottom' ? 'Khung hướng dẫn: Ở dưới' : 'Đã ẩn khung hướng dẫn'));
});

// Resizable Sidebar drag handler
(() => {
  const handle = document.getElementById('sidebarResizeHandle');
  const sidebarEl = document.getElementById('sidebar');
  if (!handle || !sidebarEl) return;
  let resizing = false;
  handle.addEventListener('pointerdown', (e) => {
    resizing = true;
    handle.classList.add('dragging');
    handle.setPointerCapture(e.pointerId);
  });
  handle.addEventListener('pointermove', (e) => {
    if (!resizing) return;
    const rect = sidebarEl.getBoundingClientRect();
    const newW = Math.max(175, Math.min(380, Math.round(e.clientX - rect.left)));
    sidebarEl.style.width = `${newW}px`;
    sidebarEl.style.flexBasis = `${newW}px`;
    uiLayoutPrefs.sidebarWidth = newW;
    resizeCanvas();
  });
  const stopResize = () => {
    if (!resizing) return;
    resizing = false;
    handle.classList.remove('dragging');
    saveUiLayoutPrefs();
  };
  handle.addEventListener('pointerup', stopResize);
  handle.addEventListener('pointercancel', stopResize);
})();

// Drag-and-Drop Reorder for Tool Groups & Buttons in Sidebar
(() => {
  const sidebarEl = document.getElementById('sidebar');
  if (!sidebarEl) return;
  let dragKind = null, dragEl = null;

  sidebarEl.querySelectorAll('.tool-group').forEach((g) => g.setAttribute('draggable', 'true'));
  sidebarEl.querySelectorAll('.tool-btn[data-tool]').forEach((b) => b.setAttribute('draggable', 'true'));

  sidebarEl.addEventListener('dragstart', (e) => {
    const btn = e.target.closest('.tool-btn[data-tool]');
    if (btn) { dragKind = 'btn'; dragEl = btn; e.dataTransfer.effectAllowed = 'move'; return; }
    const grp = e.target.closest('.tool-group');
    if (grp) { dragKind = 'group'; dragEl = grp; e.dataTransfer.effectAllowed = 'move'; }
  });
  sidebarEl.addEventListener('dragover', (e) => {
    if (!dragEl) return;
    const target = dragKind === 'btn' ? e.target.closest('.tool-btn[data-tool]') : e.target.closest('.tool-group');
    if (!target || target === dragEl) return;
    if (dragKind === 'btn' && target.parentElement !== dragEl.parentElement) return;
    e.preventDefault();
    target.classList.add('drag-over');
  });
  sidebarEl.addEventListener('dragleave', (e) => {
    const target = e.target.closest('.tool-btn, .tool-group');
    if (target) target.classList.remove('drag-over');
  });
  sidebarEl.addEventListener('drop', (e) => {
    if (!dragEl) return;
    const target = dragKind === 'btn' ? e.target.closest('.tool-btn[data-tool]') : e.target.closest('.tool-group');
    if (target) target.classList.remove('drag-over');
    if (!target || target === dragEl) return;
    if (dragKind === 'btn' && target.parentElement === dragEl.parentElement) {
      e.preventDefault();
      target.parentElement.insertBefore(dragEl, target);
      const gKey = dragEl.closest('.tool-group')?.dataset.group;
      if (gKey) {
        uiLayoutPrefs.toolOrders[gKey] = Array.from(target.parentElement.querySelectorAll('.tool-btn[data-tool]')).map((b) => b.dataset.tool);
        saveUiLayoutPrefs();
      }
    } else if (dragKind === 'group' && target.parentElement === sidebarEl) {
      e.preventDefault();
      sidebarEl.insertBefore(dragEl, target);
      uiLayoutPrefs.groupOrder = Array.from(sidebarEl.querySelectorAll('.tool-group')).map((g) => g.dataset.group);
      saveUiLayoutPrefs();
    }
    dragKind = null; dragEl = null;
  });
  sidebarEl.addEventListener('dragend', () => {
    sidebarEl.querySelectorAll('.drag-over').forEach((el) => el.classList.remove('drag-over'));
    dragKind = null; dragEl = null;
  });
})();

// === v13 Phase 2: Custom Theme Modder, Axes Toggle & Crisp SVG Tool Icons ===
const CUSTOM_THEME_KEY = 'ginvertex_custom_theme_v1';
let customThemePrefs = { preset: 'default', canvasBg: '', gridColor: '', panelBg: '', accent: '' };

const THEME_PRESETS = [
  { id: 'cream', name: 'Giấy nháp kem', dark: false, canvasBg: '#fbfaf5', gridColor: '#d6cfc0', panelBg: '#ffffff', accent: '#1d4ed8' },
  { id: 'pure_white', name: 'Trắng tinh', dark: false, canvasBg: '#ffffff', gridColor: '#e2e8f0', panelBg: '#f8fafc', accent: '#2563eb' },
  { id: 'sepia', name: 'Dịu mắt Sepia', dark: false, canvasBg: '#f5efe0', gridColor: '#d8cbb3', panelBg: '#faf5e8', accent: '#b45309' },
  { id: 'night_eye', name: 'Đêm dịu mắt', dark: true, canvasBg: '#0b1120', gridColor: '#25344d', panelBg: '#131c31', accent: '#38bdf8' },
  { id: 'chalkboard', name: 'Bảng phấn xanh', dark: true, canvasBg: '#0d2620', gridColor: '#1e473d', panelBg: '#112f28', accent: '#34d399' },
];

function applyCustomThemePrefs(prefs, shouldSave = true) {
  if (!prefs) return;
  Object.assign(customThemePrefs, prefs);
  const root = document.documentElement;
  if (customThemePrefs.canvasBg) root.style.setProperty('--custom-canvas-bg', customThemePrefs.canvasBg);
  else root.style.removeProperty('--custom-canvas-bg');
  if (customThemePrefs.panelBg) root.style.setProperty('--panel', customThemePrefs.panelBg);
  else root.style.removeProperty('--panel');
  if (customThemePrefs.accent) root.style.setProperty('--accent', customThemePrefs.accent);
  else root.style.removeProperty('--accent');
  if (shouldSave) {
    try { localStorage.setItem(CUSTOM_THEME_KEY, JSON.stringify(customThemePrefs)); } catch (_) {}
    if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
  }
  if (typeof scheduler !== 'undefined') scheduler.requestRender();
}

function openThemeModModal() {
  const curBg = customThemePrefs.canvasBg || (document.documentElement.dataset.theme === 'dark' ? '#0b1120' : '#fbfaf5');
  const curGrid = customThemePrefs.gridColor || (document.documentElement.dataset.theme === 'dark' ? '#25344d' : '#d6cfc0');
  const curPanel = customThemePrefs.panelBg || (document.documentElement.dataset.theme === 'dark' ? '#131c31' : '#ffffff');
  const curAccent = customThemePrefs.accent || (document.documentElement.dataset.theme === 'dark' ? '#38bdf8' : '#1d4ed8');
  const presetsHtml = THEME_PRESETS.map((pr) =>
    `<button type="button" class="theme-preset-btn" data-tpreset="${pr.id}"><span class="theme-swatch-dot" style="background:${pr.canvasBg}; border-color:${pr.accent};"></span>${pr.name}</button>`
  ).join('');
  openModal(
    '🎨 Mod màu hệ thống &amp; Dịu mắt',
    `<div class="theme-preset-grid" id="themePresetGrid">${presetsHtml}</div>
     <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:var(--fs-sm);">
       <label style="display:flex; justify-content:space-between; align-items:center;">Nền bảng vẽ <input type="color" id="modCanvasBg" value="${curBg}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Màu lưới chấm <input type="color" id="modGridCol" value="${curGrid}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Nền thanh công cụ <input type="color" id="modPanelBg" value="${curPanel}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Màu nhấn (Accent) <input type="color" id="modAccent" value="${curAccent}" /></label>
     </div>`,
    [
      {
        label: '↺ Khôi phục mặc định',
        onClick: () => {
          applyThemeMode('light', false);
          applyCustomThemePrefs({ preset: 'default', canvasBg: '', gridColor: '', panelBg: '', accent: '' }, true);
          closeModal();
          showToast('Đã khôi phục màu mặc định');
        },
      },
      { label: 'Xong', primary: true, onClick: closeModal },
    ]
  );
  document.getElementById('themePresetGrid').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tpreset]');
    if (!btn) return;
    const pr = THEME_PRESETS.find((x) => x.id === btn.dataset.tpreset);
    if (!pr) return;
    applyThemeMode(pr.dark ? 'dark' : 'light', false);
    applyCustomThemePrefs({ preset: pr.id, canvasBg: pr.canvasBg, gridColor: pr.gridColor, panelBg: pr.panelBg, accent: pr.accent }, true);
    document.getElementById('modCanvasBg').value = pr.canvasBg;
    document.getElementById('modGridCol').value = pr.gridColor;
    document.getElementById('modPanelBg').value = pr.panelBg;
    document.getElementById('modAccent').value = pr.accent;
    showToast(`Đã áp dụng chủ đề "${pr.name}"`);
  });
  const onPick = () => {
    applyCustomThemePrefs({
      preset: 'custom',
      canvasBg: document.getElementById('modCanvasBg').value,
      gridColor: document.getElementById('modGridCol').value,
      panelBg: document.getElementById('modPanelBg').value,
      accent: document.getElementById('modAccent').value,
    }, true);
  };
  ['modCanvasBg', 'modGridCol', 'modPanelBg', 'modAccent'].forEach((id) => {
    document.getElementById(id).addEventListener('input', onPick);
  });
}

document.getElementById('btnThemeMod').addEventListener('click', openThemeModModal);
function syncOxyButtons() {
  document.getElementById('btnAxes').classList.toggle('active', uiState.showAxes);
  const cfg = uiState.oxy;
  document.getElementById('btnOxyReset').hidden = !cfg;
  const unitBtn = document.getElementById('btnOxyUnit');
  unitBtn.hidden = !(cfg && cfg.dirKind === 'point');
  unitBtn.textContent = cfg && cfg.unitMode === 'world' ? 'Đơn vị: mặc định' : 'Đơn vị: OP = 1';
  document.getElementById('btnOxySetup').classList.toggle('active', uiState.tool === 'set_oxy');
}
document.getElementById('btnAxes').addEventListener('click', () => {
  uiState.showAxes = !uiState.showAxes;
  syncOxyButtons();
  scheduler.requestRender();
});
document.getElementById('btnOxySetup').addEventListener('click', () => {
  document.getElementById('settingsPopover')?.classList.remove('open');
  setTool(uiState.tool === 'set_oxy' ? 'move' : 'set_oxy');
});
document.getElementById('btnOxyUnit').addEventListener('click', () => {
  if (!uiState.oxy) return;
  uiState.oxy.unitMode = uiState.oxy.unitMode === 'world' ? 'dir' : 'world';
  syncOxyButtons(); markProjectDirty('scene'); scheduler.requestRender();
});
document.getElementById('btnOxyReset').addEventListener('click', () => {
  uiState.oxy = null;
  syncOxyButtons(); markProjectDirty('scene'); scheduler.requestRender();
  showToast('Đã về hệ trục mặc định');
});

// Upgrade Sidebar Tool Icons with Crisp Geometric SVGs
const TOOL_SVG_ICONS = {
  move: '<svg viewBox="0 0 24 24"><path d="M5 3l14 9-6.5 1.5L10 20z"/></svg>',
  smart_sketch: '<svg viewBox="0 0 24 24"><path d="M3 21l3-1 12-12-2-2L4 18z"/><path d="M14 6l4 4"/></svg>',
  point: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/></svg>',
  intersect: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4M4 4l16 16"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>',
  toggle_vis: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  toggle_label: '<svg viewBox="0 0 24 24"><path d="M4 7h10l6 5-6 5H4z"/><circle cx="8.5" cy="12" r="1.2" fill="currentColor"/></svg>',
  rename_obj: '<svg viewBox="0 0 24 24"><path d="M4 18l4-12 4 12M5.5 14h5M15 12h5m-2.5-2.5v9"/></svg>',
  delete: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></svg>',
  segment: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><circle cx="5" cy="19" r="2" fill="currentColor"/><circle cx="19" cy="5" r="2" fill="currentColor"/></svg>',
  line: '<svg viewBox="0 0 24 24"><path d="M2 22L22 2"/><circle cx="8" cy="16" r="1.8" fill="currentColor"/><circle cx="16" cy="8" r="1.8" fill="currentColor"/></svg>',
  ray: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4m-5 0h5v5"/><circle cx="4" cy="20" r="2" fill="currentColor"/></svg>',
  midpoint: '<svg viewBox="0 0 24 24"><path d="M4 18L20 6"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="2.6" fill="var(--accent)"/></svg>',
  perp: '<svg viewBox="0 0 24 24"><path d="M3 18h18M12 4v14M12 13h5v5"/></svg>',
  parallel: '<svg viewBox="0 0 24 24"><path d="M4 17L17 4M7 20L20 7"/></svg>',
  foot_perp: '<svg viewBox="0 0 24 24"><path d="M3 18h18M12 5v13"/><circle cx="12" cy="18" r="2.5" fill="currentColor"/></svg>',
  perp_bisector: '<svg viewBox="0 0 24 24"><path d="M4 12h16M12 3v18"/><circle cx="6" cy="12" r="1.8" fill="currentColor"/><circle cx="18" cy="12" r="1.8" fill="currentColor"/></svg>',
  angle_bisector: '<svg viewBox="0 0 24 24"><path d="M4 19L20 19M4 19L16 4"/><path d="M4 19L20 11" stroke-dasharray="3 2"/></svg>',
  ext_bisector: '<svg viewBox="0 0 24 24"><path d="M12 15L21 15M12 15L18 5"/><path d="M4 8l16 11" stroke-dasharray="3 2"/></svg>',
  regular_polygon: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,9.5 17.5,20 6.5,20 3,9.5"/></svg>',
  polygon_fill: '<svg viewBox="0 0 24 24"><polygon points="12,4 21,19 3,19" fill="currentColor" fill-opacity="0.22"/></svg>',
  circle_cp: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>',
  circle_diam: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M4 12h16"/></svg>',
  circle_radius_expr: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 12l8 0"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>',
  tangents: '<svg viewBox="0 0 24 24"><circle cx="14" cy="12" r="6"/><path d="M3 18L17 4M3 18h18"/></svg>',
  common_tangents: '<svg viewBox="0 0 24 24"><circle cx="7" cy="14" r="4"/><circle cx="17" cy="11" r="5"/><path d="M5 10L16 6"/></svg>',
  circumcircle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="12,3 20,16 4,16"/></svg>',
  incircle: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,19 3,19"/><circle cx="12" cy="14" r="4.5"/></svg>',
  excircle: '<svg viewBox="0 0 24 24"><path d="M3 19L12 5l9 14"/><circle cx="12" cy="16" r="4" stroke-dasharray="2 2"/></svg>',
  euler_circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke-dasharray="3 2"/><circle cx="12" cy="4" r="1.5" fill="currentColor"/><circle cx="19" cy="16" r="1.5" fill="currentColor"/><circle cx="5" cy="16" r="1.5" fill="currentColor"/></svg>',
  mixtilinear_in: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3L4 17M12 3l8 14"/><circle cx="12" cy="13" r="4"/></svg>',
  mixtilinear_ex: '<svg viewBox="0 0 24 24"><circle cx="9" cy="14" r="5" stroke-dasharray="3 2"/><path d="M3 4l18 10M3 4l10 17"/><circle cx="16" cy="16" r="5"/></svg>',
  feuerbach: '<svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5"/><circle cx="14" cy="12" r="8" stroke-dasharray="3 2"/><circle cx="17.2" cy="12" r="2" fill="currentColor"/></svg>',
  apollonius: '<svg viewBox="0 0 24 24"><circle cx="14" cy="13" r="7"/><path d="M3 20h18"/><circle cx="12" cy="4" r="1.8" fill="currentColor"/><path d="M12 4L8 20M12 4l9 16" stroke-dasharray="2 2"/></svg>',
  inversion: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
  sym_inversion: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M4 20L20 4" stroke-dasharray="3 2"/></svg>',
  homothety: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4m-6 0h6v6M4 20l5-10 5 5z"/></svg>',
  spiral_sim: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 1-7 11.8"/><path d="M12 1v6l4-3z" fill="currentColor"/></svg>',
  angle_ray_expr: '<svg viewBox="0 0 24 24"><path d="M4 19h16M4 19L16 5"/><path d="M10 19a6 6 0 0 0-2.2-4.6"/></svg>',
  translate_vec: '<svg viewBox="0 0 24 24"><path d="M4 16L18 6m-5 0h5v5"/></svg>',
  reflect_line: '<svg viewBox="0 0 24 24"><path d="M12 3v18" stroke-dasharray="3 2"/><polygon points="4,15 9,9 9,15"/><polygon points="20,15 15,9 15,15"/></svg>',
  reflect_point: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg>',
  measure_dist: '<svg viewBox="0 0 24 24"><path d="M4 16L16 4l4 4-12 12zM9 11l2 2M13 7l2 2"/></svg>',
  measure_angle: '<svg viewBox="0 0 24 24"><path d="M4 19h16M4 19L15 5"/><path d="M11 19a7 7 0 0 0-2.5-5.4"/></svg>',
  cmp_dist: '<svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16M8 5v6M16 13v6"/></svg>',
  cmp_angle: '<svg viewBox="0 0 24 24"><path d="M3 17h8M3 17l6-8M13 17h8M13 17l6-8"/></svg>',
};

function upgradeToolSvgIcons() {
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const svg = TOOL_SVG_ICONS[btn.dataset.tool];
    const iconSpan = btn.querySelector('.tool-icon');
    if (svg && iconSpan) iconSpan.innerHTML = svg;
  });
}

// === v13 Phase 3: Rotate Shape, Move Connected Component & Bind Point Property ===
function createRotateShapeNode(srcId, centerId, rawExpr, dir) {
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

function openRotateShapeModal(srcId, centerId) {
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

function collectConnectedFreePoints(startId) {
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

function isAncestorInDag(ancestorId, nodeId) {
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

function bindPointToTarget(freePointId, targetPointId) {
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

function unbindPointProperty(boundId) {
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

const GHOST_MODE_KEY = 'ginvertex_ghost_mode';
document.getElementById('ghostModeSelect').addEventListener('change', (e) => {
  ghostPreviewMode = e.target.value || 'full';
  try { localStorage.setItem(GHOST_MODE_KEY, ghostPreviewMode); } catch (_) {}
  showToast(ghostPreviewMode === 'off' ? 'Đã tắt đường dự kiến' : (ghostPreviewMode === 'light' ? 'Đường dự kiến: Chế độ nhẹ' : 'Đường dự kiến: Đầy đủ'));
});

// === v13 Phase 4: Free Ink, Paste/Drop Images, Canvas Text/LaTeX & Studio Upgrades ===
let canvasAnnotations = { inkStrokes: [], images: [], texts: [] };
const inkState = { color: '#ef4444', size: 3, highlighter: false, eraser: false, eraserSize: 14, cursor: null, erasing: null };
let activeInkStroke = null;
let gspEditorState = null; // v15.4: khung soạn LaTeX nổi (khai báo sớm tránh TDZ)

function drawFreeInkPass() {
  const strokes = canvasAnnotations.inkStrokes;
  if (!strokes || !strokes.length) return;
  for (const st of strokes) {
    if (!st.pts || st.pts.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = resolveCanvasColor(st.color || '#ef4444');
    ctx.lineWidth = st.width || 3;
    ctx.globalAlpha = Number.isFinite(st.alpha) ? st.alpha : 0.92;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (st.pts.length === 2) {
      camera.worldToScreen(st.pts[0].x, st.pts[0].y, tmpPt1);
      camera.worldToScreen(st.pts[1].x, st.pts[1].y, tmpPt2);
      ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(tmpPt2.x, tmpPt2.y);
    } else {
      camera.worldToScreen(st.pts[0].x, st.pts[0].y, tmpPt1);
      ctx.moveTo(tmpPt1.x, tmpPt1.y);
      for (let i = 1; i < st.pts.length - 1; i++) {
        camera.worldToScreen(st.pts[i].x, st.pts[i].y, tmpPt1);
        camera.worldToScreen(st.pts[i + 1].x, st.pts[i + 1].y, tmpPt2);
        ctx.quadraticCurveTo(tmpPt1.x, tmpPt1.y, (tmpPt1.x + tmpPt2.x) * 0.5, (tmpPt1.y + tmpPt2.y) * 0.5);
      }
      const lastP = st.pts[st.pts.length - 1];
      camera.worldToScreen(lastP.x, lastP.y, tmpPt1);
      ctx.lineTo(tmpPt1.x, tmpPt1.y);
    }
    ctx.stroke();
    ctx.restore();
  }
}

// === v15.4 · 3.2 Tẩy nét (stroke eraser) cho bút nháp ===
function eraserHitsStroke(st, wx, wy, radiusPx) {
  const pts = st.pts;
  if (!pts || !pts.length) return false;
  const reach = radiusPx + (st.width || 3) * 0.5;
  const sc = camera.scale;
  const P = pts.map((q) => camera.worldToScreen(q.x, q.y, { x: 0, y: 0 }));
  const S = camera.worldToScreen(wx, wy, { x: 0, y: 0 });
  if (P.length === 1) return Math.hypot(S.x - P[0].x, S.y - P[0].y) <= reach;
  for (let j = 0; j < P.length - 1; j++) {
    const vx = P[j + 1].x - P[j].x, vy = P[j + 1].y - P[j].y;
    const l2 = vx * vx + vy * vy;
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((S.x - P[j].x) * vx + (S.y - P[j].y) * vy) / l2));
    if (Math.hypot(S.x - (P[j].x + vx * t), S.y - (P[j].y + vy * t)) <= reach) return true;
  }
  void sc;
  return false;
}
function eraseInkAt(sx, sy) {
  const w = camera.screenToWorld(sx, sy, { x: 0, y: 0 });
  const before = canvasAnnotations.inkStrokes.length;
  canvasAnnotations.inkStrokes = canvasAnnotations.inkStrokes.filter((st) => !eraserHitsStroke(st, w.x, w.y, inkState.eraserSize));
  return before - canvasAnnotations.inkStrokes.length;
}
function drawEraserCursor() {
  if (!(uiState.tool === 'free_ink' && inkState.eraser && inkState.cursor)) return;
  const c = inkState.cursor;
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, inkState.eraserSize, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(148,163,184,0.18)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = document.documentElement.dataset.theme === 'dark' ? '#e2e8f0' : '#334155';
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.restore();
}
function updateInkBarMode() {
  const bar = document.getElementById('inkBar');
  if (!bar) return;
  bar.classList.toggle('eraser-on', !!inkState.eraser);
  document.getElementById('btnInkEraser')?.classList.toggle('active', !!inkState.eraser);
  const sl = document.getElementById('inkSizeSlider');
  if (sl) {
    sl.min = inkState.eraser ? 4 : 1; sl.max = inkState.eraser ? 60 : 16;
    sl.value = inkState.eraser ? inkState.eraserSize : inkState.size;
    sl.title = inkState.eraser ? 'Kích cỡ vòng tròn tẩy' : 'Độ dày nét nháp';
  }
  scheduler.requestRender();
}

function renderCanvasOverlayCards() {
  const layer = document.getElementById('canvasOverlayLayer');
  if (!layer) return;
  layer.innerHTML = '';

  // 1. Pasted / Dropped Problem Images
  for (const imgItem of (canvasAnnotations.images || [])) {
    const card = document.createElement('div');
    card.className = 'canvas-card is-img';
    card.dataset.imgId = imgItem.id;
    card.style.left = `${imgItem.x}px`;
    card.style.top = `${imgItem.y}px`;
    card.style.width = `${imgItem.w || 260}px`;
    card.style.opacity = String(Number.isFinite(imgItem.opacity) ? imgItem.opacity : 1);
    card.innerHTML = `
      <div class="canvas-card-bar" data-drag-card="img:${imgItem.id}">
        <span>🖼 Ảnh đề bài · ${Math.round(imgItem.w || 260)}px</span>
        <span style="display:flex; gap:3px;">
          <button type="button" class="mini-btn" data-img-sz="minus:${imgItem.id}" title="Thu nhỏ">−</button>
          <button type="button" class="mini-btn" data-img-sz="plus:${imgItem.id}" title="Phóng to">+</button>
          <button type="button" class="mini-btn" data-img-lock="${imgItem.id}" title="Khóa/mở khóa vị trí ảnh">${imgItem.locked ? '🔒' : '🔓'}</button>
          <button type="button" class="mini-btn" data-del-card="img:${imgItem.id}" style="color:#b91c1c;" title="Xóa ảnh">✕</button>
        </span>
      </div>
      <div class="canvas-img-body"><img src="${imgItem.src}" alt="Ảnh đề bài" draggable="false" />
        ${['nw', 'ne', 'sw', 'se'].map((c) => `<span class="img-rs-handle rs-${c}" data-img-rs="${c}:${imgItem.id}" title="Kéo để đổi cỡ (giữ nguyên tỉ lệ)"></span>`).join('')}
      </div>`;
    layer.appendChild(card);
  }

  // 2. Canvas Text / LaTeX Boxes
  for (const tItem of (canvasAnnotations.texts || [])) {
    const card = document.createElement('div');
    const editing = gspEditorState && gspEditorState.item && gspEditorState.item.id === tItem.id;
    card.className = 'canvas-card' + (tItem.mode === 'latex' ? ' is-latex' : ' is-plain') + (editing ? ' editing' : '');
    card.dataset.txtId = tItem.id;
    card.style.left = `${tItem.x}px`;
    card.style.top = `${tItem.y}px`;
    const bodyHtml = tItem.mode === 'latex'
      ? renderLatexDocumentHtml(tItem.text || '')
      : (tItem.text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br />');
    card.innerHTML = `
      <div class="canvas-card-bar" data-drag-card="txt:${tItem.id}">
        <span>${tItem.mode === 'latex' ? '∑ LaTeX' : '𝐓 Ghi chú'} (${Math.round((tItem.scale || 1) * 100)}%)</span>
        <span style="display:flex; gap:3px;">
          <button type="button" class="mini-btn" data-txt-sc="minus:${tItem.id}" title="Thu nhỏ chữ">−</button>
          <button type="button" class="mini-btn" data-txt-sc="plus:${tItem.id}" title="Phóng to chữ (tới 800%)">+</button>
          <button type="button" class="mini-btn" data-edit-txt="${tItem.id}" title="Sửa nội dung (hoặc bấm đúp vào công thức)">✎</button>
          <button type="button" class="mini-btn" data-del-card="txt:${tItem.id}" style="color:#b91c1c;" title="Xóa">✕</button>
        </span>
      </div>
      <div class="canvas-card-body" style="font-size:${(13.5 * (tItem.scale || 1)).toFixed(1)}px;">${bodyHtml || '<span class="gsp-placeholder">…</span>'}</div>`;
    layer.appendChild(card);
  }
  if (gspEditorState) positionGspEditor();
}

function addImageFromFile(file, dropX = 40, dropY = 60) {
  if (!file || !file.type || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2560;
      const sc = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * sc));
      c.height = Math.max(1, Math.round(img.height * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let dataUrl = '';
      try { dataUrl = c.toDataURL('image/webp', 0.9); } catch (_) {}
      if (!dataUrl || !dataUrl.startsWith('data:image/webp')) dataUrl = c.toDataURL('image/jpeg', 0.9);
      canvasAnnotations.images.push({
        id: 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        src: dataUrl,
        x: Math.max(12, Math.min(camera.width - 200, Math.round(dropX))),
        y: Math.max(12, Math.min(camera.height - 140, Math.round(dropY))),
        w: Math.round(Math.min(Math.max(180, c.width), Math.max(260, camera.width * 0.6))),
        ar: c.width / c.height,
        opacity: 0.96,
      });
      renderCanvasOverlayCards();
      markProjectDirty('scene');
      showToast('Đã chèn ảnh vào khung vẽ (kéo thanh trên để di chuyển)');
    };
    img.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}

// === v15.4 · 3.3 LaTeX nổi kiểu GSP: khung nhỏ bán trong suốt, xem trước trực tiếp trên hình, không dùng modal ===
function closeGspEditor(mode) {
  const st = gspEditorState;
  if (!st) return;
  gspEditorState = null;
  st.el.remove();
  const arr = canvasAnnotations.texts;
  if (mode === 'cancel') {
    if (st.isNew) canvasAnnotations.texts = arr.filter((t) => t.id !== st.item.id);
    else Object.assign(st.item, st.orig);
  } else if (!String(st.item.text || '').trim()) {
    canvasAnnotations.texts = arr.filter((t) => t.id !== st.item.id); // rỗng → xóa
  } else if (mode === 'commit') {
    markProjectDirty('scene');
  }
  renderCanvasOverlayCards();
  if (typeof setTool === 'function' && uiState.tool === 'canvas_text') setTool('move');
}

function positionGspEditor() {
  const st = gspEditorState;
  if (!st) return;
  const stage = st.el.parentElement;
  const card = document.querySelector(`#canvasOverlayLayer [data-txt-id="${st.item.id}"]`);
  const W = st.el.offsetWidth || 300, H = st.el.offsetHeight || 150;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  let x, y;
  if (st.pos) { x = st.pos.x; y = st.pos.y; }
  else {
    x = st.item.x;
    y = card ? st.item.y + card.offsetHeight + 8 : st.item.y + 40;
    if (y + H > sh - 4) y = Math.max(4, st.item.y - H - 8);
  }
  st.el.style.left = Math.max(4, Math.min(sw - W - 4, x)) + 'px';
  st.el.style.top = Math.max(4, Math.min(sh - H - 4, y)) + 'px';
}

function openAddCanvasTextModal(x, y, existingItem = null) {
  if (gspEditorState) closeGspEditor('commit');
  let item = existingItem, isNew = false;
  if (!item) {
    isNew = true;
    item = { id: 'txt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), x: Math.max(12, Math.round(x)), y: Math.max(12, Math.round(y)), mode: 'latex', text: '' };
    canvasAnnotations.texts.push(item);
  }
  const stage = document.getElementById('canvasOverlayLayer').parentElement;
  const el = document.createElement('div');
  el.className = 'gsp-editor';
  el.innerHTML = `
    <div class="gsp-bar" data-gsp-drag>
      <span class="gsp-title">${isNew ? 'Văn bản / LaTeX' : 'Sửa nội dung'}</span>
      <span class="gsp-bar-btns">
        <button type="button" class="mini-btn gsp-mode" data-gsp-mode="latex" title="Công thức LaTeX">∑</button>
        <button type="button" class="mini-btn gsp-mode" data-gsp-mode="plain" title="Văn bản thường">T</button>
        <button type="button" class="mini-btn" data-gsp-ok title="Xong (Ctrl+Enter)">✓</button>
        <button type="button" class="mini-btn" data-gsp-cancel title="Hủy (Esc)">✕</button>
      </span>
    </div>
    <textarea class="gsp-input" rows="3" spellcheck="false" placeholder="Gõ đề bài / lời giải… (/tg, /dd, /ss, >=, <=, $x^2$)"></textarea>
    <div class="gsp-foot">Xem trước ngay trên hình · Ctrl+Enter: xong · Esc: hủy · kéo thanh trên để dời</div>`;
  stage.appendChild(el);
  const ta = el.querySelector('textarea');
  ta.value = item.text || '';
  gspEditorState = { item, isNew, orig: { text: item.text, mode: item.mode, x: item.x, y: item.y, scale: item.scale }, el, pos: null };
  const syncModeBtns = () => el.querySelectorAll('[data-gsp-mode]').forEach((b) => b.classList.toggle('primary', b.dataset.gspMode === item.mode));
  syncModeBtns();
  const live = () => { item.text = ta.value; renderCanvasOverlayCards(); };
  ta.addEventListener('input', () => { applyLiveNaturalTyping(ta); live(); });
  ta.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); // không để Ctrl+Z / Delete / phím tắt khác lọt ra canvas
    if (ev.key === 'Escape') { ev.preventDefault(); closeGspEditor('cancel'); }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeGspEditor('commit'); }
  });
  el.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    const m = ev.target.closest('[data-gsp-mode]');
    if (m) { item.mode = m.dataset.gspMode; syncModeBtns(); live(); return; }
    if (ev.target.closest('[data-gsp-ok]')) { closeGspEditor('commit'); return; }
    if (ev.target.closest('[data-gsp-cancel]')) { closeGspEditor('cancel'); return; }
    const bar = ev.target.closest('[data-gsp-drag]');
    if (bar) {
      const r = el.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      const g = { dx: ev.clientX - r.left, dy: ev.clientY - r.top, sr };
      const mv = (e2) => { gspEditorState.pos = { x: e2.clientX - g.sr.left - g.dx, y: e2.clientY - g.sr.top - g.dy }; positionGspEditor(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      ev.preventDefault();
    }
  });
  renderCanvasOverlayCards();
  positionGspEditor();
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 10);
}

// bấm ra ngoài khung soạn → giữ nội dung (như GSP); bấm đúp vào thẻ chữ → sửa
document.addEventListener('pointerdown', (e) => {
  if (!gspEditorState) return;
  if (e.target.closest('.gsp-editor')) return;
  if (e.target.closest('#canvasOverlayLayer [data-txt-id="' + gspEditorState.item.id + '"]')) return;
  closeGspEditor('commit');
}, true);
document.getElementById('canvasOverlayLayer').addEventListener('dblclick', (e) => {
  const card = e.target.closest('[data-txt-id]');
  if (!card) return;
  const it = canvasAnnotations.texts.find((t) => t.id === card.dataset.txtId);
  if (it) openAddCanvasTextModal(it.x, it.y, it);
});

// Wire Ink Bar, Image Upload/Paste/Drop, Overlay Card Drag & LaTeX Studio Upgrades
document.getElementById('inkBar').addEventListener('click', (e) => {
  const dot = e.target.closest('[data-ink-col]');
  if (dot) {
    inkState.color = dot.dataset.inkCol;
    document.querySelectorAll('#inkBar .ink-dot').forEach((d) => d.classList.toggle('active', d === dot));
  }
});
document.getElementById('inkSizeSlider').addEventListener('input', (e) => {
  const v = Number(e.target.value) || 3;
  if (inkState.eraser) inkState.eraserSize = v; else inkState.size = v;
  scheduler.requestRender();
});
document.getElementById('btnInkEraser').addEventListener('click', () => {
  inkState.eraser = !inkState.eraser;
  updateInkBarMode();
  canvas.style.cursor = inkState.eraser ? 'none' : 'crosshair';
});
document.getElementById('btnInkRedo').addEventListener('click', () => {
  if (engine.redo()) { syncUI(); scheduler.requestRender(); }
});
document.getElementById('btnInkHighlighter').addEventListener('click', (e) => {
  inkState.highlighter = !inkState.highlighter;
  e.currentTarget.classList.toggle('active', inkState.highlighter);
});
document.getElementById('btnInkUndo').addEventListener('click', () => {
  // v15.4: dùng Undo chung (cả nét vẽ lẫn nét đã tẩy đều hoàn tác được)
  if (engine.undo()) { syncUI(); markProjectDirty('scene'); scheduler.requestRender(); }
});
document.getElementById('btnInkClear').addEventListener('click', () => {
  if (canvasAnnotations.inkStrokes.length) engine.pushHistory();
  canvasAnnotations.inkStrokes = [];
  markProjectDirty('scene');
  scheduler.requestRender();
  showToast('Đã xóa toàn bộ nét nháp');
});

document.getElementById('btnInsertImageTool').addEventListener('click', () => {
  document.getElementById('insertImageInput').click();
});
document.getElementById('insertImageInput').addEventListener('change', (e) => {
  const f = e.target.files && e.target.files[0];
  if (f) addImageFromFile(f, 36, 56);
  e.target.value = '';
});

// Clipboard Paste (Ctrl+V) & Drag-and-Drop Image onto Stage
window.addEventListener('paste', (e) => {
  if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
  const items = e.clipboardData && e.clipboardData.items;
  if (!items) return;
  for (const it of items) {
    if (it.type && it.type.startsWith('image/')) {
      const f = it.getAsFile();
      if (f) { e.preventDefault(); addImageFromFile(f, 40, 64); return; }
    }
  }
});
const stageElForDrop = document.getElementById('stage');
stageElForDrop.addEventListener('dragover', (e) => {
  if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault();
});
stageElForDrop.addEventListener('drop', (e) => {
  const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
  if (f && f.type && f.type.startsWith('image/')) {
    e.preventDefault();
    const r = stageElForDrop.getBoundingClientRect();
    addImageFromFile(f, e.clientX - r.left - 80, e.clientY - r.top - 40);
  }
});

// Drag / Resize / Edit / Delete Overlay Cards
// v15.4: giới hạn ảnh mới — thu nhỏ tới 60px, phóng to tới 6000px (trước đây tối đa 640px, bị CSS chặn ở 480px)
const IMG_MIN_W = 60, IMG_MAX_W = 6000;
function clampImgWidth(w) { return Math.max(IMG_MIN_W, Math.min(IMG_MAX_W, Math.round(w))); }
let resizingImg = null;
let draggingCard = null;
const overlayEl = document.getElementById('canvasOverlayLayer');
overlayEl.addEventListener('pointerdown', (e) => {
  const del = e.target.closest('[data-del-card]');
  if (del) {
    const [kind, id] = del.dataset.delCard.split(':');
    if (kind === 'img') canvasAnnotations.images = canvasAnnotations.images.filter((x) => x.id !== id);
    else canvasAnnotations.texts = canvasAnnotations.texts.filter((x) => x.id !== id);
    renderCanvasOverlayCards();
    markProjectDirty('scene');
    return;
  }
  const rs = e.target.closest('[data-img-rs]');
  if (rs) {
    const [corner, id] = rs.dataset.imgRs.split(':');
    const it = canvasAnnotations.images.find((x) => x.id === id);
    const cardEl = rs.closest('.canvas-card');
    const imgEl = cardEl && cardEl.querySelector('img');
    if (it && cardEl && imgEl && !it.locked) {
      const r = imgEl.getBoundingClientRect();
      const ar = it.ar || (imgEl.naturalWidth && imgEl.naturalHeight ? imgEl.naturalWidth / imgEl.naturalHeight : r.width / Math.max(1, r.height));
      resizingImg = { it, cardEl, corner, ar, startW: it.w || cardEl.offsetWidth, startH: r.height, startX: e.clientX, startY: e.clientY, origX: it.x, origY: it.y };
      e.preventDefault();
      e.stopPropagation();
    } else if (it && it.locked) {
      showToast('Ảnh đang khóa — bấm 🔓 để mở khóa trước khi đổi cỡ');
    }
    return;
  }
  const sz = e.target.closest('[data-img-sz]');
  if (sz) {
    const [dir, id] = sz.dataset.imgSz.split(':');
    const it = canvasAnnotations.images.find((x) => x.id === id);
    if (it) {
      it.w = clampImgWidth((it.w || 260) * (dir === 'plus' ? 1.25 : 0.8));
      renderCanvasOverlayCards();
      markProjectDirty('scene');
    }
    return;
  }
  const lk = e.target.closest('[data-img-lock]');
  if (lk) {
    const it = canvasAnnotations.images.find((x) => x.id === lk.dataset.imgLock);
    if (it) { it.locked = !it.locked; renderCanvasOverlayCards(); markProjectDirty('scene'); }
    return;
  }
  const ts = e.target.closest('[data-txt-sc]');
  if (ts) {
    const [dir, id] = ts.dataset.txtSc.split(':');
    const it = canvasAnnotations.texts.find((x) => x.id === id);
    if (it) {
      it.scale = Math.max(0.6, Math.min(8.0, Number(((it.scale || 1) + (dir === 'plus' ? 0.35 : -0.25)).toFixed(2))));
      renderCanvasOverlayCards(); markProjectDirty('scene');
    }
    return;
  }
  const ed = e.target.closest('[data-edit-txt]');
  if (ed) {
    const it = canvasAnnotations.texts.find((x) => x.id === ed.dataset.editTxt);
    if (it) openAddCanvasTextModal(it.x, it.y, it);
    return;
  }
  const bar = e.target.closest('[data-drag-card]');
  if (bar) {
    const [kind, id] = bar.dataset.dragCard.split(':');
    const arr = kind === 'img' ? canvasAnnotations.images : canvasAnnotations.texts;
    const item = arr.find((x) => x.id === id);
    if (item && !item.locked) {
      draggingCard = { item, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y, cardEl: bar.closest('.canvas-card') };
      e.preventDefault();
    }
  }
});
window.addEventListener('pointermove', (e) => {
  if (resizingImg) {
    const g = resizingImg;
    const east = g.corner.endsWith('e');
    const north = g.corner.startsWith('n');
    const dx = e.clientX - g.startX;
    const newW = clampImgWidth(g.startW + (east ? dx : -dx));
    const newH = newW / g.ar;
    g.it.w = newW;
    g.it.x = east ? g.origX : g.origX + (g.startW - newW);
    g.it.y = north ? g.origY + (g.startH - newH) : g.origY;
    g.cardEl.style.width = newW + 'px';
    g.cardEl.style.left = g.it.x + 'px';
    g.cardEl.style.top = g.it.y + 'px';
    return;
  }
  if (!draggingCard) return;
  draggingCard.item.x = Math.max(4, draggingCard.origX + (e.clientX - draggingCard.startX));
  draggingCard.item.y = Math.max(4, draggingCard.origY + (e.clientY - draggingCard.startY));
  if (draggingCard.cardEl) {
    draggingCard.cardEl.style.left = `${draggingCard.item.x}px`;
    draggingCard.cardEl.style.top = `${draggingCard.item.y}px`;
  }
});
window.addEventListener('pointerup', () => {
  if (resizingImg) { resizingImg = null; renderCanvasOverlayCards(); markProjectDirty('scene'); return; }
  if (draggingCard) { draggingCard = null; markProjectDirty('scene'); }
});

// LaTeX Studio Upgrades: Insert Live Measurements + Olympiad Problem/Solution Template
document.getElementById('btnLatexInsMeasure').addEventListener('click', () => {
  const lines = [];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.result.defined) continue;
    const v = n.result.value;
    if (v.kind === 'measure_dist') lines.push(`$${v.name} = ${v.dist.toFixed(2)}$`);
    else if (v.kind === 'measure_angle') lines.push(`$\\widehat{${(v.name || '').replace('∠', '')}} = ${v.isRight ? '90^\\circ' : v.deg.toFixed(1) + '^\\circ'}$`);
  }
  if (!lines.length) { showToast('Chưa có số đo cạnh hoặc góc nào trên hình'); return; }
  const ed = document.getElementById('latexEditor');
  ed.value = (ed.value ? ed.value + '\n' : '') + 'Các số đo trên hình: ' + lines.join(', ') + '.';
  renderStudioPreview();
  showToast(`Đã chèn ${lines.length} số đo vào bài LaTeX`);
});
document.getElementById('btnLatexTplProblem').addEventListener('click', () => {
  const ed = document.getElementById('latexEditor');
  const tpl = `**Đề bài.** Cho /tg ABC nội tiếp đường tròn (O).\n\n**Lời giải.** Ta có /tg ABM /dd /tg ACN, suy ra AB/AC = MB/MC.\n\n**Nhận xét.** Có thể mở rộng kết quả bằng phép nghịch đảo tâm A.`;
  ed.value = ed.value ? ed.value + '\n\n' + tpl : tpl;
  renderStudioPreview();
  showToast('Đã chèn khung Đề bài / Lời giải chuẩn Olympiad');
});

// === v15.4: PHÂN QUYỀN — ADMIN chỉ Owner, PRO cấp theo từng tài khoản ===
// Lưu ý kiến trúc: ứng dụng chạy hoàn toàn trên trình duyệt (Zero-Server) nên mọi kiểm tra
// quyền đều ở phía client. Danh tính lấy từ Google (userinfo qua access token), danh sách PRO
// lấy từ file tĩnh roles.json do Owner commit lên repo. Người dùng thường không có cách nào
// bật tag ADMIN qua giao diện hay localStorage.
const OWNER_EMAIL = 'chi.nguyen@dnes.vn';
const ROLES_URL = './roles.json';
const SHOW_PRO_BADGE_KEY = 'ginvertex_show_pro_badge_v1';
const TOUR_SEEN_KEY = 'ginvertex_tour_v13_seen';

const rolesRegistry = { pro: new Set(), loaded: false, localDraft: null };
let identityVerifying = false;

function getVerifiedEmail() {
  if (!authState.accessToken || !authState.emailVerified) return '';
  return String(authState.user && authState.user.email || '').toLowerCase().trim();
}

function isOwnerAccount() {
  const e = getVerifiedEmail();
  return !!e && e === OWNER_EMAIL.toLowerCase();
}

function isProAccount() {
  const e = getVerifiedEmail();
  if (!e) return false;
  if (isOwnerAccount()) return true;
  return rolesRegistry.pro.has(e);
}

// Trả về 'owner' | 'pro' | '' (giữ tên cũ để tương thích hook kiểm thử)
function resolveUserRole() {
  if (isOwnerAccount()) return 'owner';
  if (isProAccount()) return 'pro';
  return '';
}

function getShowProBadgePref() {
  try { return localStorage.getItem(SHOW_PRO_BADGE_KEY) !== '0'; } catch (_) { return true; }
}
function setShowProBadgePref(on, sync = true) {
  try { localStorage.setItem(SHOW_PRO_BADGE_KEY, on ? '1' : '0'); } catch (_) {}
  updateRoleBadgeUI();
  if (sync && typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
}

async function loadRolesRegistry() {
  try {
    const res = await fetch(ROLES_URL + '?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const data = await res.json();
    const list = Array.isArray(data.pro) ? data.pro : [];
    rolesRegistry.pro = new Set(list.map((x) => String(x).toLowerCase().trim()).filter(Boolean));
    rolesRegistry.loaded = true;
  } catch (_) {
    rolesRegistry.loaded = false;
  }
  updateRoleBadgeUI();
}

// Xác thực lại danh tính bằng Google mỗi khi có token nhưng email chưa được xác nhận
// (ví dụ token khôi phục từ sessionStorage hoặc đồng bộ giữa các tab)
async function verifyIdentityIfNeeded() {
  if (identityVerifying || !authState.accessToken || authState.emailVerified) return;
  identityVerifying = true;
  try {
    const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
      headers: { Authorization: 'Bearer ' + authState.accessToken },
    });
    if (res.ok) {
      const info = await res.json();
      authState.user = {
        name: info.name || info.email || 'Người dùng Google',
        email: info.email || '',
        picture: info.picture || '',
      };
      authState.emailVerified = !!info.email && info.email_verified !== false;
    }
  } catch (_) {}
  identityVerifying = false;
  updateRoleBadgeUI();
}

function updateRoleBadgeUI() {
  const badge = document.getElementById('userRoleBadge');
  const proToggle = document.getElementById('btnMenuToggleRole');
  const ownerBtn = document.getElementById('btnMenuOwnerPanel');
  if (authState.accessToken && !authState.emailVerified) verifyIdentityIfNeeded();
  const owner = isOwnerAccount();
  const pro = isProAccount();
  if (ownerBtn) ownerBtn.style.display = owner ? '' : 'none';
  if (proToggle) {
    proToggle.style.display = pro ? '' : 'none';
    proToggle.textContent = getShowProBadgePref() ? '👑 Ẩn huy hiệu PRO' : '👑 Hiện huy hiệu PRO';
  }
  if (!badge) return;
  if (owner) {
    badge.style.display = 'inline-flex';
    badge.className = 'role-badge admin';
    badge.textContent = 'ADMIN';
  } else if (pro && getShowProBadgePref()) {
    badge.style.display = 'inline-flex';
    badge.className = 'role-badge pro';
    badge.textContent = 'PRO';
  } else {
    badge.style.display = 'none';
    badge.textContent = '';
  }
}

document.getElementById('btnMenuToggleRole').addEventListener('click', () => {
  document.getElementById('userDropdown').classList.remove('open');
  if (!isProAccount()) return;
  const next = !getShowProBadgePref();
  setShowProBadgePref(next);
  showToast(next ? 'Đã bật hiển thị huy hiệu PRO' : 'Đã ẩn huy hiệu PRO trên giao diện của bạn');
});

// Bảng điều khiển Owner: quản lý danh sách PRO (chỉ Owner nhìn thấy & mở được)
function openOwnerPanel() {
  if (!isOwnerAccount()) return; // kiểm tra lại ở tầng trạng thái, không chỉ ẩn nút
  const draft = new Set(rolesRegistry.pro);
  const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
  const renderRows = () => {
    const box = document.getElementById('ownerProList');
    if (!box) return;
    const arr = Array.from(draft).sort();
    box.innerHTML = arr.length
      ? arr.map((e) => `<div class="owner-row"><span>${esc(e)}</span><button type="button" class="mini-btn" data-owner-del="${esc(e)}">Tắt PRO</button></div>`).join('')
      : '<div class="owner-empty">Chưa có tài khoản PRO nào (Owner luôn có PRO).</div>';
  };
  const buildJson = () => JSON.stringify({ pro: Array.from(draft).sort() }, null, 2) + '\n';
  openModal(
    '🛡 Bảng điều khiển Owner — Quản lý PRO',
    `<p class="owner-intro">Bật/tắt quyền <strong>PRO</strong> theo email Google. Vì ứng dụng không có máy chủ, danh sách có hiệu lực với mọi người sau khi bạn commit file <code>roles.json</code> bên dưới lên repo (Vercel tự deploy lại).</p>
     <div class="owner-add"><input type="email" id="ownerProEmail" class="expr-input" placeholder="email@gmail.com" /><button type="button" class="btn primary" id="ownerProAdd">Bật PRO</button></div>
     <div id="ownerProList" class="owner-list"></div>
     <textarea id="ownerJsonOut" class="code-box" readonly style="height:110px;"></textarea>`,
    [
      { label: 'Sao chép roles.json', onClick: () => copyText(buildJson()) },
      { label: 'Tải roles.json', onClick: () => {
          const blob = new Blob([buildJson()], { type: 'application/json' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a'); a.href = url; a.download = 'roles.json'; a.click();
          URL.revokeObjectURL(url);
        } },
      { label: 'Áp dụng thử ngay trên máy này', primary: true, onClick: () => {
          rolesRegistry.pro = new Set(draft);
          updateRoleBadgeUI();
          showToast('Đã áp dụng tạm thời. Hãy commit roles.json để có hiệu lực cho mọi người.');
        } },
      { label: 'Đóng', onClick: closeModal },
    ]
  );
  const refreshOut = () => { const o = document.getElementById('ownerJsonOut'); if (o) o.value = buildJson(); };
  renderRows(); refreshOut();
  document.getElementById('ownerProAdd').addEventListener('click', () => {
    const inp = document.getElementById('ownerProEmail');
    const v = String(inp.value || '').toLowerCase().trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) { showToast('Email không hợp lệ'); return; }
    draft.add(v); inp.value = ''; renderRows(); refreshOut();
  });
  document.getElementById('ownerProList').addEventListener('click', (e) => {
    const b = e.target.closest('[data-owner-del]');
    if (!b) return;
    draft.delete(b.dataset.ownerDel); renderRows(); refreshOut();
  });
}
(function wireOwnerBtn() {
  const b = document.getElementById('btnMenuOwnerPanel');
  if (b) b.addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('open');
    openOwnerPanel();
  });
})();

const TOUR_STEPS = [
  {
    title: '1/5 · Chào mừng đến với G-InverTeX',
    body: 'Ứng dụng vẽ hình học Olympiad và soạn thảo LaTeX chuyên sâu. Bảng bên trái gom 6 nhóm công cụ khoa học — bạn có thể kéo viền đổi độ rộng hoặc kéo-thả sắp xếp lại nút theo thói quen.',
  },
  {
    title: '2/5 · Đa chọn, Kéo tên điểm & Dời cụm hình',
    body: 'Giữ <strong>Ctrl + Click</strong> hoặc <strong>kéo chuột phải</strong> để khoanh chọn nhiều đối tượng, sau đó kéo bất kỳ điểm nào trong nhóm để di chuyển đồng loạt. Bạn cũng có thể kéo trực tiếp <strong>tên điểm</strong> để né đường vẽ, hoặc dùng <strong>✥ Dời cụm hình</strong> để kéo nguyên một tam giác độc lập.',
  },
  {
    title: '3/5 · Gán tính chất điểm, Phép Quay & Macro có thứ tự',
    body: 'Dùng <strong>🔗 Gán tính chất</strong> để biến điểm tự do A chạy theo Trực tâm H / Tâm nội I rồi gỡ ra bất cứ lúc nào. Dùng <strong>✨ + Tạo công cụ mới</strong> có đánh số thứ tự đầu vào <code>#1, #2, #3</code> và xem trước live theo chuột.',
  },
  {
    title: '4/5 · Bút nháp, Dán ảnh đề bài (Ctrl+V) & LaTeX trên hình',
    body: 'Nhấn <strong>Ctrl + V</strong> hoặc kéo-thả ảnh chụp đề bài thẳng vào khung vẽ. Dùng <strong>🖍 Bút nháp</strong> để khoanh tròn/dạ quang và <strong>𝐓 Chữ / LaTeX</strong> để đặt ghi chú hoặc công thức ngay bên cạnh hình.',
  },
  {
    title: '5/5 · Dark Mode, Mod màu dịu mắt, 165 FPS & Lưu Drive',
    body: 'Bấm <strong>🌙 Tối</strong> hoặc <strong>🎨 Màu</strong> để chỉnh bảng màu dịu mắt (cạnh luôn sắc nét ở nền tối), kéo thanh trượt <strong>10–165 FPS</strong> & chế độ đường dự kiến ở góc dưới trái, và bấm <strong>Đăng nhập Google</strong> để tự động lưu lên Drive.',
  },
];

function openOnboardingTour(stepIdx = 0) {
  let idx = Math.max(0, Math.min(TOUR_STEPS.length - 1, stepIdx));
  const st = TOUR_STEPS[idx];
  const dots = TOUR_STEPS.map((_, i) => `<span class="tour-dot ${i === idx ? 'active' : ''}"></span>`).join('');
  openModal(
    `❓ ${st.title}`,
    `<div style="font-size:var(--fs-md); line-height:1.65;">${st.body}</div><div class="tour-step-dots">${dots}</div>`,
    [
      ...(idx > 0 ? [{ label: '← Trước', onClick: () => openOnboardingTour(idx - 1) }] : []),
      idx < TOUR_STEPS.length - 1
        ? { label: 'Tiếp theo →', primary: true, onClick: () => openOnboardingTour(idx + 1) }
        : {
            label: 'Bắt đầu vẽ ngay!',
            primary: true,
            onClick: () => {
              try { localStorage.setItem(TOUR_SEEN_KEY, '1'); } catch (_) {}
              closeModal();
            },
          },
    ]
  );
}

document.getElementById('btnOnboardingTour').addEventListener('click', () => openOnboardingTour(0));
document.getElementById('mobActTour').addEventListener('click', () => {
  document.getElementById('mobileMoreMenu').classList.remove('open');
  openOnboardingTour(0);
});
document.getElementById('mobActLoupe').addEventListener('click', (e) => {
  mobileLoupeEnabled = !mobileLoupeEnabled;
  e.currentTarget.textContent = mobileLoupeEnabled ? '🔍 Kính lúp: Bật' : '🔍 Kính lúp: Tắt';
  showToast(mobileLoupeEnabled ? 'Đã bật Kính lúp bắt điểm' : 'Đã tắt Kính lúp bắt điểm');
});
document.getElementById('mobActDock').addEventListener('click', (e) => {
  const dock = document.getElementById('mobileDock');
  if (!dock) return;
  const hidden = dock.style.display === 'none';
  dock.style.display = hidden ? '' : 'none';
  e.currentTarget.textContent = hidden ? '📱 Thanh Dock: Bật' : '📱 Thanh Dock: Ẩn';
  resizeCanvas();
});

// === v12: DARK MODE CONTROLLER ===
const THEME_STORAGE_KEY = 'invertex_theme';
function applyThemeMode(mode, shouldSync = true) {
  const isDark = mode === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  try { localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light'); } catch (_) {}
  if (shouldSync && typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
  if (typeof scheduler !== 'undefined') scheduler.requestRender();
}
document.getElementById('mobActThemeMod').addEventListener('click', () => {
  document.getElementById('mobileMoreMenu').classList.remove('open');
  openThemeModModal();
});

// Topbar Hide/Show + 'H' shortcut
function toggleTopbarVisibility() {
  const root = document.getElementById('appRoot');
  if (!root) return;
  root.classList.toggle('topbar-hidden');
  resizeCanvas();
}
document.getElementById('btnHideTopbar').addEventListener('click', toggleTopbarVisibility);
document.getElementById('btnShowTopbar').addEventListener('click', toggleTopbarVisibility);
window.addEventListener('keydown', (e) => {
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
  if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') {
    toggleTopbarVisibility();
  } else if (e.key === 'Enter' && uiState.tool === 'locus' && uiState.selection.length >= 2) {
    e.preventDefault();
    finalizeLocusSelection();
  }
});

// Ghost Preview custom color
let customGhostColor = '';
document.getElementById('ghostColorPicker').addEventListener('input', (e) => {
  customGhostColor = e.target.value;
  scheduler.requestRender();
});

// Hit-test freehand ink stroke (screen pixel distance <= 10px)
function hitTestInkStroke(sx, sy) {
  const strokes = canvasAnnotations.inkStrokes || [];
  for (let i = strokes.length - 1; i >= 0; i--) {
    const pts = strokes[i].pts;
    if (!pts || pts.length < 2) continue;
    for (let j = 0; j < pts.length - 1; j++) {
      const p1 = camera.worldToScreen(pts[j].x, pts[j].y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(pts[j + 1].x, pts[j + 1].y, { x: 0, y: 0 });
      const vx = p2.x - p1.x, vy = p2.y - p1.y;
      const l2 = vx * vx + vy * vy || 1;
      const t = Math.max(0, Math.min(1, ((sx - p1.x) * vx + (sy - p1.y) * vy) / l2));
      if (Math.hypot(sx - (p1.x + vx * t), sy - (p1.y + vy * t)) <= 10) return i;
    }
  }
  return -1;
}

// === v14: LOCUS ENGINE (1 or Multiple Driver Points + Asymptote Break) ===
function computeLocusPolylines(targetId, driverIds, engRef) {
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

function finalizeLocusSelection() {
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

document.getElementById('btnConfirmLocus').addEventListener('click', finalizeLocusSelection);

// --- 10.4 v11 Wiring: Perf Sliders, Cancel Step, Double-Click Rename, Spacebar Pan ---
document.getElementById('btnPerfSliders').addEventListener('click', (e) => {
  e.stopPropagation();
  document.getElementById('perfPopover').classList.toggle('open');
});
document.getElementById('btnClosePerfPopover').addEventListener('click', () => {
  document.getElementById('perfPopover').classList.remove('open');
});
document.addEventListener('click', (e) => {
  if (!e.target.closest('#perfPopover') && !e.target.closest('#btnPerfSliders')) {
    document.getElementById('perfPopover').classList.remove('open');
  }
});
document.getElementById('fpsSlider').addEventListener('input', (e) => {
  setTargetFps(Number(e.target.value), true);
});
document.getElementById('frameBudgetSlider').addEventListener('input', (e) => {
  setRenderFrameBudget(Number(e.target.value), true);
});
document.getElementById('btnResetPerf').addEventListener('click', () => {
  setTargetFps(30, true);
  setRenderFrameBudget(4, true);
  showToast('Đã khôi phục mặc định: 30 FPS · Mức 4');
});

document.getElementById('btnBulkDelete').addEventListener('click', deleteMultiSelected);

// Phase 1 Mục 4: Cross-tab Auth Session Sharing via BroadcastChannel (zero localStorage token leak!)
let authBroadcast = null;
try {
  if (typeof BroadcastChannel !== 'undefined') {
    authBroadcast = new BroadcastChannel('olympiad_dgs_auth_sync_v1');
    authBroadcast.onmessage = (ev) => {
      const msg = ev.data || {};
      if (msg.type === 'REQ_AUTH' && authState.accessToken && authState.tokenExpiresAt > Date.now() + 60000) {
        authBroadcast.postMessage({
          type: 'RES_AUTH',
          accessToken: authState.accessToken,
          tokenExpiresAt: authState.tokenExpiresAt,
          user: authState.user,
        });
      } else if (msg.type === 'RES_AUTH' && !authState.accessToken && msg.accessToken && msg.tokenExpiresAt > Date.now() + 60000) {
        authState.accessToken = msg.accessToken;
        authState.tokenExpiresAt = msg.tokenExpiresAt;
        authState.user = msg.user || null;
        authState.sessionExpired = false;
        persistAuthSession();
        updateAuthUI();
        updateSavePill();
      } else if (msg.type === 'SIGN_OUT' && authState.accessToken) {
        authState.accessToken = null;
        authState.user = null;
        try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
        updateAuthUI();
        updateSavePill();
      }
    };
  }
} catch (_) {}

document.getElementById('btnCancelStep').addEventListener('click', () => {
  uiState.selection = [];
  comparePickBuf = { kind: null, first: null, pts: [] };
  updateHint();
  scheduler.requestRender();
  showToast('Đã hủy bước đang chọn');
});

// Double-click in move mode -> quick rename
canvas.addEventListener('dblclick', (e) => {
  if (uiState.tool !== 'move') return;
  const pos = getLocalXY(e);
  const hit = hitTest(pos.x, pos.y);
  if (hit && typeof openStylePopover === 'function') {
    openStylePopover(hit, pos.x, pos.y);
    const inp = document.getElementById('popNameInput');
    if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 20);
  }
});

// Spacebar Pan from any tool (Figma/GeoGebra style)
let spacePanHeld = false;
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space' && !spacePanHeld && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    e.preventDefault();
    spacePanHeld = true;
    canvas.style.cursor = 'grab';
  }
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Space' && spacePanHeld) {
    spacePanHeld = false;
    canvas.style.cursor = uiState.tool === 'move' ? 'grab' : 'crosshair';
  }
});

// Expose v10/v11 hooks for Verification Agents
window.__olympiadDgsV10 = {
  setTargetFps,
  getTargetFps: () => targetFps,
  classifyDistComparison,
  classifyAngleComparison,
  evalDistRef,
  evalAngleRef,
  getCompareList: () => compareList,
  setCompareList: (arr) => { compareList = arr; renderComparePanel(); },
  engine,
  touchMagnifier,
  buildSvgString,
  setRenderFrameBudget,
  getRenderFrameBudget: () => renderFrameBudget,
  drawGhostPreview,
  handleToolClick,
  setTool,
  uiState,
  deleteMultiSelected,
  updateMarqueeSelectionSet,
  buildRegularPolygonNodes,
  createDirectedAngleRay,
  createCircleRadiusExpr,
  extractMacroDefinition,
  replayMacroOnInputs,
  uiLayoutPrefs,
  applyUiLayoutPrefs,
  applyThemeMode,
  resolveCanvasColor,
  applyCustomThemePrefs,
  createRotateShapeNode,
  collectConnectedFreePoints,
  bindPointToTarget,
  unbindPointProperty,
  getCanvasAnnotations: () => canvasAnnotations,
  renderCanvasOverlayCards,
  resolveUserRole,
  openOnboardingTour,
  finalizeLocusSelection,
  hitTestInkStroke,
  drawEraserCursor,
  eraseInkAt,
};

async function initApp() {
  try {
    if (localStorage.getItem('olympiad_dgs_drafting_anim') === '1') {
      uiState.draftingAnim = true;
      document.getElementById('btnDraftingAnim').classList.add('active');
    }
    if (localStorage.getItem('olympiad_dgs_sketch_style') === '0') {
      uiState.sketchStyle = false;
      const sb = document.getElementById('btnSketchMode');
      if (sb) { sb.classList.remove('active'); sb.textContent = '⎯ Nét mượt'; }
    }
    const savedFps = Number(localStorage.getItem(FPS_STORAGE_KEY));
    if (Number.isFinite(savedFps) && savedFps >= 10) setTargetFps(savedFps, false);
    const savedBudget = Number(localStorage.getItem(FRAME_BUDGET_STORAGE_KEY));
    if (Number.isFinite(savedBudget) && savedBudget >= 1) setRenderFrameBudget(savedBudget, false);
    if (localStorage.getItem('olympiad_dgs_natural_type') === '0') {
      naturalTypeEnabled = false;
      const nb = document.getElementById('btnNaturalType');
      if (nb) nb.classList.remove('active');
    }
  } catch (_) {}
  loadToolboxConfig();
  applyToolboxConfig();
  loadCustomMacros();
  loadUiLayoutPrefs();
  upgradeToolSvgIcons();
  try { const st = localStorage.getItem(THEME_STORAGE_KEY); if (st === 'dark' || st === 'light') applyThemeMode(st, false); } catch (_) {}
  try { const ct = localStorage.getItem(CUSTOM_THEME_KEY); if (ct) applyCustomThemePrefs(JSON.parse(ct), false); } catch (_) {}
  try { const gm = localStorage.getItem(GHOST_MODE_KEY); if (gm && ['full','light','off'].includes(gm)) { ghostPreviewMode = gm; document.getElementById('ghostModeSelect').value = gm; } } catch (_) {}
  try { localStorage.removeItem('ginvertex_role_badge'); } catch (_) {} // xóa cờ ADMIN/PRO tự bật của phiên bản cũ
  updateRoleBadgeUI();
  loadRolesRegistry();
  try {
    const savedOri = localStorage.getItem('olympiad_dgs_orientation');
    if (savedOri && ['auto', 'landscape', 'portrait'].includes(savedOri)) {
      document.getElementById('orientationSelect').value = savedOri;
      applyOrientationMode(savedOri);
    }
  } catch (_) {}
  if (window.innerWidth <= 780) {
    document.getElementById('sidebar').classList.add('collapsed');
  }
  resizeCanvas();
  const hadSession = restoreAuthSession();
  updateAuthUI();
  if (hadSession) {
    GoogleDriveSync.syncSettingsFromDrive().catch(() => {});
    refreshProjectsFromDrive({ silent: true }).catch(() => {});
  } else {
    try { if (authBroadcast) authBroadcast.postMessage({ type: 'REQ_AUTH' }); } catch (_) {}
    const savedHint = getSavedUserHint();
    if (savedHint && savedHint.email && getConfiguredClientId()) {
      const signBtn = document.getElementById('btnGoogleAuth');
      if (signBtn) signBtn.title = `Kết nối lại nhanh (${savedHint.email})`;
    }
  }

  // Restore last active local project if present; otherwise start blank
  let restored = false;
  try {
    const lastId = localStorage.getItem(ACTIVE_PROJ_STORAGE_KEY);
    if (lastId) {
      const existing = await LocalProjectDB.get(lastId);
      if (existing) {
        hydrateWorkspaceFromProject(existing);
        restored = true;
      }
    }
  } catch (_) {}
  if (!restored) {
    projectState.isHydrating = true;
    projectState.currentId = generateProjectId();
    projectState.currentTitle = 'Bài toán chưa đặt tên';
    projectState.createdAt = Date.now();
    projectState.updatedAt = Date.now();
    loadPreset('blank');
    document.getElementById('presetSelect').value = 'blank';
    projectState.isHydrating = false;
    updateSavePill();
  }
}

window.addEventListener('blur', () => {
  if (uiState.visDrag && uiState.visDrag.active) { uiState.visDrag.active = false; scheduler.requestRender(); }
  if (uiState.marquee && uiState.marquee.active) finalizeMarqueeSelection();
  if (uiState.cropMode && uiState.cropMode.dragging) finalizeCropDrag();
  uiState.isPanning = false;
  uiState.draggingId = null;
  uiState.activePointers.clear();
  uiState.pinchState = null;
});
window.addEventListener('resize', () => { applyOrientationMode(orientationMode); resizeCanvas(); });
window.addEventListener('load', initApp);
if (document.readyState === 'complete') initApp();

// === v15.1: PORTALED SETTINGS POPOVER & GEOGEBRA CLASSIC TOP TOOLBAR CONTROLLER ===
(function initV15GeoGebraUI() {
  const btnSettings = document.getElementById('btnSettingsMenu');
  const popSettings = document.getElementById('settingsPopover');
  const btnCloseSettings = document.getElementById('btnCloseSettingsPop');

  // Portal #settingsPopover to document.body so it never gets clipped or trapped under any z-index
  if (popSettings && popSettings.parentElement !== document.body) {
    document.body.appendChild(popSettings);
  }

  // Collect all GeoGebra categories and portal their dropdown menus to document.body
  const catEntries = [];
  document.querySelectorAll('.ggb-cat').forEach((cat) => {
    const catKey = cat.dataset.cat;
    const catBtn = cat.querySelector('.ggb-cat-btn');
    const menu = cat.querySelector('.ggb-cat-menu');
    if (!catBtn || !menu) return;
    // Disable draggable on tool buttons inside dropdown menus so clicks never get swallowed by drag
    menu.querySelectorAll('.tool-btn').forEach((tb) => tb.removeAttribute('draggable'));
    if (menu.parentElement !== document.body) {
      document.body.appendChild(menu);
    }
    const firstToolBtn = menu.querySelector('.tool-btn[data-tool]');
    if (firstToolBtn && !catBtn.dataset.activeTool) {
      catBtn.dataset.activeTool = firstToolBtn.dataset.tool;
    }
    catEntries.push({ catKey, cat, catBtn, menu });
  });

  function closeSettingsPop() {
    if (popSettings) popSettings.classList.remove('open');
    if (btnSettings) btnSettings.classList.remove('open');
  }
  function closeAllGgbMenus() {
    catEntries.forEach(({ menu }) => menu.classList.remove('open'));
  }

  if (btnSettings && popSettings) {
    btnSettings.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      closeAllGgbMenus();
      const willOpen = !popSettings.classList.contains('open');
      if (willOpen) {
        const r = btnSettings.getBoundingClientRect();
        popSettings.style.top = `${Math.max(8, r.bottom + 6)}px`;
        popSettings.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
      }
      popSettings.classList.toggle('open', willOpen);
      btnSettings.classList.toggle('open', willOpen);
    });
    if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettingsPop);
    const autoCloseIds = [
      'btnMyProjects', 'btnObjects', 'btnCompareLive', 'btnThemeMod',
      'btnCustomizeTools', 'btnExportSvg', 'btnExportAsy', 'btnExportTikz',
      'btnOnboardingTour', 'btnHideTopbar'
    ];
    autoCloseIds.forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.addEventListener('click', () => setTimeout(closeSettingsPop, 0));
    });
  }

  const activeNameEl = document.getElementById('ggbActiveToolName');
  function syncGgbToolbarActive(toolId) {
    if (!toolId) return;
    catEntries.forEach(({ catBtn, menu }) => {
      const matchBtn = menu.querySelector(`.tool-btn[data-tool="${toolId}"]`);
      catBtn.classList.toggle('active', Boolean(matchBtn));
      if (matchBtn) {
        catBtn.dataset.activeTool = toolId;
        const icoSrc = matchBtn.querySelector('.tool-icon');
        const icoDst = catBtn.querySelector('.ggb-cat-ico');
        if (icoSrc && icoDst) icoDst.innerHTML = icoSrc.innerHTML;
        const lblText = matchBtn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || matchBtn.textContent.trim();
        catBtn.title = lblText;
        if (activeNameEl) activeNameEl.textContent = lblText;
      }
    });
  }

  function initCategoryDefaultIcons() {
    catEntries.forEach(({ catBtn, menu }) => {
      const firstTool = menu.querySelector('.tool-btn[data-tool]');
      if (firstTool) {
        const icoSrc = firstTool.querySelector('.tool-icon');
        const icoDst = catBtn.querySelector('.ggb-cat-ico');
        if (icoSrc && icoDst) icoDst.innerHTML = icoSrc.innerHTML;
      }
    });
    syncGgbToolbarActive((typeof uiState !== 'undefined' && uiState.tool) ? uiState.tool : 'move');
  }
  const btnQuickCust = document.getElementById('btnToolbarQuickCust');
  if (btnQuickCust) btnQuickCust.addEventListener('click', () => { if (typeof openCustomizeToolboxModal === 'function') openCustomizeToolboxModal(); });
  setTimeout(() => { initCategoryDefaultIcons(); if (typeof applyToolboxConfig === 'function') applyToolboxConfig(); }, 50);
  window.addEventListener('load', () => setTimeout(initCategoryDefaultIcons, 60));

  // UI Layout Mode Switcher: 'ggb' (New GeoGebra Top Bar) vs 'classic_left' (Old Left Sidebar)
  const UI_MODE_STORAGE_KEY = 'invertex_ui_layout_mode';
  const appRootEl = document.getElementById('appRoot');
  const sidebarElV15 = document.getElementById('sidebar');
  const btnSwitchUi = document.getElementById('btnSwitchUiMode');
  let currentUiMode = 'ggb';

  function applyUiLayoutMode(mode, persist = true) {
    const isClassic = mode === 'classic_left';
    currentUiMode = isClassic ? 'classic_left' : 'ggb';
    closeAllGgbMenus();
    if (appRootEl) appRootEl.classList.toggle('ui-classic-left', isClassic);

    // Move category menus: inside .ggb-cat when Classic Left, portaled to document.body when GeoGebra Top
    catEntries.forEach(({ cat, menu }) => {
      if (isClassic) {
        menu.classList.remove('open');
        menu.style.left = '';
        menu.style.top = '';
        if (menu.parentElement !== cat) cat.appendChild(menu);
      } else {
        cat.classList.remove('classic-collapsed');
        if (menu.parentElement !== document.body) document.body.appendChild(menu);
      }
    });

    if (sidebarElV15) {
      if (!isClassic) {
        sidebarElV15.style.width = '';
        sidebarElV15.style.flexBasis = '';
      } else if (typeof uiLayoutPrefs !== 'undefined' && Number.isFinite(uiLayoutPrefs.sidebarWidth) && window.innerWidth > 780) {
        const w = `${Math.max(190, Math.min(380, uiLayoutPrefs.sidebarWidth))}px`;
        sidebarElV15.style.width = w;
        sidebarElV15.style.flexBasis = w;
      }
    }

    if (btnSwitchUi) {
      btnSwitchUi.textContent = isClassic ? '🧭 Giao diện: Cũ (Cột trái)' : '🧭 Giao diện: Mới (GeoGebra)';
    }
    if (persist) {
      try { localStorage.setItem(UI_MODE_STORAGE_KEY, currentUiMode); } catch (_) {}
    }
    if (typeof resizeCanvas === 'function') setTimeout(resizeCanvas, 20);
  }

  if (btnSwitchUi) {
    btnSwitchUi.addEventListener('click', () => {
      applyUiLayoutMode(currentUiMode === 'ggb' ? 'classic_left' : 'ggb', true);
      if (typeof showToast === 'function') {
        showToast(currentUiMode === 'classic_left' ? 'Đã chuyển sang giao diện Cũ (Cột trái)' : 'Đã chuyển sang giao diện Mới (GeoGebra ngang)');
      }
    });
  }
  try {
    const savedUiMode = localStorage.getItem(UI_MODE_STORAGE_KEY);
    if (savedUiMode === 'classic_left' || savedUiMode === 'ggb') {
      applyUiLayoutMode(savedUiMode, false);
    } else {
      applyUiLayoutMode('ggb', false);
    }
  } catch (_) {
    applyUiLayoutMode('ggb', false);
  }

  // GeoGebra Classic click behavior (top bar) OR collapsible group header (classic left)
  catEntries.forEach(({ cat, catBtn, menu }) => {
    catBtn.addEventListener('click', (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (currentUiMode === 'classic_left') {
        cat.classList.toggle('classic-collapsed');
        return;
      }
      closeSettingsPop();
      const isOpen = menu.classList.contains('open');
      closeAllGgbMenus();

      // Activate this category's active/last-used tool immediately like GeoGebra Classic
      const targetTool = catBtn.dataset.activeTool;
      if (targetTool && typeof setTool === 'function' && (typeof uiState === 'undefined' || uiState.tool !== targetTool)) {
        setTool(targetTool);
      }

      if (!isOpen) {
        const rect = catBtn.getBoundingClientRect();
        menu.classList.add('open');
        const menuW = menu.offsetWidth || 260;
        const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
        const top = Math.min(rect.bottom + 6, window.innerHeight - 120);
        menu.style.left = `${left}px`;
        menu.style.top = `${top}px`;
      }
    });

    menu.addEventListener('click', (e) => {
      e.stopPropagation();
      const tBtn = e.target.closest('.tool-btn');
      if (!tBtn) return;
      const tid = tBtn.dataset.tool;
      if (tid && typeof setTool === 'function') {
        setTool(tid);
        syncGgbToolbarActive(tid);
      }
      closeAllGgbMenus();
    });
  });

  // Wrap setTool so programmatic switches (Esc, shortcuts, mobile dock) sync the top bar
  if (typeof setTool === 'function') {
    const origSetTool = setTool;
    setTool = function(t) {
      if (!t) return;
      const r = origSetTool.apply(this, arguments);
      syncGgbToolbarActive(t);
      if (typeof renderPinnedQuickTools === 'function') renderPinnedQuickTools();
      return r;
    };
  }

  // Outside click & Escape closes all portaled popovers
  document.addEventListener('click', (e) => {
    if (popSettings && !popSettings.contains(e.target) && (!btnSettings || !btnSettings.contains(e.target))) {
      closeSettingsPop();
    }
    const clickedInsideGgb = catEntries.some(({ catBtn, menu }) => catBtn.contains(e.target) || menu.contains(e.target));
    if (!clickedInsideGgb) {
      closeAllGgbMenus();
    }
  });
  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      closeSettingsPop();
      closeAllGgbMenus();
    }
  });
  window.addEventListener('resize', () => {
    closeAllGgbMenus();
    closeSettingsPop();
  });
})();

// === v15.2: DRAGGABLE FLOATING WINDOWS / MODALS / POPOVERS ===
(function initDraggableWindows() {
  const HANDLE_SEL = '.modal-head, .dgs-modal-header, .settings-pop-head, .pop-head, .compare-head';
  const WIN_SEL = '.modal, .dgs-modal-card, .settings-popover, .style-popover, .compare-panel';
  let dragState = null;

  document.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    if (e.target.closest('button, input, select, textarea, a, [contenteditable]')) return;
    const handle = e.target.closest(HANDLE_SEL);
    if (!handle) return;
    const win = handle.closest(WIN_SEL);
    if (!win) return;

    const rect = win.getBoundingClientRect();
    win.classList.add('win-drag-positioned');
    win.style.position = 'fixed';
    win.style.left = `${rect.left}px`;
    win.style.top = `${rect.top}px`;
    win.style.right = 'auto';
    win.style.bottom = 'auto';
    win.style.width = `${rect.width}px`;

    dragState = {
      win,
      pointerId: e.pointerId,
      offsetX: e.clientX - rect.left,
      offsetY: e.clientY - rect.top,
      w: rect.width,
      h: rect.height,
    };
    try { handle.setPointerCapture(e.pointerId); } catch (_) {}
    e.preventDefault();
  });

  document.addEventListener('pointermove', (e) => {
    if (!dragState || e.pointerId !== dragState.pointerId) return;
    const maxLeft = Math.max(8, window.innerWidth - Math.min(dragState.w, 120));
    const maxTop = Math.max(8, window.innerHeight - 48);
    const nx = Math.max(-dragState.w + 100, Math.min(maxLeft, e.clientX - dragState.offsetX));
    const ny = Math.max(4, Math.min(maxTop, e.clientY - dragState.offsetY));
    dragState.win.style.left = `${nx}px`;
    dragState.win.style.top = `${ny}px`;
  });

  function stopDrag(e) {
    if (!dragState) return;
    if (e && e.pointerId !== undefined && e.pointerId !== dragState.pointerId) return;
    dragState = null;
  }
  document.addEventListener('pointerup', stopDrag);
  document.addEventListener('pointercancel', stopDrag);
})();


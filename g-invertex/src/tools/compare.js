import { engine } from '../app/context.js';
import { state } from '../app/state.js';
import { EPS } from '../core/math.js';

import { hitTest } from '../render/hit-snap.js';
import { setHint, setTool, showToast } from './interaction.js';
import { markProjectDirty } from '../storage/autosave.js';

// --- 10.2 Live Comparison Engine (Distances & Angles) ---
state.compareList = [];
state.comparePickBuf = { kind: null, first: null, pts: [] };

export function evalDistRef(ref) {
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

export function evalAngleRef(ref) {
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

export function classifyDistComparison(d1, d2) {
  const tol = 1e-4 * Math.max(1, d1, d2);
  if (Math.abs(d1 - d2) <= tol) return { cls: 'eq', text: '= Bằng nhau' };
  if (Math.abs(d1 - 2 * d2) <= tol) return { cls: 'dbl', text: 'Gấp đôi (a = 2b)' };
  if (Math.abs(d2 - 2 * d1) <= tol) return { cls: 'dbl', text: 'Một nửa (b = 2a)' };
  return { cls: 'ineq', text: d1 > d2 ? 'Cạnh 1 > Cạnh 2' : 'Cạnh 1 < Cạnh 2' };
}

export function classifyAngleComparison(a1, a2) {
  const tol = 0.05;
  if (Math.abs(a1 - a2) <= tol) return { cls: 'eq', text: '= Bằng nhau' };
  if (Math.abs(a1 + a2 - 180) <= tol) return { cls: 'supp', text: 'Bù nhau (180° · Nội tiếp)' };
  if (Math.abs(a1 + a2 - 90) <= tol) return { cls: 'comp', text: 'Phụ nhau (90°)' };
  if (Math.abs(a1 - 2 * a2) <= tol) return { cls: 'dbl', text: 'Gấp đôi (∠1 = 2·∠2)' };
  if (Math.abs(a2 - 2 * a1) <= tol) return { cls: 'dbl', text: 'Gấp đôi (∠2 = 2·∠1)' };
  return { cls: 'ineq', text: a1 > a2 ? '∠1 > ∠2' : '∠1 < ∠2' };
}

export function describeDistRef(ref) {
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

export function describeAngleRef(ref) {
  if (ref.type === 'angle_node') {
    const n = engine.nodes.get(ref.id);
    return (n && n.result.defined && n.result.value.name) ? n.result.value.name : '∠';
  }
  const pA = engine.nodes.get(ref.ids[0]), pB = engine.nodes.get(ref.ids[1]), pC = engine.nodes.get(ref.ids[2]);
  return `∠${pA?.label || '?'}${pB?.label || '?'}${pC?.label || '?'}`;
}

export function handleComparePick(tool, sx, sy) {
  if (state.comparePickBuf.kind !== tool) {
    state.comparePickBuf = { kind: tool, first: null, pts: [] };
  }
  if (tool === 'cmp_dist') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    const hitSeg = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'segment');
    let pickedRef = null;
    if (state.comparePickBuf.pts.length === 0 && hitSeg && !hitPt) {
      pickedRef = { type: 'seg', id: hitSeg.id };
    } else if (hitPt) {
      state.comparePickBuf.pts.push(hitPt.id);
      if (state.comparePickBuf.pts.length === 2) {
        pickedRef = { type: 'pts', ids: [...state.comparePickBuf.pts] };
        state.comparePickBuf.pts = [];
      } else {
        setHint(state.comparePickBuf.first ? 'So sánh cạnh: Chọn điểm thứ 2 của cạnh 2' : 'So sánh cạnh: Chọn điểm thứ 2 của cạnh 1');
        return;
      }
    } else {
      showToast('Chọn 1 đoạn thẳng hoặc 2 điểm');
      return;
    }
    if (!state.comparePickBuf.first) {
      state.comparePickBuf.first = pickedRef;
      setHint(`Đã chọn ${describeDistRef(pickedRef)} — chọn cạnh thứ 2 để so sánh`);
    } else {
      state.compareList.push({
        id: 'cmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        kind: 'dist',
        a: state.comparePickBuf.first,
        b: pickedRef,
      });
      state.comparePickBuf = { kind: null, first: null, pts: [] };
      document.getElementById('comparePanel').classList.add('open');
      renderComparePanel();
      setHint();
      markProjectDirty('scene');
      showToast('Đã thêm cặp so sánh cạnh vào bảng Live');
    }
  } else if (tool === 'cmp_angle') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hitPt) { showToast('Chọn lần lượt 3 điểm của góc (A → đỉnh B → C)'); return; }
    state.comparePickBuf.pts.push(hitPt.id);
    if (state.comparePickBuf.pts.length < 3) {
      const ord = state.comparePickBuf.first ? 'góc 2' : 'góc 1';
      setHint(`So sánh góc (${state.comparePickBuf.pts.length}/3 ${ord}): Chọn tiếp điểm ${state.comparePickBuf.pts.length === 1 ? 'đỉnh B' : 'thứ 3 C'}`);
      return;
    }
    const pickedRef = { type: 'pts3', ids: [...state.comparePickBuf.pts] };
    state.comparePickBuf.pts = [];
    if (!state.comparePickBuf.first) {
      state.comparePickBuf.first = pickedRef;
      setHint(`Đã chọn ${describeAngleRef(pickedRef)} — chọn 3 điểm của góc thứ 2`);
    } else {
      state.compareList.push({
        id: 'cmp_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
        kind: 'angle',
        a: state.comparePickBuf.first,
        b: pickedRef,
      });
      state.comparePickBuf = { kind: null, first: null, pts: [] };
      document.getElementById('comparePanel').classList.add('open');
      renderComparePanel();
      setHint();
      markProjectDirty('scene');
      showToast('Đã thêm cặp so sánh góc vào bảng Live');
    }
  }
}

export function renderComparePanel() {
  const listEl = document.getElementById('compareList');
  if (!listEl) return;
  if (!state.compareList.length) {
    listEl.innerHTML = '<div style="font-size:var(--fs-sm); color:var(--muted); text-align:center; padding:10px 4px;">Bấm <strong>+ So sánh 2 cạnh</strong> hoặc <strong>+ So sánh 2 góc</strong> rồi chọn trực tiếp trên hình để kiểm chứng bất biến live.</div>';
    return;
  }
  listEl.innerHTML = state.compareList.map((item) => {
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

export function updateComparePanelLive() {
  const panel = document.getElementById('comparePanel');
  if (panel && panel.classList.contains('open') && state.compareList.length > 0) {
    renderComparePanel();
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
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
    state.comparePickBuf = { kind: 'cmp_dist', first: null, pts: [] };
    setTool('cmp_dist');
    showToast('Chọn cạnh 1 (1 đoạn hoặc 2 điểm), rồi chọn cạnh 2 trên hình');
  });
  document.getElementById('btnAddCmpAngle').addEventListener('click', () => {
    state.comparePickBuf = { kind: 'cmp_angle', first: null, pts: [] };
    setTool('cmp_angle');
    showToast('Chọn 3 điểm góc 1 (A→B→C), rồi 3 điểm góc 2 trên hình');
  });
  document.getElementById('btnClearCmps').addEventListener('click', () => {
    state.compareList = [];
    renderComparePanel();
    markProjectDirty('scene');
  });
  document.getElementById('compareList').addEventListener('click', (e) => {
    const btn = e.target.closest('[data-del-cmp]');
    if (!btn) return;
    state.compareList = state.compareList.filter((c) => c.id !== btn.dataset.delCmp);
    renderComparePanel();
    markProjectDirty('scene');
  });
}

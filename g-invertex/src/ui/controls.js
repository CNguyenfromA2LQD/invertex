import { safeColor, sanitizeLabel } from '../app/dom.js';
import { onEvent } from '../app/events.js';
import { onKey } from '../app/keyboard.js';
import { camera, canvas, ctx, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { lineFromTwoPoints } from '../core/math.js';
import { OLYMPIAD_COLORS } from '../render/renderer.js';
import { getOxyFrame, worldToOxy } from '../render/axes.js';
import { deleteMultiSelected, updateBulkDeleteBtn } from '../render/overlays.js';
import { clearInvSession } from '../tools/transform-sessions.js';
import { applyToolboxConfig, openCustomizeToolboxModal, saveToolboxConfig, toolboxConfig } from './toolbox.js';
import { setTool, showToast, syncUI, updateHint } from '../tools/interaction.js';
import { loadPreset } from '../tools/presets.js';
import { buildAsymptoteCode, buildTikzCode, closeModal, copyText, exportSVG, openModal, openRenameModal } from '../export/exporters.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 11. WIRE ALL CONTROLS & RESPONSIVE CANVAS RESIZE
// =========================================================================

export function setSidebarOpen(open) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebarBackdrop');
  sb.classList.toggle('collapsed', !open);
  bd.classList.toggle('open', open && window.innerWidth <= 780);
  document.getElementById('mobTools').classList.toggle('active', open);
  resizeCanvas();
}

// --- GeoGebra-Style Quick Style Popover Controller ---
export const DASH_SVG_ICONS = [
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="10,4"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="6,4"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="8,3,2,3"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="2,3.5"/></svg>',
];

export function initStylePopoverDOM() {
  const sw = document.getElementById('popSwatches');
  sw.innerHTML = OLYMPIAD_COLORS.map((c) =>
    `<button type="button" class="swatch-btn" data-hex="${c.hex}" title="${c.name}" style="background:${c.hex};"></button>`
  ).join('');
  const ds = document.getElementById('popDashes');
  ds.innerHTML = DASH_SVG_ICONS.map((svg, idx) =>
    `<button type="button" class="dash-btn" data-dash-idx="${idx}" title="Kiểu nét mức ${idx}">${svg}</button>`
  ).join('');
}

export function openStylePopover(node, sx, sy) {
  uiState.popoverNodeId = node.id;
  const pop = document.getElementById('stylePopover');
  const opRow = document.getElementById('popOpacityRow');
  const opSlider = document.getElementById('popOpacitySlider');
  const opVal = document.getElementById('popOpacityVal');
  if (opRow && opSlider && opVal) {
    const isPoly = node.result && node.result.defined && node.result.value.kind === 'polygon';
    opRow.hidden = !isPoly;
    if (isPoly) {
      const pct = Math.round((Number.isFinite(node.style.opacity) ? node.style.opacity : 0.22) * 100);
      opSlider.value = String(pct);
      opVal.textContent = pct + '%';
    }
  }
  const nameInp = document.getElementById('popNameInput');
  nameInp.value = node.label || '';

  const isPoint = node.result.defined && node.result.value.kind === 'point';
  const wSlider = document.getElementById('popWidthSlider');
  const aSlider = document.getElementById('popAlphaSlider');
  document.getElementById('popWidthLabel').textContent = isPoint ? 'Cỡ điểm' : 'Độ dày nét';
  wSlider.min = isPoint ? '2' : '0.5';
  wSlider.max = isPoint ? '12' : '8';
  const curW = isPoint ? (Number.isFinite(node.style.size) ? node.style.size : defaultPointSize(node)) : (Number(node.style.width) || 1.7);
  wSlider.value = String(curW);
  document.getElementById('popWidthVal').textContent = String(curW);
  const curA = Math.round((Number.isFinite(node.style.alpha) ? node.style.alpha : 1) * 100);
  aSlider.value = String(curA);
  document.getElementById('popAlphaVal').textContent = curA + '%';
  document.getElementById('popDashes').style.display = isPoint ? 'none' : 'grid';

  const curDash = node.style.dashStyle !== undefined ? node.style.dashStyle : (node.style.dashed ? 2 : 0);
  document.querySelectorAll('#popSwatches .swatch-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.hex.toLowerCase() === (node.style.color || '').toLowerCase());
  });
  document.querySelectorAll('#popDashes .dash-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.dashIdx) === curDash);
  });
  const lblShown = !node.style.hideLabel && Boolean(node.label);
  document.getElementById('popToggleLabel').classList.toggle('active', lblShown);

  pop.classList.add('open');
  refreshPopCoords();
  const popW = 248, popH = pop.offsetHeight || (isPoint ? 220 : 268);
  const left = Math.max(8, Math.min(camera.width - popW - 8, sx + 14));
  const top = Math.max(48, Math.min(camera.height - popH - 8, sy - 20));
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  scheduler.requestRender();
}

// ---- Toạ độ & phương trình (chỉ hiện khi bật trục Oxy) ----
export function fmtCoord(v) {
  if (!Number.isFinite(v)) return '?';
  let t = (Math.abs(v) < 5e-7 ? 0 : v).toFixed(3).replace(/\.?0+$/, '');
  return t === '-0' ? '0' : t;
}
export function signedTerm(v, sym, first) {
  if (Math.abs(v) < 5e-7) return '';
  const abs = fmtCoord(Math.abs(v));
  const coef = abs === '1' && sym ? '' : abs;
  const body = coef + sym;
  return first ? (v < 0 ? '−' : '') + body : (v < 0 ? ' − ' : ' + ') + body;
}
export function lineEquationParts(a, b, c) {
  // Quy về hệ số nguyên nhỏ nhất nếu có (vd 0.8x+0.6y−2=0 → 4x+3y−10=0), hệ số đầu dương
  const m0 = Math.max(Math.abs(a), Math.abs(b));
  if (m0 > 1e-12) {
    const n = [a / m0, b / m0, c / m0];
    for (let k = 1; k <= 120; k++) {
      if (n.every((v) => Math.abs(v * k - Math.round(v * k)) < 1e-6)) { [a, b, c] = n.map((v) => Math.round(v * k)); break; }
    }
  }
  if (a < -1e-12 || (Math.abs(a) <= 1e-12 && b < 0)) { a = -a; b = -b; c = -c; }
  let terms = '', first = true;
  for (const [v, s] of [[a, 'x'], [b, 'y']]) {
    const t = signedTerm(v, s, first);
    if (t) { terms += t; first = false; }
  }
  const cT = signedTerm(c, '', first);
  const general = (terms + cT || '0') + ' = 0';
  let slope = '';
  if (Math.abs(b) > 1e-9) {
    const m = -a / b, q = -c / b;
    const mT = Math.abs(m) < 5e-7 ? '' : (fmtCoord(m) === '1' ? 'x' : fmtCoord(m) === '-1' ? '−x' : fmtCoord(m).replace('-', '−') + 'x');
    const qT = Math.abs(q) < 5e-7 ? '' : (mT ? (q < 0 ? ' − ' : ' + ') + fmtCoord(Math.abs(q)) : fmtCoord(q).replace('-', '−'));
    slope = 'y = ' + ((mT + qT) || '0');
  } else slope = 'x = ' + fmtCoord(-c / a).replace('-', '−');
  return { general: general.replace(/-/g, '−'), slope };
}
export function describeNodeCoords(node) {
  if (!node || !node.result || !node.result.defined) return '';
  const f = getOxyFrame();
  const v = node.result.value;
  const row = (k, t) => `<div><span class="pc-k">${k}</span> <code>${t}</code></div>`;
  const pt = (x, y) => `(${fmtCoord(x)}; ${fmtCoord(y)})`.replace(/-/g, '−');
  const loc = (p) => worldToOxy(f, p.x, p.y);
  // phương trình đường thẳng world a x + b y + c = 0 → trong hệ Oxy
  const lineLocal = (a, b, c) => ({ a: f.s * (a * f.ux + b * f.uy), b: f.s * (-a * f.uy + b * f.ux), c: a * f.ox + b * f.oy + c });
  let head = '';
  if (f.custom) head = `<div class="pc-frame">Hệ Oxy: O = ${f.originLabel}${f.dirLabel ? `, Ox hướng ${f.dirLabel}` : ''}${f.s !== 1 ? ` · 1 đơn vị = ${fmtCoord(f.s)}` : ''}</div>`;
  if (v.kind === 'point') { const q = loc(v); return head + row('Toạ độ', pt(q.x, q.y)); }
  if (v.kind === 'circle') {
    const c = loc(v.center), r = v.radius / f.s, h = c.x, k = c.y;
    const sq = (cc, t) => (Math.abs(cc) < 5e-7 ? `${t}²` : `(${t}${cc > 0 ? ' − ' : ' + '}${fmtCoord(Math.abs(cc))})²`);
    const D = -2 * h, E = -2 * k, F = h * h + k * k - r * r;
    const lin = signedTerm(D, 'x', false) + signedTerm(E, 'y', false) + signedTerm(F, '', false);
    return head + row('Tâm', pt(h, k)) + row('Bán kính', fmtCoord(r))
      + row('Phương trình', `${sq(h, 'x')} + ${sq(k, 'y')} = ${fmtCoord(r * r)}`)
      + row('Khai triển', `x² + y²${lin.replace(/-/g, '−')} = 0`);
  }
  let L, extra = '';
  if (v.kind === 'line') L = lineLocal(v.a, v.b, v.c);
  else if (v.kind === 'segment' || v.kind === 'ray') {
    const p1 = v.kind === 'segment' ? v.p1 : v.origin, p2 = v.kind === 'segment' ? v.p2 : v.through;
    const W = lineFromTwoPoints(p1, p2);
    if (!W.defined) return '';
    L = lineLocal(W.value.a, W.value.b, W.value.c);
    const q1 = loc(p1), q2 = loc(p2);
    extra = row(v.kind === 'segment' ? 'Đầu mút' : 'Gốc tia', v.kind === 'segment' ? `${pt(q1.x, q1.y)} — ${pt(q2.x, q2.y)}` : pt(q1.x, q1.y));
    if (v.kind === 'segment') extra += row('Độ dài', fmtCoord(Math.hypot(q2.x - q1.x, q2.y - q1.y)));
  } else return '';
  const eq = lineEquationParts(L.a, L.b, L.c);
  return head + row('Tổng quát', eq.general) + row('Dạng', eq.slope) + extra;
}
export function refreshPopCoords() {
  const box = document.getElementById('popCoords');
  if (!box) return;
  const node = uiState.popoverNodeId ? engine.nodes.get(uiState.popoverNodeId) : null;
  const html = node && uiState.showAxes ? describeNodeCoords(node) : '';
  if (!html) { if (!box.hidden) { box.hidden = true; box.innerHTML = ''; } return; }
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = false;
}

export function closeStylePopover() {
  if (!uiState.popoverNodeId) return;
  uiState.popoverNodeId = null;
  document.getElementById('stylePopover').classList.remove('open');
  scheduler.requestRender();
}

export function defaultPointSize(node) {
  return node.type === 'free_point' || node.type === 'point_on_object' ? 5.2 : 3.9;
}

export function resizeCanvas() {
  const stage = document.getElementById('stage');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Dùng clientWidth/clientHeight (kích thước nội bộ trước CSS rotate) để giữ chuẩn tỉ lệ 1:1 khi xoay ngang
  camera.width = Math.max(100, stage.clientWidth || 300);
  camera.height = Math.max(100, stage.clientHeight || 200);
  canvas.width = Math.round(camera.width * dpr);
  canvas.height = Math.round(camera.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scheduler.requestRender();
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.querySelectorAll('.tool-btn').forEach((btn) => {
    btn.addEventListener('click', () => { if (btn.dataset.tool) setTool(btn.dataset.tool); });
  });
  document.querySelectorAll('.tool-group-header').forEach((hdr) => {
    hdr.addEventListener('click', () => {
      const g = hdr.dataset.toggleGroup;
      toolboxConfig.collapsedGroups[g] = !toolboxConfig.collapsedGroups[g];
      saveToolboxConfig();
      applyToolboxConfig();
    });
  });
  document.getElementById('presetSelect').addEventListener('change', (e) => loadPreset(e.target.value));
  document.getElementById('btnToggleTools').addEventListener('click', () => {
    setSidebarOpen(document.getElementById('sidebar').classList.contains('collapsed'));
  });
  document.getElementById('sidebarBackdrop').addEventListener('click', () => setSidebarOpen(false));
  document.getElementById('btnCustomizeTools').addEventListener('click', openCustomizeToolboxModal);
  document.getElementById('btnSidebarCustomize').addEventListener('click', openCustomizeToolboxModal);
  document.getElementById('btnFinishSession').addEventListener('click', clearInvSession);
  document.getElementById('mobMove').addEventListener('click', () => setTool('move'));
  document.getElementById('mobSketch').addEventListener('click', () => setTool('smart_sketch'));
  document.getElementById('mobUndo').addEventListener('click', () => {
    if (engine.undo()) { syncUI(); scheduler.requestRender(); }
  });
  document.getElementById('mobTools').addEventListener('click', () => {
    setSidebarOpen(document.getElementById('sidebar').classList.contains('collapsed'));
  });
  document.getElementById('mobReset').addEventListener('click', () => {
    camera.cx = 0; camera.cy = 0; camera.scale = 55;
    syncUI(); scheduler.requestRender();
  });
  document.getElementById('btnUndo').addEventListener('click', () => {
    if (engine.undo()) { syncUI(); scheduler.requestRender(); }
  });
  document.getElementById('btnRedo').addEventListener('click', () => {
    if (engine.redo()) { syncUI(); scheduler.requestRender(); }
  });
  // Toạ độ trong bảng tuỳ chỉnh cập nhật sau mỗi khung hình được vẽ (thay cho hỏi lại 5 lần/giây).
  onEvent('frame:rendered', () => { if (uiState.popoverNodeId) refreshPopCoords(); });
  initStylePopoverDOM();
  document.getElementById('popCloseBtn').addEventListener('click', closeStylePopover);
  // Mọi thay đổi trong bảng tuỳ chỉnh đi qua editPopNode → engine.mutate: luôn có bước Undo,
  // kéo thanh trượt liên tục chỉ tạo một bước.
  // continuous = true cho thanh trượt / ô gõ (gộp các lần sửa liên tiếp); bấm nút thì mỗi lần một bước.
  const editPopNode = (prop, fn, continuous = false) => {
    const n = engine.nodes.get(uiState.popoverNodeId);
    if (!n) return null;
    engine.mutate(continuous ? `pop:${n.id}:${prop}` : null, () => fn(n));
    syncUI();
    scheduler.requestRender();
    return n;
  };
  document.getElementById('popNameInput').addEventListener('input', (e) => {
    const val = sanitizeLabel(e.target.value.trim());
    editPopNode('label', (n) => { n.label = val; n.style.hideLabel = !val; }, true);
    document.getElementById('popToggleLabel').classList.toggle('active', Boolean(val));
  });
  document.getElementById('popNameInput').addEventListener('change', (e) => {
    const n = engine.nodes.get(uiState.popoverNodeId);
    if (!n) return;
    const rawVal = sanitizeLabel(e.target.value.trim());
    if (!rawVal) return;
    const uniqueVal = engine.resolveUniqueLabel(rawVal, n.id);
    if (uniqueVal !== rawVal) {
      editPopNode('label', (node) => { node.label = uniqueVal; }, true);
      e.target.value = uniqueVal;
      showToast(`Tên "${rawVal}" đã tồn tại → tự đổi thành "${uniqueVal}"`);
    }
  });
  document.getElementById('popWidthSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value);
    editPopNode('width', (n) => {
      const isPoint = n.result.defined && n.result.value.kind === 'point';
      if (isPoint) n.style.size = v; else n.style.width = v;
    }, true);
    document.getElementById('popWidthVal').textContent = String(v);
  });
  document.getElementById('popAlphaSlider').addEventListener('input', (e) => {
    const pct = Math.max(10, Math.min(100, Number(e.target.value) || 100));
    editPopNode('alpha', (n) => { n.style.alpha = pct / 100; }, true);
    document.getElementById('popAlphaVal').textContent = pct + '%';
  });
  document.getElementById('popOpacitySlider').addEventListener('input', (e) => {
    const pct = Math.max(5, Math.min(90, Number(e.target.value) || 22));
    editPopNode('opacity', (n) => { n.style.opacity = pct / 100; }, true);
    document.getElementById('popOpacityVal').textContent = pct + '%';
  });
  document.getElementById('popSwatches').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-hex]');
    if (!b) return;
    editPopNode('color', (n) => { n.style.color = b.dataset.hex; });
    document.querySelectorAll('#popSwatches .swatch-btn').forEach((x) => x.classList.toggle('active', x === b));
  });
  document.getElementById('popDashes').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-dash-idx]');
    if (!b) return;
    const idx = Number(b.dataset.dashIdx);
    editPopNode('dash', (n) => { n.style.dashStyle = idx; n.style.dashed = idx > 0; });
    document.querySelectorAll('#popDashes .dash-btn').forEach((x) => x.classList.toggle('active', x === b));
  });
  document.getElementById('popToggleLabel').addEventListener('click', () => {
    const n = editPopNode('toggle-label', (node) => {
      const shown = !node.style.hideLabel && Boolean(node.label);
      if (shown) {
        node.style.hideLabel = true;
      } else {
        if (!node.label) {
          const k = node.result.value.kind;
          node.label = engine.nextLabel(k === 'point' ? 'point' : k === 'circle' ? 'circle' : 'line');
          document.getElementById('popNameInput').value = node.label;
        }
        node.style.hideLabel = false;
      }
    });
    if (n) document.getElementById('popToggleLabel').classList.toggle('active', !n.style.hideLabel);
  });
  document.getElementById('popHideObj').addEventListener('click', () => {
    const n = editPopNode('visible', (node) => { node.style.visible = false; });
    if (!n) return;
    closeStylePopover();
    showToast(`Đã ẩn ${n.label || n.type} (dùng 👁 Ẩn/hiện hình để hiện lại)`);
  });
  document.getElementById('popDelObj').addEventListener('click', () => {
    const id = uiState.popoverNodeId;
    if (!id) return;
    closeStylePopover();
    engine.deleteNode(id);
    syncUI(); scheduler.requestRender();
  });
  document.getElementById('btnSketchMode').addEventListener('click', (e) => {
    uiState.sketchStyle = !uiState.sketchStyle;
    e.currentTarget.classList.toggle('active', uiState.sketchStyle);
    e.currentTarget.textContent = uiState.sketchStyle ? '✎ Nét thô' : '⎯ Nét mượt';
    try { localStorage.setItem('olympiad_dgs_sketch_style', uiState.sketchStyle ? '1' : '0'); } catch (_) {}
    scheduleSettingsSync();
    scheduler.requestRender();
  });
  document.getElementById('btnDraftingAnim').addEventListener('click', (e) => {
    uiState.draftingAnim = !uiState.draftingAnim;
    e.currentTarget.classList.toggle('active', uiState.draftingAnim);
    try { localStorage.setItem('olympiad_dgs_drafting_anim', uiState.draftingAnim ? '1' : '0'); } catch (_) {}
    scheduleSettingsSync();
    showToast(uiState.draftingAnim ? 'Đã bật chế độ Vẽ dựng hình trên giấy' : 'Đã tắt hoạt ảnh dựng hình (vẽ tức thì)');
  });
  document.getElementById('btnGrid').addEventListener('click', (e) => {
    uiState.showGrid = !uiState.showGrid;
    e.currentTarget.classList.toggle('active', uiState.showGrid);
    scheduler.requestRender();
  });
  document.getElementById('btnLabels').addEventListener('click', (e) => {
    uiState.showLabels = !uiState.showLabels;
    e.currentTarget.classList.toggle('active', uiState.showLabels);
    scheduler.requestRender();
  });
  document.getElementById('btnResetView').addEventListener('click', () => {
    camera.cx = 0; camera.cy = 0; camera.scale = 55;
    syncUI(); scheduler.requestRender();
  });
  document.getElementById('btnObjects').addEventListener('click', () => {
    document.getElementById('drawer').classList.toggle('hidden');
    syncUI();
    resizeCanvas();
  });
  document.getElementById('btnCloseDrawer').addEventListener('click', () => {
    document.getElementById('drawer').classList.add('hidden');
    resizeCanvas();
  });
  document.getElementById('objList').addEventListener('input', (e) => {
    const inp = e.target.closest('input[data-act="color"]');
    if (!inp) return;
    const n = engine.nodes.get(inp.dataset.id);
    if (n) { engine.mutate(`list:${n.id}:color`, () => { n.style.color = safeColor(inp.value); }); scheduler.requestRender(); }
  });
  document.getElementById('objList').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-act]');
    if (!btn) return;
    const id = btn.dataset.id;
    const n = engine.nodes.get(id);
    if (!n) return;
    if (btn.dataset.act === 'vis') {
      engine.mutate(null, () => { n.style.visible = !n.style.visible; });
      syncUI(); scheduler.requestRender();
    } else if (btn.dataset.act === 'dash') {
      engine.mutate(null, () => {
        const cur = n.style.dashStyle !== undefined ? n.style.dashStyle : (n.style.dashed ? 2 : 0);
        n.style.dashStyle = (cur + 1) % 5;
        n.style.dashed = n.style.dashStyle > 0;
      });
      syncUI(); scheduler.requestRender();
    } else if (btn.dataset.act === 'del') {
      engine.deleteNode(id);
      syncUI(); scheduler.requestRender();
    } else if (btn.dataset.act === 'rename') {
      openRenameModal(n);
    }
  });
  document.getElementById('btnExportSvg').addEventListener('click', exportSVG);
  document.getElementById('btnExportAsy').addEventListener('click', () => {
    const code = buildAsymptoteCode();
    openModal(
      'Xuất mã Asymptote (.asy)',
      `<p>Dán đoạn mã dưới đây vào trình biên dịch Asymptote hoặc bài đăng AoPS/LaTeX:</p>
       <textarea class="code-box" id="asyCodeArea" readonly></textarea>`,
      [
        { label: 'Sao chép mã', primary: true, onClick: () => copyText(code) },
        { label: 'Đóng', onClick: closeModal },
      ]
    );
    document.getElementById('asyCodeArea').value = code;
  });
  document.getElementById('btnExportTikz').addEventListener('click', () => {
    const code = buildTikzCode();
    openModal(
      'Xuất mã TikZ (LaTeX)',
      `<p>Dán đoạn mã dưới đây vào tài liệu LaTeX (cần gói <code>\\usepackage{tikz}</code>):</p>
       <textarea class="code-box" id="tikzCodeArea" readonly></textarea>`,
      [
        { label: 'Sao chép mã', primary: true, onClick: () => copyText(code) },
        { label: 'Đóng', onClick: closeModal },
      ]
    );
    document.getElementById('tikzCodeArea').value = code;
  });
  document.getElementById('btnCloseModal').addEventListener('click', closeModal);
  document.getElementById('modalBackdrop').addEventListener('click', (e) => {
    if (e.target.id === 'modalBackdrop') closeModal();
  });
  onKey('controls#1', (e) => {
    if (document.getElementById('modalBackdrop').classList.contains('open')) {
      if (e.key === 'Escape') closeModal();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (engine.undo()) { syncUI(); scheduler.requestRender(); }
    } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      if (engine.redo()) { syncUI(); scheduler.requestRender(); }
    } else if ((e.key === 'Delete' || e.key === 'Backspace') && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      if (uiState.multiSelected.size > 0) {
        e.preventDefault();
        deleteMultiSelected();
      }
    } else if (e.key === 'Escape') {
      if (uiState.tool === 'toggle_vis' || uiState.tool === 'set_oxy') { setTool('move'); return; }
      uiState.selection = [];
      uiState.multiSelected.clear();
      uiState.marquee.active = false;
      if (uiState.visDrag) uiState.visDrag.active = false;
      uiState.cropMode.active = false;
      uiState.cropMode.dragging = false;
      updateBulkDeleteBtn();
      uiState.sketching = false;
      uiState.sketchPts = [];
      uiState.sketchTouchedIds.clear();
      clearInvSession();
      closeStylePopover();
      updateHint();
      scheduler.requestRender();
    }
  });
}

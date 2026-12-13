import { escapeHtml } from '../app/dom.js';
import { engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { triggerDraftingAnim } from '../render/renderer.js';

import { hitTest, resolveSmartPointAt } from '../render/hit-snap.js';
import { setTool, showToast, syncUI, updateHint } from './interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 11. PHASE 4: CUSTOM TOOL / MACRO SYSTEM (Sub-DAG Extraction & Replay)
// =========================================================================
export const MACROS_STORAGE_KEY = 'olympiad_dgs_custom_macros';
export let customMacros = [];

export function saveCustomMacros() {
  try { localStorage.setItem(MACROS_STORAGE_KEY, JSON.stringify(customMacros)); } catch (_) {}
  scheduleSettingsSync();
}

export function loadCustomMacrosFromArray(arr) {
  if (!Array.isArray(arr)) return;
  customMacros = arr.filter((m) => m && m.id && m.name && Array.isArray(m.inputs) && Array.isArray(m.steps));
  renderCustomMacrosUI();
}

export function loadCustomMacros() {
  try {
    const raw = localStorage.getItem(MACROS_STORAGE_KEY);
    if (raw) loadCustomMacrosFromArray(JSON.parse(raw));
  } catch (_) {}
  renderCustomMacrosUI();
}

export function remapParamIds(params, idMap) {
  if (!params || typeof params !== 'object') return {};
  const out = JSON.parse(JSON.stringify(params));
  for (const k of ['srcId', 'centerId', 'axisId', 'ptId', 'segId']) {
    if (out[k] && idMap.has(out[k])) out[k] = idMap.get(out[k]);
  }
  return out;
}

export function extractMacroDefinition(name, inputIds, outputIds) {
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

export function replayMacroOnInputs(macro, pickedInputIds) {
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

export function handleMacroToolClick(macroId, sx, sy) {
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

export function renderCustomMacrosUI() {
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

export function openCreateMacroModal() {
  const nodes = engine.order.map((id) => engine.nodes.get(id)).filter((n) => n && n.result.defined);
  if (nodes.length < 2) {
    showToast('Hãy dựng sẵn một cấu hình hình học trên bảng trước khi tạo công cụ mới');
    return;
  }
  let orderedInputIds = nodes.filter((n) => n.type === 'free_point' || n.type === 'point_on_object').map((n) => n.id);
  const inputItems = nodes.map((n) => {
    const isFree = n.type === 'free_point' || n.type === 'point_on_object';
    const lbl = escapeHtml(`${n.label || n.id} (${n.result.value.kind})`);
    return `<label style="display:flex; gap:6px; align-items:center; font-size:var(--fs-sm); padding:2px 0;"><input type="checkbox" class="mac-in-cb" value="${n.id}" ${isFree ? 'checked' : ''} /> ${lbl}</label>`;
  }).join('');
  const outputItems = nodes.filter((n) => n.deps && n.deps.length > 0).map((n) => {
    const lbl = escapeHtml(`${n.label || n.id} (${n.type})`);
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

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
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
}

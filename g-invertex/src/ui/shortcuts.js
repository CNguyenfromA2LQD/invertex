import { onKey } from '../app/keyboard.js';
import { engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { formatLabelHtml, triggerDraftingAnim } from '../render/renderer.js';
import { updateBulkDeleteBtn } from '../render/overlays.js';
import { createIntersectionsForPair, showToast, syncUI, updateHint } from '../tools/interaction.js';
import { closeModal, openModal, openRenameModal } from '../export/exporters.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// v15.4 — PHÍM TẮT: Giữ Ctrl + chọn đối tượng + bấm phím lệnh (có thể gán lại)
// =========================================================================
export const SHORTCUT_STORAGE_KEY = 'olympiad_dgs_shortcuts_v1';

export const SHORTCUT_ACTIONS = [
  { id: 'toggle_visibility', label: 'Ẩn/hiện đối tượng đang chọn', def: 'Ctrl+H', need: 'Chọn ≥ 1 đối tượng' },
  { id: 'midpoint', label: 'Dựng trung điểm / tâm', def: 'Ctrl+M', need: 'Chọn 2 điểm, 1 đoạn thẳng hoặc 1 đường tròn' },
  { id: 'connect', label: 'Nối 2 điểm (đoạn thẳng)', def: 'Ctrl+L', need: 'Chọn 2 điểm' },
  { id: 'connect_line', label: 'Nối 2 điểm (đường thẳng)', def: 'Ctrl+Shift+L', need: 'Chọn 2 điểm' },
  { id: 'rename', label: 'Kí hiệu / đổi tên (hỗ trợ A_1)', def: 'Ctrl+K', need: 'Chọn 1 đối tượng' },
  { id: 'intersect', label: 'Tìm giao điểm 2 đường', def: 'Ctrl+Shift+I', need: 'Chọn 2 đường (thẳng/tròn)' },
];

// Tổ hợp ứng dụng đã dùng sẵn → không cho gán trùng
export const SHORTCUT_RESERVED = {
  'Ctrl+Z': 'Hoàn tác', 'Ctrl+Y': 'Làm lại', 'Ctrl+S': 'Lưu ngay',
  'H': 'Ẩn/hiện thanh trên', 'Space': 'Kéo khung nhìn', 'Esc': 'Hủy thao tác',
  'Delete': 'Xóa đối tượng đã chọn', 'Backspace': 'Xóa đối tượng đã chọn', 'Enter': 'Xác nhận',
};
// Tổ hợp trình duyệt không cho trang web chặn → cảnh báo
export const SHORTCUT_BROWSER_LOCKED = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+W', 'Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Tab'];

export let shortcutMap = {};

export function shortcutDefaults() {
  const m = {};
  for (const a of SHORTCUT_ACTIONS) m[a.id] = a.def;
  return m;
}

export function normalizeCombo(combo) {
  if (!combo || typeof combo !== 'string') return '';
  const parts = combo.split('+').map((p) => p.trim()).filter(Boolean);
  if (!parts.length) return '';
  const key = parts[parts.length - 1];
  const mods = new Set(parts.slice(0, -1).map((m) => m.toLowerCase()));
  const out = [];
  if (mods.has('ctrl') || mods.has('cmd') || mods.has('meta')) out.push('Ctrl');
  if (mods.has('alt') || mods.has('option')) out.push('Alt');
  if (mods.has('shift')) out.push('Shift');
  out.push(key.length === 1 ? key.toUpperCase() : key[0].toUpperCase() + key.slice(1));
  return out.join('+');
}

export function comboFromEvent(e) {
  const k = e.key;
  if (!k || ['Control', 'Shift', 'Alt', 'Meta', 'Dead', 'Unidentified'].includes(k)) return '';
  let key = k;
  if (k === ' ') key = 'Space';
  else if (k === 'Escape') key = 'Esc';
  // Khi Alt/Shift đổi ký tự (macOS Option), ưu tiên mã phím vật lý
  if (e.code && /^Key[A-Z]$/.test(e.code)) key = e.code.slice(3);
  else if (e.code && /^Digit[0-9]$/.test(e.code)) key = e.code.slice(5);
  const parts = [];
  if (e.ctrlKey || e.metaKey) parts.push('Ctrl');
  if (e.altKey) parts.push('Alt');
  if (e.shiftKey) parts.push('Shift');
  parts.push(key);
  return normalizeCombo(parts.join('+'));
}

export function loadShortcuts() {
  shortcutMap = shortcutDefaults();
  try {
    const raw = localStorage.getItem(SHORTCUT_STORAGE_KEY);
    if (raw) applyShortcutConfig(JSON.parse(raw), false);
  } catch (_) {}
}

export function applyShortcutConfig(cfg, persist = true) {
  if (!cfg || typeof cfg !== 'object') return;
  const next = shortcutDefaults();
  const used = new Set();
  for (const a of SHORTCUT_ACTIONS) {
    if (typeof cfg[a.id] === 'string') {
      const c = normalizeCombo(cfg[a.id]);
      // '' = người dùng chủ động bỏ gán
      if (c === '' ) next[a.id] = '';
      else if (!used.has(c) && !SHORTCUT_RESERVED[c]) next[a.id] = c;
    }
    if (next[a.id]) used.add(next[a.id]);
  }
  shortcutMap = next;
  if (persist) saveShortcuts(false);
  if (document.getElementById('shortcutList')) renderShortcutRows();
}

export function saveShortcuts(sync = true) {
  try { localStorage.setItem(SHORTCUT_STORAGE_KEY, JSON.stringify(shortcutMap)); } catch (_) {}
  if (sync) scheduleSettingsSync();
}

export function findShortcutConflict(combo, exceptId) {
  if (!combo) return null;
  if (SHORTCUT_RESERVED[combo]) return { reserved: true, label: SHORTCUT_RESERVED[combo] };
  for (const a of SHORTCUT_ACTIONS) {
    if (a.id !== exceptId && shortcutMap[a.id] === combo) return { reserved: false, label: a.label, id: a.id };
  }
  return null;
}

export function shortcutLabelOf(id) {
  return shortcutMap[id] || '(chưa gán)';
}

// ---------------- Chọn đối tượng & thực thi lệnh ----------------
export function getShortcutSelectedNodes() {
  const ids = uiState.multiSelected.size > 0 ? Array.from(uiState.multiSelected) : Array.from(uiState.selection);
  return ids.map((id) => engine.nodes.get(id)).filter(Boolean);
}

export function finishShortcutAction() {
  uiState.multiSelected.clear();
  uiState.selection = [];
  updateBulkDeleteBtn();
  updateHint();
  syncUI();
  scheduler.requestRender();
  refreshShortcutChip();
}

export const isPtNode = (n) => n.result.defined && n.result.value.kind === 'point';
export const isLinearNode = (n) => n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind);

export const SHORTCUT_HANDLERS = {
  toggle_visibility(nodes) {
    if (!nodes.length) return 'Hãy giữ Ctrl và click chọn ít nhất 1 đối tượng';
    engine.pushHistory();
    const anyVisible = nodes.some((n) => n.style.visible);
    for (const n of nodes) n.style.visible = !anyVisible;
    showToast(anyVisible ? `Đã ẩn ${nodes.length} đối tượng` : `Đã hiện ${nodes.length} đối tượng`);
    return null;
  },
  midpoint(nodes) {
    if (nodes.length === 1) {
      const n = nodes[0];
      if (n.result.defined && n.result.value.kind === 'circle') {
        const c = engine.addNode({ type: 'find_center', deps: [n.id] });
        triggerDraftingAnim(c);
        showToast(`Đã định vị tâm ${c.label}`);
        return null;
      }
      if (n.result.defined && n.result.value.kind === 'segment') {
        const c = engine.addNode({ type: 'midpoint', deps: [n.id] });
        triggerDraftingAnim(c);
        showToast(`Đã tạo trung điểm ${c.label}`);
        return null;
      }
    }
    if (nodes.length === 2 && nodes.every(isPtNode)) {
      const c = engine.addNode({ type: 'midpoint', deps: [nodes[0].id, nodes[1].id] });
      triggerDraftingAnim(c);
      showToast(`Đã tạo trung điểm ${c.label}`);
      return null;
    }
    return 'Trung điểm: giữ Ctrl chọn 2 điểm, hoặc 1 đoạn thẳng / 1 đường tròn';
  },
  connect(nodes) { return connectTwoPoints(nodes, 'segment'); },
  connect_line(nodes) { return connectTwoPoints(nodes, 'line'); },
  rename(nodes) {
    if (nodes.length < 1) return 'Hãy giữ Ctrl và click chọn đối tượng cần đổi tên';
    const target = nodes.find(isPtNode) || nodes[0];
    // Dọn vùng chọn trước vì openRenameModal chạy bất đồng bộ
    uiState.multiSelected.clear();
    uiState.selection = [];
    openRenameModal(target);
    return '__keep__';
  },
  intersect(nodes) {
    if (nodes.length === 2 && nodes.every((n) => n.result.defined && n.result.value.kind !== 'point')) {
      createIntersectionsForPair(nodes[0].id, nodes[1].id);
      return null;
    }
    return 'Giao điểm: giữ Ctrl chọn đúng 2 đường (thẳng/đoạn/tia/tròn)';
  },
};

export function connectTwoPoints(nodes, type) {
  if (nodes.length === 2 && nodes.every(isPtNode) && nodes[0].id !== nodes[1].id) {
    const c = engine.addNode({ type, deps: [nodes[0].id, nodes[1].id] });
    triggerDraftingAnim(c);
    return null;
  }
  return 'Nối điểm: giữ Ctrl chọn đúng 2 điểm';
}

export function runShortcutAction(actionId) {
  const h = SHORTCUT_HANDLERS[actionId];
  if (!h) return;
  const nodes = getShortcutSelectedNodes();
  let msg = null;
  try { msg = h(nodes); } catch (err) { msg = 'Không thực hiện được: ' + (err && err.message || err); }
  if (msg === '__keep__') { syncUI(); scheduler.requestRender(); refreshShortcutChip(); return; }
  if (msg) { showToast(msg); return; } // thao tác chưa hợp lệ: giữ nguyên vùng chọn để người dùng chọn thêm
  finishShortcutAction();
}

// ---------------- Bộ lắng nghe phím toàn cục ----------------
export function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable === true;
}

export let shortcutCapture = null; // { id, done }

// ---------------- Chip trạng thái chọn (giữ Ctrl) ----------------
export function ensureShortcutChip() {
  let chip = document.getElementById('shortcutChip');
  if (!chip) {
    chip = document.createElement('div');
    chip.id = 'shortcutChip';
    chip.className = 'shortcut-chip';
    const stage = document.getElementById('stage');
    if (stage) stage.appendChild(chip);
  }
  return chip;
}

export let ctrlHeld = false;
export function refreshShortcutChip() {
  const chip = ensureShortcutChip();
  const nodes = getShortcutSelectedNodes();
  if (!ctrlHeld || !nodes.length || (uiState.selection.length && !uiState.multiSelected.size && uiState.tool !== 'move')) {
    chip.classList.remove('show');
    return;
  }
  const names = nodes.slice(0, 6).map((n) => (n.label ? formatLabelHtml(n.label) : n.type)).join(', ') + (nodes.length > 6 ? '…' : '');
  const ok = [];
  const pts = nodes.filter(isPtNode).length;
  if (nodes.length >= 1) ok.push('toggle_visibility');
  if ((nodes.length === 2 && pts === 2) || (nodes.length === 1 && !pts)) ok.push('midpoint');
  if (nodes.length === 2 && pts === 2) { ok.push('connect'); ok.push('connect_line'); }
  if (nodes.length >= 1) ok.push('rename');
  if (nodes.length === 2 && nodes.every((n) => n.result.defined && n.result.value.kind !== 'point')) ok.push('intersect');
  const items = ok.map((id) => {
    const a = SHORTCUT_ACTIONS.find((x) => x.id === id);
    return shortcutMap[id] ? `<span class="sc-item"><kbd>${shortcutMap[id]}</kbd> ${a.label.split(' (')[0]}</span>` : '';
  }).filter(Boolean).join('');
  chip.innerHTML = `<div class="sc-head">Đã chọn ${nodes.length}: ${names}</div><div class="sc-items">${items}</div>`;
  chip.classList.add('show');
}

// Chip chỉ hiện khi đang giữ Ctrl/Cmd và có đối tượng được chọn; thả phím hoặc bỏ chọn là ẩn ngay.
export function trackCtrl(e) {
  const held = !!(e.ctrlKey || e.metaKey);
  if (held !== ctrlHeld) { ctrlHeld = held; refreshShortcutChip(); }
}

// ---------------- Giao diện Cài đặt → Phím tắt ----------------
export function renderShortcutRows() {
  const box = document.getElementById('shortcutList');
  if (!box) return;
  box.innerHTML = SHORTCUT_ACTIONS.map((a) => `
    <div class="sc-row" data-sc-id="${a.id}">
      <div class="sc-row-text">
        <div class="sc-row-label">${a.label}</div>
        <div class="sc-row-need">${a.need}</div>
      </div>
      <button type="button" class="sc-key-btn" data-sc-act="record" title="Bấm rồi nhấn tổ hợp phím mới">${shortcutMap[a.id] ? `<kbd>${shortcutMap[a.id]}</kbd>` : '<em>(chưa gán)</em>'}</button>
      <button type="button" class="mini-btn" data-sc-act="clear" title="Bỏ gán">✕</button>
    </div>`).join('');
}

export function setShortcutWarning(msg, kind = 'warn') {
  const w = document.getElementById('shortcutWarn');
  if (!w) return;
  w.textContent = msg || '';
  w.className = 'sc-warn' + (msg ? ' show ' + kind : '');
}

export function startShortcutRecord(id, btn) {
  if (shortcutCapture) shortcutCapture.done(null, 'cancel');
  btn.classList.add('recording');
  btn.innerHTML = '<em>Nhấn tổ hợp phím… (Esc để hủy)</em>';
  setShortcutWarning('');
  shortcutCapture = {
    id,
    done(combo, reason) {
      shortcutCapture = null;
      if (reason === 'cancel' || !combo) { renderShortcutRows(); return; }
      if (!combo.includes('Ctrl') && !combo.includes('Alt')) {
        renderShortcutRows();
        setShortcutWarning(`"${combo}" cần kèm Ctrl hoặc Alt để không xung đột với lúc gõ chữ.`);
        return;
      }
      const conflict = findShortcutConflict(combo, id);
      if (conflict) {
        renderShortcutRows();
        setShortcutWarning(conflict.reserved
          ? `"${combo}" đã được ứng dụng dùng cho: ${conflict.label}. Hãy chọn tổ hợp khác.`
          : `"${combo}" đang gán cho "${conflict.label}". Bỏ gán chức năng đó trước hoặc chọn tổ hợp khác.`);
        return;
      }
      shortcutMap[id] = combo;
      saveShortcuts();
      renderShortcutRows();
      refreshShortcutChip();
      if (SHORTCUT_BROWSER_LOCKED.includes(combo)) {
        setShortcutWarning(`Đã lưu ${combo}, nhưng trình duyệt có thể không cho trang web chặn tổ hợp này.`);
      } else {
        setShortcutWarning(`Đã lưu ${combo}.`, 'ok');
      }
    },
  };
}

export function openShortcutSettings() {
  openModal(
    '⌨ Phím tắt (Keyboard Shortcuts)',
    `<p class="sc-intro">Giữ <kbd>Ctrl</kbd>, click chọn các đối tượng trên hình, rồi bấm phím lệnh. Bấm vào ô phím để gán lại.</p>
     <div id="shortcutList" class="sc-list"></div>
     <div id="shortcutWarn" class="sc-warn"></div>`,
    [
      {
        label: '↺ Khôi phục mặc định',
        onClick: () => {
          if (shortcutCapture) shortcutCapture.done(null, 'cancel');
          shortcutMap = shortcutDefaults();
          saveShortcuts();
          renderShortcutRows();
          refreshShortcutChip();
          setShortcutWarning('Đã khôi phục phím tắt mặc định.', 'ok');
        },
      },
      { label: 'Đóng', primary: true, onClick: () => { if (shortcutCapture) shortcutCapture.done(null, 'cancel'); closeModal(); } },
    ]
  );
  renderShortcutRows();
  const box = document.getElementById('shortcutList');
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sc-act]');
    const row = e.target.closest('[data-sc-id]');
    if (!b || !row) return;
    const id = row.dataset.scId;
    if (b.dataset.scAct === 'record') startShortcutRecord(id, b);
    else if (b.dataset.scAct === 'clear') {
      if (shortcutCapture) shortcutCapture.done(null, 'cancel');
      shortcutMap[id] = '';
      saveShortcuts();
      renderShortcutRows();
      setShortcutWarning('Đã bỏ gán phím cho chức năng này.', 'ok');
    }
  });
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  onKey('shortcuts#1', (e) => {
    // Chế độ "bấm tổ hợp phím mới" trong Cài đặt
    if (shortcutCapture) {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.key === 'Escape') { shortcutCapture.done(null, 'cancel'); return; }
      const combo = comboFromEvent(e);
      if (!combo) return; // mới chỉ nhấn phím bổ trợ
      shortcutCapture.done(combo);
      return;
    }
    if (isTypingTarget(document.activeElement) || isTypingTarget(e.target)) return;
    if (document.querySelector('.modal-backdrop.open, .studio-backdrop.open, .dgs-modal-backdrop.open')) return;
    if (!(e.ctrlKey || e.metaKey || e.altKey)) return;
    const combo = comboFromEvent(e);
    if (!combo) return;
    const action = SHORTCUT_ACTIONS.find((a) => shortcutMap[a.id] === combo);
    if (!action) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    runShortcutAction(action.id);
  }, { capture: true });
  onKey('shortcuts#2', (e) => { trackCtrl(e); if (e.key === 'Escape') setTimeout(refreshShortcutChip, 0); });
  window.addEventListener('keyup', trackCtrl);
  window.addEventListener('pointerdown', trackCtrl, true);
  window.addEventListener('pointerup', (e) => { trackCtrl(e); setTimeout(refreshShortcutChip, 0); });
  window.addEventListener('blur', () => { ctrlHeld = false; refreshShortcutChip(); });
  loadShortcuts();
  ensureShortcutChip();
  (function wireShortcutButton() {
    const b = document.getElementById('btnShortcutSettings');
    if (b) b.addEventListener('click', () => {
      const pop = document.getElementById('settingsPopover');
      if (pop) pop.classList.remove('open');
      openShortcutSettings();
    });
  })();
  window.__olympiadDgsV154 = Object.assign(window.__olympiadDgsV154 || {}, {
    SHORTCUT_ACTIONS,
    getShortcutMap: () => ({ ...shortcutMap }),
    applyShortcutConfig,
    comboFromEvent,
    normalizeCombo,
    runShortcutAction,
    findShortcutConflict,
  });
}

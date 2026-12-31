import { canvas, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';

import { showToast, updateHint } from '../tools/interaction.js';
import { resizeCanvas } from './controls.js';
import { renderStudioPreview } from '../studio/latex-studio.js';

// =========================================================================
// 12. PHASE 5: CUSTOM CROP REGION & UI CUSTOMIZATION (Resize/Drag/Collapse)
// =========================================================================
export const UI_LAYOUT_STORAGE_KEY = 'olympiad_dgs_ui_layout_v1';
export let uiLayoutPrefs = {
  sidebarWidth: null,
  panelOpen: true,
  hintMode: 'bottom', // 'bottom' | 'top' | 'hidden'
};
const HINT_LABELS = { bottom: 'Dòng gợi ý: ở dưới', top: 'Dòng gợi ý: ở trên', hidden: 'Dòng gợi ý: đang ẩn' };

export function saveUiLayoutPrefs() {
  try { localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(uiLayoutPrefs)); } catch (_) {}
}

export function applyUiLayoutPrefs() {
  const w = uiLayoutPrefs.sidebarWidth;
  const root = document.getElementById('appRoot');
  if (Number.isFinite(w)) root.style.setProperty('--panel-w', `${Math.max(232, Math.min(420, w))}px`);
  root.classList.toggle('hint-top', uiLayoutPrefs.hintMode === 'top');
  root.classList.toggle('hint-hidden', uiLayoutPrefs.hintMode === 'hidden');
  document.getElementById('btnToggleHint').textContent = HINT_LABELS[uiLayoutPrefs.hintMode] || HINT_LABELS.bottom;
}

export function loadUiLayoutPrefs() {
  try {
    const raw = localStorage.getItem(UI_LAYOUT_STORAGE_KEY);
    if (raw) {
      const p = JSON.parse(raw);
      if (p && typeof p === 'object') {
        for (const k of Object.keys(uiLayoutPrefs)) if (k in p) uiLayoutPrefs[k] = p[k];
      }
    }
  } catch (_) {}
  applyUiLayoutPrefs();
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('btnPickCropRegion').addEventListener('click', () => {
    document.getElementById('studioBackdrop').classList.remove('open');
    uiState.cropMode = { active: true, dragging: false, x0: 0, y0: 0, x1: 0, y1: 0 };
    updateHint('Kéo khung chữ nhật trên hình để chọn vùng xuất LaTeX/PDF (Esc để hủy)');
    canvas.style.cursor = 'crosshair';
    scheduler.requestRender();
  });
  document.getElementById('btnClearCropRegion').addEventListener('click', () => {
    uiState.cropRect = null;
    document.getElementById('btnClearCropRegion').style.display = 'none';
    renderStudioPreview();
    showToast('Đã bỏ vùng cắt — xuất toàn bộ khung hình');
  });
  document.getElementById('btnToggleHint').addEventListener('click', () => {
    const order = ['bottom', 'top', 'hidden'];
    const next = order[(order.indexOf(uiLayoutPrefs.hintMode) + 1) % order.length];
    uiLayoutPrefs.hintMode = next;
    saveUiLayoutPrefs();
    applyUiLayoutPrefs();
  });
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
      uiLayoutPrefs.sidebarWidth = Math.max(232, Math.min(420, Math.round(e.clientX - rect.left)));
      applyUiLayoutPrefs();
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
}

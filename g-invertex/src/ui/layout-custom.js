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
  compactTopbar: false,
  hintMode: 'top', // 'top' | 'bottom' | 'hidden'
  groupOrder: [],
  toolOrders: {},
};

export function saveUiLayoutPrefs() {
  try { localStorage.setItem(UI_LAYOUT_STORAGE_KEY, JSON.stringify(uiLayoutPrefs)); } catch (_) {}
}

export function applyUiLayoutPrefs() {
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

export function loadUiLayoutPrefs() {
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

// Compact Topbar & Hint Pill Mode Cycle

// Resizable Sidebar drag handler

// Drag-and-Drop Reorder for Tool Groups & Buttons in Sidebar

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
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
}

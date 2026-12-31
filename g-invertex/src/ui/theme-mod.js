import { uiState } from '../app/ui-state.js';
import { engine, scheduler } from '../app/context.js';
import { registerDocumentPart } from '../core/engine.js';

import { setTool, showToast } from '../tools/interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { markProjectDirty, scheduleSettingsSync } from '../storage/autosave.js';
import { applyThemeMode } from './dark-mode.js';

// === v13 Phase 2: Custom Theme Modder, Axes Toggle & Crisp SVG Tool Icons ===
export const CUSTOM_THEME_KEY = 'ginvertex_custom_theme_v1';
export let customThemePrefs = { preset: 'default', canvasBg: '', gridColor: '', panelBg: '', accent: '' };

export const THEME_PRESETS = [
  { id: 'cream', name: 'Giấy nháp kem', dark: false, canvasBg: '#fbfaf5', gridColor: '#d6cfc0', panelBg: '#ffffff', accent: '#0f5c4f' },
  { id: 'pure_white', name: 'Trắng tinh', dark: false, canvasBg: '#ffffff', gridColor: '#dbe3e0', panelBg: '#ffffff', accent: '#0f5c4f' },
  { id: 'sepia', name: 'Dịu mắt Sepia', dark: false, canvasBg: '#f5efe0', gridColor: '#d8cbb3', panelBg: '#faf5e8', accent: '#b45309' },
  { id: 'night_eye', name: 'Đêm dịu mắt', dark: true, canvasBg: '#0b1120', gridColor: '#25344d', panelBg: '#131c31', accent: '#38bdf8' },
  { id: 'chalkboard', name: 'Bảng phấn xanh', dark: true, canvasBg: '#0d2620', gridColor: '#1e473d', panelBg: '#112f28', accent: '#34d399' },
];

export function applyCustomThemePrefs(prefs, shouldSave = true) {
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
    scheduleSettingsSync();
  }
  if (typeof scheduler !== 'undefined') scheduler.requestRender();
}

export function openThemeModModal() {
  const css = getComputedStyle(document.documentElement);
  const token = (name) => css.getPropertyValue(name).trim();
  const curBg = customThemePrefs.canvasBg || token('--paper');
  const curGrid = customThemePrefs.gridColor || token('--grid');
  const curPanel = customThemePrefs.panelBg || token('--panel');
  const curAccent = customThemePrefs.accent || token('--accent');
  const presetsHtml = THEME_PRESETS.map((pr) =>
    `<button type="button" class="theme-preset-btn" data-tpreset="${pr.id}"><span class="theme-swatch-dot" style="background:${pr.canvasBg}; border-color:${pr.accent};"></span>${pr.name}</button>`
  ).join('');
  openModal(
    'Màu giao diện và nền vẽ',
    `<div class="theme-preset-grid" id="themePresetGrid">${presetsHtml}</div>
     <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; font-size:var(--fs-sm);">
       <label style="display:flex; justify-content:space-between; align-items:center;">Nền bảng vẽ <input type="color" id="modCanvasBg" value="${curBg}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Màu lưới chấm <input type="color" id="modGridCol" value="${curGrid}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Nền thanh công cụ <input type="color" id="modPanelBg" value="${curPanel}" /></label>
       <label style="display:flex; justify-content:space-between; align-items:center;">Màu nhấn (Accent) <input type="color" id="modAccent" value="${curAccent}" /></label>
     </div>`,
    [
      {
        label: 'Khôi phục mặc định',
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

/** Nút trăng trên thanh trên: đổi Sáng/Tối. Bỏ màu tự chọn vì chúng gắn với một chế độ. */
export function toggleThemeMode() {
  const toDark = document.documentElement.dataset.theme !== 'dark';
  applyThemeMode(toDark ? 'dark' : 'light', false);
  applyCustomThemePrefs({ preset: 'default', canvasBg: '', gridColor: '', panelBg: '', accent: '' }, true);
}

/** Màu nền vùng vẽ đang dùng (để viền điểm hòa với nền). */
export function getCanvasBg() {
  return customThemePrefs.canvasBg || (document.documentElement.dataset.theme === 'dark' ? '#101614' : '#ffffff');
}

export function syncOxyButtons() {
  document.getElementById('btnAxes').classList.toggle('active', uiState.showAxes);
  const cfg = uiState.oxy;
  document.getElementById('btnOxyReset').hidden = !cfg;
  const unitBtn = document.getElementById('btnOxyUnit');
  unitBtn.hidden = !(cfg && cfg.dirKind === 'point');
  unitBtn.textContent = cfg && cfg.unitMode === 'world' ? 'Đơn vị: mặc định' : 'Đơn vị: OP = 1';
  document.getElementById('btnOxySetup').classList.toggle('active', uiState.tool === 'set_oxy');
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  // Hệ Oxy thuộc dữ liệu bài: Undo/Redo khôi phục cả gốc và hướng trục.
  registerDocumentPart('oxy', {
    capture: () => (uiState.oxy ? { ...uiState.oxy } : null),
    restore: (snap) => { uiState.oxy = snap ? { ...snap } : null; syncOxyButtons(); },
  });
  document.getElementById('btnThemeToggle').addEventListener('click', toggleThemeMode);
  document.getElementById('btnThemeMod').addEventListener('click', openThemeModModal);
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
    engine.mutate('oxy:unit', () => { uiState.oxy.unitMode = uiState.oxy.unitMode === 'world' ? 'dir' : 'world'; });
    syncOxyButtons(); markProjectDirty('scene'); scheduler.requestRender();
  });
  document.getElementById('btnOxyReset').addEventListener('click', () => {
    engine.mutate('oxy:reset', () => { uiState.oxy = null; });
    syncOxyButtons(); markProjectDirty('scene'); scheduler.requestRender();
    showToast('Đã về hệ trục mặc định');
  });
}

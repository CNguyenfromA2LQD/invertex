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
  { id: 'cream', name: 'Giấy nháp kem', dark: false, canvasBg: '#fbfaf5', gridColor: '#d6cfc0', panelBg: '#ffffff', accent: '#1d4ed8' },
  { id: 'pure_white', name: 'Trắng tinh', dark: false, canvasBg: '#ffffff', gridColor: '#e2e8f0', panelBg: '#f8fafc', accent: '#2563eb' },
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

export function syncOxyButtons() {
  document.getElementById('btnAxes').classList.toggle('active', uiState.showAxes);
  const cfg = uiState.oxy;
  document.getElementById('btnOxyReset').hidden = !cfg;
  const unitBtn = document.getElementById('btnOxyUnit');
  unitBtn.hidden = !(cfg && cfg.dirKind === 'point');
  unitBtn.textContent = cfg && cfg.unitMode === 'world' ? 'Đơn vị: mặc định' : 'Đơn vị: OP = 1';
  document.getElementById('btnOxySetup').classList.toggle('active', uiState.tool === 'set_oxy');
}

// Upgrade Sidebar Tool Icons with Crisp Geometric SVGs
export const TOOL_SVG_ICONS = {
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

export function upgradeToolSvgIcons() {
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const svg = TOOL_SVG_ICONS[btn.dataset.tool];
    const iconSpan = btn.querySelector('.tool-icon');
    if (svg && iconSpan) iconSpan.innerHTML = svg;
  });
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  // Hệ Oxy thuộc dữ liệu bài: Undo/Redo khôi phục cả gốc và hướng trục.
  registerDocumentPart('oxy', {
    capture: () => (uiState.oxy ? { ...uiState.oxy } : null),
    restore: (snap) => { uiState.oxy = snap ? { ...snap } : null; syncOxyButtons(); },
  });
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

import { onKey } from '../app/keyboard.js';
import { camera, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';

import { resizeCanvas } from './controls.js';
import { scheduleSettingsSync } from '../storage/autosave.js';
import { openThemeModModal } from './theme-mod.js';
import { finalizeLocusSelection } from '../tools/locus.js';

// === v12: DARK MODE CONTROLLER ===
export const THEME_STORAGE_KEY = 'invertex_theme';
export function applyThemeMode(mode, shouldSync = true) {
  const isDark = mode === 'dark';
  document.documentElement.dataset.theme = isDark ? 'dark' : 'light';
  try { localStorage.setItem(THEME_STORAGE_KEY, isDark ? 'dark' : 'light'); } catch (_) {}
  if (shouldSync) scheduleSettingsSync();
  if (typeof scheduler !== 'undefined') scheduler.requestRender();
}

// Topbar Hide/Show + 'H' shortcut
export function toggleTopbarVisibility() {
  const root = document.getElementById('appRoot');
  if (!root) return;
  root.classList.toggle('topbar-hidden');
  resizeCanvas();
}

// Ghost Preview custom color
export let customGhostColor = '';

// Hit-test freehand ink stroke (screen pixel distance <= 10px)
export function hitTestInkStroke(sx, sy) {
  const strokes = state.canvasAnnotations.inkStrokes || [];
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

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('mobActThemeMod').addEventListener('click', () => {
    document.getElementById('mobileMoreMenu').classList.remove('open');
    openThemeModModal();
  });
  document.getElementById('btnHideTopbar').addEventListener('click', toggleTopbarVisibility);
  document.getElementById('btnShowTopbar').addEventListener('click', toggleTopbarVisibility);
  onKey('dark-mode#1', (e) => {
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) return;
    if (!e.ctrlKey && !e.metaKey && !e.altKey && e.key.toLowerCase() === 'h') {
      toggleTopbarVisibility();
    } else if (e.key === 'Enter' && uiState.tool === 'locus' && uiState.selection.length >= 2) {
      e.preventDefault();
      finalizeLocusSelection();
    }
  });
  document.getElementById('ghostColorPicker').addEventListener('input', (e) => {
    customGhostColor = e.target.value;
    scheduler.requestRender();
  });
}

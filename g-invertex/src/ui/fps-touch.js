import { uiState } from '../app/ui-state.js';
import { scheduler } from '../app/context.js';
import { state } from '../app/state.js';
import { FPS_STEPS } from '../render/camera-scheduler.js';

import { touchMagnifier } from '../render/overlays.js';
import { hitTest } from '../render/hit-snap.js';
import { showToast } from '../tools/interaction.js';
import { openStylePopover } from './controls.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 10. v10: DYNAMIC FPS, TOUCH GESTURES, LIVE COMPARISON & MOBILE UX
// =========================================================================
export const FPS_STORAGE_KEY = 'olympiad_dgs_target_fps';
export const multiTapState = { maxFingers: 0, startTime: 0, moved: false, startPos: null };
export let longPressTimer = null;

export function cancelLongPressTimer() {
  if (longPressTimer) { clearTimeout(longPressTimer); longPressTimer = null; }
}

export function startLongPressTimer(sx, sy) {
  cancelLongPressTimer();
  longPressTimer = setTimeout(() => {
    longPressTimer = null;
    if (multiTapState.moved || uiState.activePointers.size !== 1) return;
    const hit = hitTest(sx, sy);
    if (hit) {
      uiState.draggingId = null;
      uiState.isPanning = false;
      touchMagnifier.active = false;
      openStylePopover(hit, sx, sy);
      scheduler.requestRender();
    }
  }, 450);
}

export const FRAME_BUDGET_STORAGE_KEY = 'olympiad_dgs_frame_budget';

export function getFpsTierLabel(fps) {
  if (fps <= 20) return 'Tiết kiệm pin';
  if (fps <= 35) return 'Cân bằng';
  if (fps <= 65) return 'Mượt cao';
  return 'Siêu mượt';
}

export function setTargetFps(fps, shouldSync = true) {
  const clamped = Math.max(10, Math.min(165, Math.round(Number(fps) || 30)));
  state.targetFps = clamped;
  state.frameInterval = state.targetFps >= 144 ? 0 : (1000 / state.targetFps);
  const sel = document.getElementById('fpsSelect');
  if (sel) {
    const nearest = FPS_STEPS.reduce((a, b) => Math.abs(b - state.targetFps) < Math.abs(a - state.targetFps) ? b : a, 30);
    sel.value = String(nearest);
  }
  const slider = document.getElementById('fpsSlider');
  if (slider) slider.value = String(state.targetFps);
  const sVal = document.getElementById('fpsSliderVal');
  if (sVal) sVal.textContent = `${state.targetFps} fps · ${getFpsTierLabel(state.targetFps)}`;
  const badge = document.getElementById('brandFpsBadge');
  if (badge) badge.textContent = `${state.targetFps}fps · VMO/IMO`;
  const mobFps = document.getElementById('mobFpsReadout');
  if (mobFps) mobFps.textContent = `${state.targetFps} fps`;
  const txt = document.getElementById('fpsStatus');
  if (txt) txt.textContent = `${state.targetFps}fps · Idle (0% CPU)`;
  try { localStorage.setItem(FPS_STORAGE_KEY, String(state.targetFps)); } catch (_) {}
  if (shouldSync) scheduleSettingsSync();
}

export function setRenderFrameBudget(val, shouldSync = true) {
  const clamped = Math.max(1, Math.min(12, Math.round(Number(val) || 4)));
  state.renderFrameBudget = clamped;
  const slider = document.getElementById('frameBudgetSlider');
  if (slider) slider.value = String(clamped);
  const lbl = document.getElementById('frameBudgetVal');
  if (lbl) {
    const desc = clamped <= 2 ? 'Nhẹ CPU' : (clamped <= 5 ? 'Chuẩn' : (clamped <= 8 ? 'Mịn cao' : 'Tối đa'));
    lbl.textContent = `Mức ${clamped} (${desc})`;
  }
  try { localStorage.setItem(FRAME_BUDGET_STORAGE_KEY, String(clamped)); } catch (_) {}
  if (shouldSync) scheduleSettingsSync();
}

export function stepFps(delta) {
  const idx = FPS_STEPS.indexOf(state.targetFps);
  const nextIdx = Math.max(0, Math.min(FPS_STEPS.length - 1, (idx === -1 ? 2 : idx) + delta));
  setTargetFps(FPS_STEPS[nextIdx], true);
  showToast(`Đã đặt giới hạn hiển thị: ${FPS_STEPS[nextIdx]} FPS`);
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('fpsSelect').addEventListener('change', (e) => {
    setTargetFps(Number(e.target.value) || 30, true);
    showToast(`Đã đặt giới hạn hiển thị: ${state.targetFps} FPS`);
  });
  document.getElementById('btnFpsDown').addEventListener('click', () => stepFps(-1));
  document.getElementById('btnFpsUp').addEventListener('click', () => stepFps(1));
  document.getElementById('mobFpsDown').addEventListener('click', () => stepFps(-1));
  document.getElementById('mobFpsUp').addEventListener('click', () => stepFps(1));
}

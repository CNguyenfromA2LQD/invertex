import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';
import { emit } from '../app/events.js';
import { ACTIVE_PROJ_STORAGE_KEY, DRIVE_DEBOUNCE_MS, LOCAL_DEBOUNCE_MS, authState, projectState } from './project-state.js';
import { LocalProjectDB } from './local-db.js';
import { buildCurrentProjectPayload, collectUserSettings, serializeSceneClean } from './serialize.js';
import { GoogleDriveSync, flushDriveSave } from './google-drive.js';

// --- 9.3 Save Status Pill & 2-Tier Auto-Save Scheduler ---
export function setSavePill(dotClass, text) {
  const dot = document.getElementById('saveStatusDot');
  const lbl = document.getElementById('saveStatusText');
  if (dot) dot.className = 'save-dot ' + dotClass;
  if (lbl) lbl.textContent = text;
}

export function updateSavePill() {
  if (authState.sessionExpired) {
    setSavePill('dot-error', 'Hết phiên · Kết nối lại');
    return;
  }
  if (projectState.dirtyLocal) {
    setSavePill('dot-dirty', 'Chưa lưu...');
    return;
  }
  if (authState.accessToken) {
    if (projectState.dirtyDrive) {
      setSavePill('dot-syncing', 'Chờ đồng bộ Drive...');
    } else {
      setSavePill('dot-drive', 'Đã lưu Drive');
    }
  } else {
    setSavePill('dot-saved', 'Đã lưu trên máy');
  }
}

// Dấu vân tay nội dung bài: chỉ đánh dấu "cần lưu" khi hình, ghi chú hoặc hệ Oxy thật sự đổi.
// (Trước đây mọi lần cập nhật giao diện đều đánh dấu, kể cả chỉ bấm chọn.)
let lastDocFingerprint = null;
function docFingerprint() {
  const a = state.canvasAnnotations || { inkStrokes: [], images: [], texts: [] };
  return JSON.stringify([
    serializeSceneClean(),
    a.inkStrokes,
    a.images.map((it) => [it.id, it.x, it.y, it.w, it.opacity, it.locked, it.src.length]),
    a.texts,
    uiState.oxy,
  ]);
}
/** Gọi sau khi nạp xong một bài: lần so sánh sau lấy trạng thái hiện tại làm mốc. */
export function resetDocFingerprint() { lastDocFingerprint = null; }
export function markDirtyIfDocChanged() {
  if (projectState.isHydrating) return;
  const fp = docFingerprint();
  if (lastDocFingerprint === null) { lastDocFingerprint = fp; return; }
  if (fp === lastDocFingerprint) return;
  lastDocFingerprint = fp;
  markProjectDirty('scene');
}

export function markProjectDirty(source) {
  if (projectState.isHydrating) return;
  emit('project:dirty', source);
  projectState.dirtyLocal = true;
  projectState.dirtyDrive = true;
  projectState.updatedAt = Date.now();
  if (source === 'scene') projectState.sceneDirtyThumb = true;
  updateSavePill();

  if (projectState.localTimer) clearTimeout(projectState.localTimer);
  projectState.localTimer = setTimeout(() => { flushLocalSave(); }, LOCAL_DEBOUNCE_MS);

  if (authState.accessToken && !authState.sessionExpired) {
    if (projectState.driveTimer) clearTimeout(projectState.driveTimer);
    projectState.driveTimer = setTimeout(() => { flushDriveSave(); }, DRIVE_DEBOUNCE_MS);
  }
}

export async function flushLocalSave() {
  if (projectState.localTimer) { clearTimeout(projectState.localTimer); projectState.localTimer = null; }
  const payload = buildCurrentProjectPayload();
  await LocalProjectDB.put(payload);
  projectState.dirtyLocal = false;
  try { localStorage.setItem(ACTIVE_PROJ_STORAGE_KEY, payload.id); } catch (_) {}
  updateSavePill();
  return payload;
}

export function scheduleSettingsSync() {
  if (!authState.accessToken || authState.sessionExpired) return;
  if (projectState.settingsTimer) clearTimeout(projectState.settingsTimer);
  projectState.settingsTimer = setTimeout(() => {
    GoogleDriveSync.saveSettingsToDrive(collectUserSettings()).catch(() => {});
  }, 2500);
}


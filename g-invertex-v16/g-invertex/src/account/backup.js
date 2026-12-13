import { APP_VERSION } from '../core/config.js';
import { onEvent } from '../app/events.js';
import { showToast } from '../tools/interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { authState, projectState } from '../storage/project-state.js';
import { LocalProjectDB } from '../storage/local-db.js';
import { applyUserSettings, collectUserSettings, hydrateWorkspaceFromProject } from '../storage/serialize.js';
import { flushLocalSave, scheduleSettingsSync } from '../storage/autosave.js';
import { GoogleDriveSync } from '../storage/google-drive.js';
import { openProjActionModal } from '../ui/action-modal.js';
import { formatTimeVi, renderProjectsGrid } from '../storage/projects-ui.js';

// =========================================================================
// v15.4 — SAO LƯU / KHÔI PHỤC GẮN VỚI TÀI KHOẢN (Drive appData) + XUẤT/NHẬP JSON
// =========================================================================
export const BACKUP_FORMAT = 'g-invertex-backup';
export const BACKUP_VERSION = 1;
export const AUTO_BACKUP_KEY = 'ginvertex_auto_backup_v1';
export const LAST_BACKUP_KEY = 'ginvertex_last_backup_at_v1';
export const AUTO_BACKUP_INTERVAL_MS = 10 * 60 * 1000;

export let backupBusy = false;
export let backupDirtySince = 0;

export function getAutoBackupPref() {
  try { return localStorage.getItem(AUTO_BACKUP_KEY) !== '0'; } catch (_) { return true; }
}
export function setAutoBackupPref(on, sync = true) {
  try { localStorage.setItem(AUTO_BACKUP_KEY, on ? '1' : '0'); } catch (_) {}
  if (sync) scheduleSettingsSync();
}
export function getLastBackupAt() {
  try { return Number(localStorage.getItem(LAST_BACKUP_KEY)) || 0; } catch (_) { return 0; }
}
export function setLastBackupAt(ts) {
  try { localStorage.setItem(LAST_BACKUP_KEY, String(ts)); } catch (_) {}
}

export async function buildBackupBundle() {
  await flushLocalSave();
  const projects = await LocalProjectDB.getAll();
  return {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    app: 'G-InverTeX ' + APP_VERSION,
    createdAt: Date.now(),
    activeProjectId: projectState.currentId || null,
    settings: collectUserSettings(),
    projects,
  };
}

export function validateBackupBundle(b) {
  if (!b || typeof b !== 'object' || b.format !== BACKUP_FORMAT || !Array.isArray(b.projects)) return false;
  return b.projects.every((p) => p && typeof p === 'object' && typeof p.id === 'string' && p.scene && Array.isArray(p.scene.data));
}

// mode: 'merge' (giữ bản mới hơn của từng bài) | 'replace' (ghi đè theo bản sao lưu)
export async function restoreBackupBundle(bundle, mode = 'merge') {
  if (!validateBackupBundle(bundle)) throw new Error('INVALID_BACKUP');
  let restored = 0, skipped = 0;
  for (const proj of bundle.projects) {
    const local = await LocalProjectDB.get(proj.id);
    if (local && mode === 'merge' && (local.updatedAt || 0) >= (proj.updatedAt || 0)) { skipped++; continue; }
    const copy = JSON.parse(JSON.stringify(proj));
    copy.format = 'olympiad-dgs-project';
    copy.dirtyDrive = true; // đẩy lại lên Drive ở lần đồng bộ kế tiếp
    await LocalProjectDB.put(copy);
    restored++;
  }
  if (bundle.settings) applyUserSettings(bundle.settings);
  const target = (bundle.activeProjectId && await LocalProjectDB.get(bundle.activeProjectId))
    || (await LocalProjectDB.getAll())[0];
  if (target) hydrateWorkspaceFromProject(target);
  if (document.getElementById('projectsModal').classList.contains('open')) await renderProjectsGrid();
  return { restored, skipped };
}

export async function backupToDriveNow({ silent = false } = {}) {
  if (!authState.accessToken || authState.sessionExpired) {
    if (!silent) showToast('Hãy đăng nhập Google để sao lưu lên tài khoản');
    return false;
  }
  if (backupBusy) return false;
  backupBusy = true;
  try {
    const bundle = await buildBackupBundle();
    await GoogleDriveSync.saveBackupToDrive(bundle);
    setLastBackupAt(bundle.createdAt);
    backupDirtySince = 0;
    if (!silent) showToast(`Đã sao lưu ${bundle.projects.length} bài toán + cài đặt lên tài khoản Google`);
    refreshBackupStatusLine();
    return true;
  } catch (err) {
    if (!silent && (!err || err.message !== 'TOKEN_EXPIRED_401')) showToast('Sao lưu chưa thành công. Dữ liệu vẫn an toàn trên máy.');
    return false;
  } finally {
    backupBusy = false;
  }
}

export async function restoreFromDrive() {
  if (!authState.accessToken || authState.sessionExpired) { showToast('Hãy đăng nhập Google để khôi phục'); return; }
  try {
    const found = await GoogleDriveSync.loadBackupFromDrive();
    if (!found || !validateBackupBundle(found.bundle)) { showToast('Chưa có bản sao lưu nào trên tài khoản này'); return; }
    const when = formatTimeVi(found.bundle.createdAt);
    openProjActionModal({
      title: 'Khôi phục từ Google Drive?',
      desc: `Bản sao lưu lúc ${when} gồm ${found.bundle.projects.length} bài toán + cài đặt. Bài nào trên máy mới hơn sẽ được giữ nguyên.`,
      confirmText: 'Khôi phục',
    }, async () => {
      const r = await restoreBackupBundle(found.bundle, 'merge');
      showToast(`Đã khôi phục ${r.restored} bài toán (giữ nguyên ${r.skipped} bài mới hơn trên máy)`);
    });
  } catch (err) {
    if (!err || err.message !== 'TOKEN_EXPIRED_401') showToast('Không đọc được bản sao lưu lúc này');
  }
}

export function exportBackupFile() {
  buildBackupBundle().then((bundle) => {
    const d = new Date(bundle.createdAt);
    const pad = (n) => String(n).padStart(2, '0');
    const name = `g-invertex-backup-${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.json`;
    const blob = new Blob([JSON.stringify(bundle)], { type: 'application/json;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; a.click();
    URL.revokeObjectURL(url);
    showToast(`Đã tải ${name} (${bundle.projects.length} bài toán)`);
  });
}

export function importBackupFile() {
  const inp = document.createElement('input');
  inp.type = 'file';
  inp.accept = '.json,application/json';
  inp.addEventListener('change', () => {
    const file = inp.files && inp.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const bundle = JSON.parse(String(reader.result || ''));
        if (!validateBackupBundle(bundle)) { showToast('File không phải bản sao lưu G-InverTeX hợp lệ'); return; }
        const r = await restoreBackupBundle(bundle, 'merge');
        showToast(`Đã nhập ${r.restored} bài toán (giữ nguyên ${r.skipped} bài mới hơn trên máy)`);
      } catch (_) {
        showToast('Không đọc được file sao lưu này');
      }
    };
    reader.readAsText(file);
  });
  inp.click();
}

export function refreshBackupStatusLine() {
  const el = document.getElementById('backupStatusLine');
  if (!el) return;
  const last = getLastBackupAt();
  const signed = !!authState.accessToken && !authState.sessionExpired;
  el.textContent = signed
    ? (last ? `Lần sao lưu gần nhất: ${formatTimeVi(last)}` : 'Chưa sao lưu lên tài khoản lần nào.')
    : 'Chưa đăng nhập Google — vẫn có thể xuất/nhập file .json cục bộ.';
}

export function openBackupModal() {
  const signed = !!authState.accessToken && !authState.sessionExpired;
  openModal(
    '💾 Sao lưu & Khôi phục',
    `<p class="bk-intro">Sao lưu gồm <strong>toàn bộ bài toán</strong> và <strong>cài đặt cá nhân</strong> (phím tắt, chế độ màu, thanh công cụ, hiển thị). Đăng nhập cùng tài khoản Google trên thiết bị khác để khôi phục.</p>
     <div class="bk-status" id="backupStatusLine"></div>
     <label class="bk-check"><input type="checkbox" id="bkAutoChk" ${getAutoBackupPref() ? 'checked' : ''} ${signed ? '' : 'disabled'} /> Tự động sao lưu mỗi 10 phút khi có thay đổi</label>
     <div class="bk-grid">
       <button type="button" class="btn primary" id="bkNow" ${signed ? '' : 'disabled'}>☁️ Sao lưu ngay</button>
       <button type="button" class="btn" id="bkRestore" ${signed ? '' : 'disabled'}>⬇ Khôi phục từ Drive</button>
       <button type="button" class="btn" id="bkExport">📤 Xuất file .json</button>
       <button type="button" class="btn" id="bkImport">📥 Nhập file .json</button>
     </div>`,
    [{ label: 'Đóng', onClick: closeModal }]
  );
  refreshBackupStatusLine();
  document.getElementById('bkNow').addEventListener('click', async () => { await backupToDriveNow(); });
  document.getElementById('bkRestore').addEventListener('click', () => { closeModal(); restoreFromDrive(); });
  document.getElementById('bkExport').addEventListener('click', exportBackupFile);
  document.getElementById('bkImport').addEventListener('click', importBackupFile);
  document.getElementById('bkAutoChk').addEventListener('change', (e) => setAutoBackupPref(e.target.checked));
}

// Sau khi đăng nhập: nếu máy này còn trống mà Drive có bản sao lưu → gợi ý khôi phục
export async function onGoogleSignedIn() {
  try {
    const found = await GoogleDriveSync.loadBackupFromDrive();
    if (!found || !validateBackupBundle(found.bundle)) return;
    const local = await LocalProjectDB.getAll();
    const hasRealLocal = local.some((p) => p.scene && p.scene.data && p.scene.data.length > 0);
    if (!hasRealLocal && found.bundle.projects.length) {
      showToast('Tìm thấy bản sao lưu trên tài khoản — mở ⚙ Tài khoản → Sao lưu & Khôi phục để khôi phục.');
    }
  } catch (_) {}
  refreshBackupStatusLine();
}

// Đánh dấu có thay đổi để auto-backup biết khi nào cần chạy

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  onEvent('project:dirty', () => {
    backupDirtySince = backupDirtySince || Date.now();
  });
  setInterval(() => {
    if (!getAutoBackupPref() || !backupDirtySince) return;
    if (!authState.accessToken || authState.sessionExpired || document.visibilityState === 'hidden') return;
    backupToDriveNow({ silent: true });
  }, AUTO_BACKUP_INTERVAL_MS);
  (function wireBackupButtons() {
    const menuBtn = document.getElementById('btnMenuBackup');
    if (menuBtn) menuBtn.addEventListener('click', () => {
      document.getElementById('userDropdown').classList.remove('open');
      openBackupModal();
    });
    const setBtn = document.getElementById('btnBackupSettings');
    if (setBtn) setBtn.addEventListener('click', () => {
      const pop = document.getElementById('settingsPopover');
      if (pop) pop.classList.remove('open');
      openBackupModal();
    });
  })();
  window.__olympiadDgsV154 = Object.assign(window.__olympiadDgsV154 || {}, {
    buildBackupBundle,
    restoreBackupBundle,
    validateBackupBundle,
    backupToDriveNow,
    openBackupModal,
  });
}

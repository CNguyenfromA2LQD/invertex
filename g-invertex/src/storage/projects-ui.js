import { escapeHtml } from '../app/dom.js';
import { onKey } from '../app/keyboard.js';
import { engine } from '../app/context.js';
import { GOOGLE_DRIVE_SCOPES } from '../core/config.js';
import { translatePoints } from '../core/math.js';

import { showToast } from '../tools/interaction.js';
import { CLIENT_ID_STORAGE_KEY, authState, persistAuthSession, projectState, restoreAuthSession } from './project-state.js';
import { LocalProjectDB, generateProjectId, getConfiguredClientId } from './local-db.js';
import { applyUserSettings, buildCurrentProjectPayload, collectUserSettings, hydrateWorkspaceFromProject, rehydrateSceneSnapshot, serializeSceneClean } from './serialize.js';
import { flushLocalSave, markProjectDirty } from './autosave.js';
import { GoogleDriveSync, flushDriveSave } from './google-drive.js';
import { finishConflictModal, resolveAndOpenProject } from './conflict.js';
import { closeProjActionModal, openProjActionModal, pendingActionCb } from '../ui/action-modal.js';
import { updateRoleBadgeUI } from '../account/roles.js';

// --- 9.7 My Projects Modal & Auth UI ---
export function formatTimeVi(ts) {
  if (!ts) return 'Vừa xong';
  try {
    return new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (_) {
    return '';
  }
}

export function updateAuthUI() {
  const signInBtn = document.getElementById('btnGoogleAuth');
  const avatarBtn = document.getElementById('userAvatarBtn');
  const avatarImg = document.getElementById('userAvatarImg');
  const avatarFallback = document.getElementById('userAvatarFallback');
  const shortName = document.getElementById('userShortName');
  const ddName = document.getElementById('userDropdownName');
  const ddEmail = document.getElementById('userDropdownEmail');
  const storageBadge = document.getElementById('projectsStorageBadge');
  const refreshDriveBtn = document.getElementById('btnRefreshDrive');

  if (authState.accessToken && authState.user) {
    signInBtn.style.display = 'none';
    avatarBtn.style.display = 'inline-flex';
    shortName.textContent = authState.user.name.split(' ').slice(-1)[0] || 'Google';
    ddName.textContent = authState.user.name;
    ddEmail.textContent = authState.user.email || 'Đã kết nối Google Drive';
    if (authState.user.picture) {
      avatarImg.src = authState.user.picture;
      avatarImg.style.display = 'inline-block';
      avatarFallback.style.display = 'none';
    } else {
      avatarImg.style.display = 'none';
      avatarFallback.style.display = 'inline-flex';
      avatarFallback.textContent = (authState.user.name[0] || 'G').toUpperCase();
    }
    storageBadge.className = 'loc-badge drive';
    storageBadge.textContent = 'Google Drive · G-InverTeX/';
    refreshDriveBtn.style.display = 'inline-flex';
    updateRoleBadgeUI();
  } else {
    signInBtn.style.display = 'inline-flex';
    avatarBtn.style.display = 'none';
    document.getElementById('userDropdown').classList.remove('open');
    storageBadge.className = 'loc-badge local';
    storageBadge.textContent = authState.sessionExpired ? 'Hết phiên Google · Đang lưu máy' : 'Chế độ Cục bộ (IndexedDB)';
    refreshDriveBtn.style.display = 'none';
    updateRoleBadgeUI();
  }
}

export async function renderProjectsGrid() {
  const grid = document.getElementById('projectsGrid');
  const query = (document.getElementById('projSearchInput').value || '').trim().toLowerCase();
  const all = await LocalProjectDB.getAll();
  projectState.projectsCache = all;
  const filtered = query ? all.filter((p) => (p.title || '').toLowerCase().includes(query)) : all;

  if (!filtered.length) {
    grid.innerHTML = `<div class="proj-empty-state" style="grid-column:1/-1;">${query ? 'Không tìm thấy bài toán nào khớp từ khóa.' : 'Chưa có bài toán nào được lưu. Bấm "+ Bài mới" để bắt đầu!'}</div>`;
    return;
  }
  grid.innerHTML = filtered.map((p) => {
    const isActive = p.id === projectState.currentId;
    const badge = p.driveFileId
      ? (p.dirtyDrive ? '<span class="loc-badge dirty">Chờ đồng bộ</span>' : '<span class="loc-badge drive">Drive</span>')
      : '<span class="loc-badge local">Trên máy</span>';
    const thumbHtml = p.thumbnail
      ? `<img src="${escapeHtml(p.thumbnail)}" alt="" />`
      : '<div class="proj-thumb-empty"><span style="font-size:var(--fs-2xl);">△</span><span>Bảng trống / LaTeX</span></div>';
    const safeTitle = (p.title || 'Bài toán chưa đặt tên').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    return `
      <div class="proj-card ${isActive ? 'active-proj' : ''}" data-proj-id="${escapeHtml(p.id)}">
        <div class="proj-thumb-wrap" data-proj-act="open">${thumbHtml}</div>
        <div class="proj-card-body">
          <div class="proj-card-title" data-proj-act="open" title="${safeTitle}">${safeTitle}</div>
          <div class="proj-card-meta">
            <span>${formatTimeVi(p.updatedAt)}</span>
            ${badge}
          </div>
          <div class="proj-card-actions">
            <button class="mini-btn" data-proj-act="open">Mở</button>
            <button class="mini-btn" data-proj-act="rename">Đổi tên</button>
            <button class="mini-btn" data-proj-act="duplicate">Nhân bản</button>
            <button class="mini-btn" data-proj-act="export">Tải</button>
            <button class="mini-btn danger" data-proj-act="delete">Xóa</button>
          </div>
        </div>
      </div>`;
  }).join('');
}

export async function openProjectsModal() {
  await flushLocalSave();
  document.getElementById('projectsModal').classList.add('open');
  await renderProjectsGrid();
}

export function hasProjectContent() {
  const le = document.getElementById('latexEditor');
  const hasLatex = !!(le && le.value && le.value.trim().length > 0);
  return engine.order.length > 0 || hasLatex || !!projectState.driveFileId;
}

export async function refreshProjectsFromDrive(opts = {}) {
  const silent = !!(opts && opts.silent);
  if (!authState.accessToken) return;
  if (!silent) showToast('Đang kiểm tra bài toán trên Google Drive...');
  try {
    const driveFiles = await GoogleDriveSync.listDriveProjects();
    const localAll = await LocalProjectDB.getAll();
    const byDriveId = new Map(localAll.filter((p) => p.driveFileId).map((p) => [p.driveFileId, p]));
    for (const df of driveFiles) {
      const existingByDrive = byDriveId.get(df.id);
      const remoteModMs = df.modifiedTime ? Date.parse(df.modifiedTime) : 0;
      // Skip downloading unchanged files to save bandwidth & speed up sync
      if (existingByDrive && !existingByDrive.dirtyDrive && remoteModMs && (existingByDrive.updatedAt || 0) >= remoteModMs - 2000) {
        continue;
      }
      const remote = await GoogleDriveSync.downloadProject(df.id);
      if (!remote || remote.format !== 'olympiad-dgs-project') continue;
      remote.driveFileId = df.id;
      const local = await LocalProjectDB.get(remote.id);
      if (!local) {
        remote.dirtyDrive = false;
        await LocalProjectDB.put(remote);
      } else if (remote.id === projectState.currentId && (remote.updatedAt || 0) > (local.updatedAt || 0) && local.dirtyDrive) {
        await resolveAndOpenProject(local, remote);
      } else if ((remote.updatedAt || 0) > (local.updatedAt || 0) && !local.dirtyDrive) {
        remote.dirtyDrive = false;
        await LocalProjectDB.put(remote);
      }
    }
    if (document.getElementById('projectsModal').classList.contains('open')) {
      await renderProjectsGrid();
    }
    if (!silent) showToast('Đã đồng bộ danh sách từ Google Drive');
  } catch (err) {
    if (!silent && (!err || err.message !== 'TOKEN_EXPIRED_401')) {
      showToast('Không thể làm mới danh sách từ Drive lúc này.');
    }
  }
}

export async function createNewBlankProject() {
  await flushLocalSave();
  const fresh = {
    format: 'olympiad-dgs-project',
    schemaVersion: 1,
    id: generateProjectId(),
    title: 'Bài toán mới',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    driveFileId: null,
    dirtyDrive: true,
    thumbnail: '',
    camera: { cx: 0, cy: 0, scale: 55 },
    scene: { data: [], nextId: 1, labelCounters: { point: 0, line: 0, circle: 0 } },
    latex: { title: 'Bài toán Olympiad', content: '', layout: 'right', figScale: 42 },
  };
  await LocalProjectDB.put(fresh);
  hydrateWorkspaceFromProject(fresh);
  document.getElementById('presetSelect').value = 'blank';
  document.getElementById('projectsModal').classList.remove('open');
  showToast('Đã tạo bài toán mới');
}

export function downloadProjectJson(proj) {
  const safeName = (proj.title || 'olympiad_project').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80);
  const blob = new Blob([JSON.stringify(proj, null, 2)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName + '.olympiad.json';
  a.click();
  URL.revokeObjectURL(url);
  showToast('Đã tải xuống ' + safeName + '.olympiad.json');
}

export function openSyncSettingsModal() {
  const inp = document.getElementById('googleClientIdInput');
  inp.value = getConfiguredClientId();
  document.getElementById('syncSettingsModal').classList.add('open');
}

// --- 9.8 Event Wiring for v9 Controls ---

// Flush pending local edits when switching tabs or leaving page

// Ctrl+S / Cmd+S immediate save shortcut

// Expose clean internal test hook for Verification Agents

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('projectTitleInput').addEventListener('change', (e) => {
    projectState.currentTitle = e.target.value.trim() || 'Bài toán chưa đặt tên';
    e.target.value = projectState.currentTitle;
    markProjectDirty('title');
  });
  document.getElementById('projectTitleInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); }
  });
  document.getElementById('saveStatusPill').addEventListener('click', () => {
    if (authState.sessionExpired) {
      GoogleDriveSync.signIn();
    } else if (authState.accessToken) {
      flushDriveSave().then((ok) => { if (ok) showToast('Đã lưu lên Google Drive'); });
    } else {
      flushLocalSave().then(() => showToast('Đã lưu an toàn trên thiết bị'));
    }
  });
  document.getElementById('btnMyProjects').addEventListener('click', openProjectsModal);
  document.getElementById('btnCloseProjectsModal').addEventListener('click', () => {
    document.getElementById('projectsModal').classList.remove('open');
  });
  document.getElementById('projectsModal').addEventListener('click', (e) => {
    if (e.target.id === 'projectsModal') e.target.classList.remove('open');
  });
  document.getElementById('btnNewProject').addEventListener('click', createNewBlankProject);
  document.getElementById('projSearchInput').addEventListener('input', renderProjectsGrid);
  document.getElementById('btnRefreshDrive').addEventListener('click', refreshProjectsFromDrive);
  document.getElementById('btnOpenSyncSettingsFromModal').addEventListener('click', openSyncSettingsModal);
  document.getElementById('btnExportCurrentProject').addEventListener('click', async () => {
    const proj = await flushLocalSave();
    downloadProjectJson(proj);
  });
  document.getElementById('btnImportProject').addEventListener('click', () => {
    document.getElementById('importProjectInput').click();
  });
  document.getElementById('importProjectInput').addEventListener('change', (e) => {
    const file = e.target.files && e.target.files[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async () => {
      try {
        const parsed = JSON.parse(String(reader.result || ''));
        if (!parsed || !parsed.scene || !Array.isArray(parsed.scene.data)) {
          showToast('File không đúng định dạng .olympiad.json');
          return;
        }
        const imported = {
          ...parsed,
          format: 'olympiad-dgs-project',
          schemaVersion: 1,
          id: generateProjectId(),
          driveFileId: null,
          dirtyDrive: true,
          updatedAt: Date.now(),
        };
        await LocalProjectDB.put(imported);
        hydrateWorkspaceFromProject(imported);
        document.getElementById('projectsModal').classList.remove('open');
        showToast('Đã nhập bài toán "' + (imported.title || 'Không tên') + '"');
      } catch (_) {
        showToast('Không thể đọc file JSON này');
      }
    };
    reader.readAsText(file);
    e.target.value = '';
  });
  document.getElementById('projectsGrid').addEventListener('click', async (e) => {
    const actEl = e.target.closest('[data-proj-act]');
    const card = e.target.closest('.proj-card');
    if (!actEl || !card) return;
    const projId = card.dataset.projId;
    const act = actEl.dataset.projAct;
    const proj = await LocalProjectDB.get(projId);
    if (!proj) return;

    if (act === 'open') {
      await flushLocalSave();
      if (authState.accessToken && proj.driveFileId) {
        try {
          const remote = await GoogleDriveSync.downloadProject(proj.driveFileId);
          if (remote && remote.format === 'olympiad-dgs-project') {
            remote.driveFileId = proj.driveFileId;
            await resolveAndOpenProject(proj, remote);
            document.getElementById('projectsModal').classList.remove('open');
            return;
          }
        } catch (_) {}
      }
      hydrateWorkspaceFromProject(proj);
      document.getElementById('projectsModal').classList.remove('open');
      showToast('Đã mở "' + proj.title + '"');
    } else if (act === 'rename') {
      openProjActionModal({
        title: 'Đổi tên bài toán',
        desc: 'Nhập tên mới cho bài toán:',
        showInput: true,
        defaultValue: proj.title || '',
        confirmText: 'Lưu tên mới',
      }, async (newTitle) => {
        const clean = (newTitle || '').trim();
        if (!clean) return;
        proj.title = clean;
        proj.updatedAt = Date.now();
        proj.dirtyDrive = true;
        await LocalProjectDB.put(proj);
        if (proj.id === projectState.currentId) {
          projectState.currentTitle = clean;
          document.getElementById('projectTitleInput').value = clean;
        }
        if (authState.accessToken && proj.driveFileId) {
          GoogleDriveSync.uploadProject(proj).then(async () => {
            proj.dirtyDrive = false;
            await LocalProjectDB.put(proj);
            if (document.getElementById('projectsModal').classList.contains('open')) renderProjectsGrid();
          }).catch(() => {});
        }
        await renderProjectsGrid();
        showToast('Đã đổi tên bài toán');
      });
    } else if (act === 'duplicate') {
      const copy = {
        ...JSON.parse(JSON.stringify(proj)),
        id: generateProjectId(),
        title: (proj.title || 'Bài toán') + ' (Bản sao)',
        driveFileId: null,
        dirtyDrive: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await LocalProjectDB.put(copy);
      await renderProjectsGrid();
      showToast('Đã nhân bản bài toán');
    } else if (act === 'export') {
      downloadProjectJson(proj);
    } else if (act === 'delete') {
      openProjActionModal({
        title: 'Xóa bài toán?',
        desc: `Bạn có chắc muốn xóa "${proj.title}"? Thao tác này không thể hoàn tác.`,
        showInput: false,
        confirmText: 'Xóa vĩnh viễn',
        danger: true,
      }, async () => {
        if (proj.driveFileId && authState.accessToken) {
          GoogleDriveSync.deleteDriveFile(proj.driveFileId).catch(() => {});
        }
        await LocalProjectDB.remove(proj.id);
        if (proj.id === projectState.currentId) {
          const remaining = await LocalProjectDB.getAll();
          if (remaining.length) hydrateWorkspaceFromProject(remaining[0]);
          else await createNewBlankProject();
        }
        await renderProjectsGrid();
        showToast('Đã xóa bài toán');
      });
    }
  });
  document.getElementById('btnGoogleAuth').addEventListener('click', () => {
    if (getConfiguredClientId()) GoogleDriveSync.signIn();
    else openSyncSettingsModal();
  });
  document.getElementById('userAvatarBtn').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('userDropdown').classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#userMenuWrap')) {
      document.getElementById('userDropdown').classList.remove('open');
    }
  });
  document.getElementById('btnMenuSyncNow').addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('open');
    flushDriveSave().then((ok) => { if (ok) showToast('Đã đồng bộ bài toán lên Google Drive'); });
  });
  document.getElementById('btnMenuSyncSettings').addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('open');
    openSyncSettingsModal();
  });
  document.getElementById('btnMenuSignOut').addEventListener('click', () => {
    document.getElementById('userDropdown').classList.remove('open');
    GoogleDriveSync.signOut();
  });
  document.getElementById('btnCloseSyncSettings').addEventListener('click', () => {
    document.getElementById('syncSettingsModal').classList.remove('open');
  });
  document.getElementById('btnClearClientId').addEventListener('click', () => {
    try { localStorage.removeItem(CLIENT_ID_STORAGE_KEY); } catch (_) {}
    document.getElementById('googleClientIdInput').value = '';
    showToast('Đã xóa mã Client ID tạm');
  });
  document.getElementById('btnSaveClientIdOnly').addEventListener('click', () => {
    const val = document.getElementById('googleClientIdInput').value.trim();
    try { localStorage.setItem(CLIENT_ID_STORAGE_KEY, val); } catch (_) {}
    document.getElementById('syncSettingsModal').classList.remove('open');
    showToast(val ? 'Đã lưu Google Client ID' : 'Đang dùng chế độ Cục bộ (IndexedDB)');
  });
  document.getElementById('btnSaveAndSignIn').addEventListener('click', () => {
    const val = document.getElementById('googleClientIdInput').value.trim();
    try { localStorage.setItem(CLIENT_ID_STORAGE_KEY, val); } catch (_) {}
    document.getElementById('syncSettingsModal').classList.remove('open');
    if (val) GoogleDriveSync.signIn(val);
    else showToast('Vui lòng nhập Google Client ID trước khi đăng nhập');
  });
  document.getElementById('btnConflictUseDrive').addEventListener('click', () => finishConflictModal('use_drive'));
  document.getElementById('btnConflictKeepLocal').addEventListener('click', () => finishConflictModal('keep_local'));
  document.getElementById('btnConflictSaveCopy').addEventListener('click', () => finishConflictModal('save_copy'));
  document.getElementById('btnCancelProjAction').addEventListener('click', closeProjActionModal);
  document.getElementById('btnCancelProjAction2').addEventListener('click', closeProjActionModal);
  document.getElementById('btnConfirmProjAction').addEventListener('click', () => {
    const cb = pendingActionCb;
    const val = document.getElementById('projActionInput').value;
    closeProjActionModal();
    if (cb) cb(val);
  });
  document.getElementById('projActionInput').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); document.getElementById('btnConfirmProjAction').click(); }
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden' && projectState.dirtyLocal) {
      flushLocalSave().catch(() => {});
    }
  });
  window.addEventListener('pagehide', () => {
    if (projectState.dirtyLocal) flushLocalSave().catch(() => {});
  });
  onKey('projects-ui#1', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
      e.preventDefault();
      if (authState.accessToken && !authState.sessionExpired) {
        flushDriveSave().then((ok) => { if (ok) showToast('Đã lưu lên Google Drive (Ctrl+S)'); });
      } else {
        flushLocalSave().then(() => showToast('Đã lưu trên thiết bị (Ctrl+S)'));
      }
    }
  });
  window.__olympiadDgsV9 = {
    GOOGLE_DRIVE_SCOPES,
    serializeSceneClean,
    rehydrateSceneSnapshot,
    buildCurrentProjectPayload,
    hydrateWorkspaceFromProject,
    collectUserSettings,
    applyUserSettings,
    LocalProjectDB,
    GoogleDriveSync,
    authState,
    projectState,
    resolveAndOpenProject,
    hasProjectContent,
    persistAuthSession,
    restoreAuthSession,
    refreshProjectsFromDrive,
    translatePoints,
  };
}

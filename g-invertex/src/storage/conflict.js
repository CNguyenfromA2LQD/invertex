import { showToast } from '../tools/interaction.js';
import { LocalProjectDB, generateProjectId } from './local-db.js';
import { hydrateWorkspaceFromProject } from './serialize.js';
import { flushDriveSave } from './google-drive.js';
import { formatTimeVi } from './projects-ui.js';

// --- 9.5 Conflict Detection & Resolution Modal ---
export let pendingConflictResolver = null;
export function promptConflictResolution(localProj, remoteProj) {
  return new Promise((resolve) => {
    pendingConflictResolver = resolve;
    document.getElementById('conflictProjTitle').textContent = remoteProj.title || localProj.title || 'Bài toán';
    document.getElementById('conflictLocalTime').textContent = formatTimeVi(localProj.updatedAt);
    document.getElementById('conflictRemoteTime').textContent = formatTimeVi(remoteProj.updatedAt);
    document.getElementById('conflictModal').classList.add('open');
  });
}

export function finishConflictModal(choice) {
  document.getElementById('conflictModal').classList.remove('open');
  const fn = pendingConflictResolver;
  pendingConflictResolver = null;
  if (fn) fn(choice);
}

export async function resolveAndOpenProject(localProj, remoteProj) {
  if (localProj && remoteProj && remoteProj.updatedAt > localProj.updatedAt && localProj.dirtyDrive) {
    const choice = await promptConflictResolution(localProj, remoteProj);
    if (choice === 'use_drive') {
      remoteProj.dirtyDrive = false;
      await LocalProjectDB.put(remoteProj);
      hydrateWorkspaceFromProject(remoteProj);
      showToast('Đã tải bản mới nhất từ Google Drive');
    } else if (choice === 'keep_local') {
      hydrateWorkspaceFromProject(localProj);
      await flushDriveSave();
      showToast('Đã giữ bản trên máy và cập nhật lên Drive');
    } else if (choice === 'save_copy') {
      const copy = {
        ...JSON.parse(JSON.stringify(localProj)),
        id: generateProjectId(),
        title: (localProj.title || 'Bài toán') + ' (Bản sao)',
        driveFileId: null,
        dirtyDrive: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };
      await LocalProjectDB.put(copy);
      remoteProj.dirtyDrive = false;
      await LocalProjectDB.put(remoteProj);
      hydrateWorkspaceFromProject(remoteProj);
      showToast('Đã lưu bản cục bộ thành bản sao và mở bản Drive');
    }
    return;
  }
  const chosen = (remoteProj && (!localProj || (remoteProj.updatedAt || 0) >= (localProj.updatedAt || 0))) ? remoteProj : localProj;
  if (chosen) {
    await LocalProjectDB.put(chosen);
    hydrateWorkspaceFromProject(chosen);
  }
}


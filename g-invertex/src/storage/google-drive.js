import { DRIVE_FOLDER_NAME, GOOGLE_DRIVE_SCOPES } from '../core/config.js';
import { showToast } from '../tools/interaction.js';
import { SESSION_STORAGE_KEY, USER_HINT_STORAGE_KEY, authState, getSavedUserHint, persistAuthSession, projectState } from './project-state.js';
import { LocalProjectDB, getConfiguredClientId } from './local-db.js';
import { applyUserSettings, collectUserSettings } from './serialize.js';
import { flushLocalSave, setSavePill, updateSavePill } from './autosave.js';
import { hasProjectContent, openSyncSettingsModal, refreshProjectsFromDrive, updateAuthUI } from './projects-ui.js';
import { authBroadcast } from '../ui/perf-wiring.js';
import { onGoogleSignedIn } from '../account/backup.js';

// --- 9.4 Google Identity Services + Drive API v3 (Non-Sensitive Scopes Only) ---
export let GoogleDriveSync;

export async function flushDriveSave() {
  if (projectState.driveTimer) { clearTimeout(projectState.driveTimer); projectState.driveTimer = null; }
  const payload = await flushLocalSave();
  if (!authState.accessToken || authState.sessionExpired) return false;
  setSavePill('dot-syncing', 'Đang đồng bộ Drive...');
  try {
    const driveId = await GoogleDriveSync.uploadProject(payload);
    projectState.driveFileId = driveId;
    projectState.dirtyDrive = false;
    payload.driveFileId = driveId;
    payload.dirtyDrive = false;
    await LocalProjectDB.put(payload);
    updateSavePill();
    return true;
  } catch (err) {
    if (err && err.message !== 'TOKEN_EXPIRED_401') {
      setSavePill('dot-offline', 'Lỗi đồng bộ · Đã lưu máy');
    }
    return false;
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  GoogleDriveSync = (() => {
    function handleHttpStatus(res) {
      if (res.status === 401) {
        authState.accessToken = null;
        authState.sessionExpired = true;
        try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
        updateAuthUI();
        updateSavePill();
        showToast('Phiên Google đã hết hạn. Bài vẫn được lưu an toàn trên máy — bấm để kết nối lại.');
        throw new Error('TOKEN_EXPIRED_401');
      }
      if (!res.ok) throw new Error('DRIVE_HTTP_' + res.status);
      return res;
    }

    async function driveFetch(url, options = {}) {
      if (!authState.accessToken) throw new Error('NO_TOKEN');
      if (authState.tokenExpiresAt && Date.now() > authState.tokenExpiresAt - 15000) {
        authState.accessToken = null;
        authState.sessionExpired = true;
        try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
        updateAuthUI();
        updateSavePill();
        throw new Error('TOKEN_EXPIRED_401');
      }
      const headers = new Headers(options.headers || {});
      headers.set('Authorization', 'Bearer ' + authState.accessToken);
      const res = await fetch(url, { ...options, headers });
      return handleHttpStatus(res);
    }

    function loadGisScript() {
      if (authState.gisLoaded || (window.google && window.google.accounts && window.google.accounts.oauth2)) {
        authState.gisLoaded = true;
        return Promise.resolve(true);
      }
      return new Promise((resolve) => {
        const s = document.createElement('script');
        s.src = 'https://accounts.google.com/gsi/client';
        s.async = true;
        s.defer = true;
        s.onload = () => { authState.gisLoaded = true; resolve(true); };
        s.onerror = () => resolve(false);
        document.head.appendChild(s);
      });
    }

    async function signIn(clientId) {
      const cid = (clientId || getConfiguredClientId()).trim();
      if (!cid) {
        openSyncSettingsModal();
        return false;
      }
      if (!navigator.onLine) {
        showToast('Đang ngoại tuyến. Ứng dụng tiếp tục lưu an toàn vào thiết bị.');
        return false;
      }
      const loaded = await loadGisScript();
      if (!loaded || !(window.google && window.google.accounts && window.google.accounts.oauth2)) {
        showToast('Không thể tải Google Sign-In. Hãy kiểm tra mạng hoặc thử lại khi chạy trên tên miền HTTPS.');
        return false;
      }
      return new Promise((resolve) => {
        authState.tokenClient = window.google.accounts.oauth2.initTokenClient({
          client_id: cid,
          scope: GOOGLE_DRIVE_SCOPES,
          callback: async (resp) => {
            if (resp.error || !resp.access_token) {
              try { localStorage.removeItem(USER_HINT_STORAGE_KEY); } catch (_) {}
              showToast('Đăng nhập Google chưa hoàn tất. Bấm lại để chọn tài khoản.');
              resolve(false);
              return;
            }
            authState.accessToken = resp.access_token;
            authState.tokenExpiresAt = Date.now() + (Number(resp.expires_in) || 3500) * 1000;
            authState.sessionExpired = false;
            await fetchUserProfile();
            persistAuthSession();
            try { if (authBroadcast) authBroadcast.postMessage({ type: 'RES_AUTH', accessToken: authState.accessToken, tokenExpiresAt: authState.tokenExpiresAt, user: authState.user }); } catch (_) {}
            updateAuthUI();
            showToast('Đã kết nối Google Drive (quyền tối thiểu drive.file)');
            await syncSettingsFromDrive();
            await refreshProjectsFromDrive({ silent: true });
            try { await onGoogleSignedIn(); } catch (_) {}
            if (hasProjectContent()) {
              await flushDriveSave();
            } else {
              updateSavePill();
            }
            resolve(true);
          },
          error_callback: (err) => {
            const msg = (err && err.type === 'popup_failed_to_open')
              ? 'Trình duyệt đang chặn cửa sổ đăng nhập. Hãy cho phép popup hoặc mở trực tiếp trang web của ứng dụng.'
              : 'Cửa sổ đăng nhập Google đã đóng.';
            showToast(msg);
            resolve(false);
          },
        });
        const hint = getSavedUserHint();
        const reqOpts = { prompt: (authState.user || hint) ? '' : 'consent' };
        if (hint && hint.email) reqOpts.hint = hint.email;
        authState.tokenClient.requestAccessToken(reqOpts);
      });
    }

    async function fetchUserProfile() {
      try {
        const res = await driveFetch('https://www.googleapis.com/oauth2/v3/userinfo');
        const info = await res.json();
        authState.user = {
          name: info.name || info.email || 'Người dùng Google',
          email: info.email || '',
          picture: info.picture || '',
        };
        // Email chỉ được tin cậy khi vừa được Google xác nhận qua access token (không lấy từ bộ nhớ trình duyệt)
        authState.emailVerified = !!info.email && info.email_verified !== false;
      } catch (_) {}
    }

    function signOut() {
      const tok = authState.accessToken;
      authState.accessToken = null;
      authState.user = null;
      authState.emailVerified = false;
      authState.driveFolderId = null;
      authState.settingsDriveFileId = null;
      authState.sessionExpired = false;
      try {
        sessionStorage.removeItem(SESSION_STORAGE_KEY);
        localStorage.removeItem(USER_HINT_STORAGE_KEY);
      } catch (_) {}
      try {
        if (tok && window.google && window.google.accounts && window.google.accounts.oauth2) {
          window.google.accounts.oauth2.revoke(tok, () => {});
        }
      } catch (_) {}
      try { if (authBroadcast) authBroadcast.postMessage({ type: 'SIGN_OUT' }); } catch (_) {}
      updateAuthUI();
      updateSavePill();
      showToast('Đã đăng xuất Google. Bài vẽ vẫn được lưu cục bộ trên máy.');
    }

    async function ensureAppFolder() {
      if (authState.driveFolderId) return authState.driveFolderId;
      const q = encodeURIComponent(`(name='${DRIVE_FOLDER_NAME}' or name='InverTeX' or name='inverTeX' or name='Olympiad DGS') and mimeType='application/vnd.google-apps.folder' and trashed=false`);
      const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&fields=files(id,name)`);
      const data = await res.json();
      if (data.files && data.files.length > 0) {
        authState.driveFolderId = data.files[0].id;
        return authState.driveFolderId;
      }
      const createRes = await driveFetch('https://www.googleapis.com/drive/v3/files?fields=id', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: DRIVE_FOLDER_NAME,
          mimeType: 'application/vnd.google-apps.folder',
        }),
      });
      const created = await createRes.json();
      authState.driveFolderId = created.id;
      return authState.driveFolderId;
    }

    function buildMultipartBody(metadata, contentObj, boundary) {
      return (
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(metadata)}\r\n` +
        `--${boundary}\r\n` +
        `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
        `${JSON.stringify(contentObj)}\r\n` +
        `--${boundary}--`
      );
    }

    async function uploadProject(proj) {
      const folderId = await ensureAppFolder();
      const boundary = 'olympiad_dgs_' + Date.now();
      const safeName = (proj.title || 'BaiToan').replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) + '.olympiad.json';
      const metadata = {
        name: safeName,
        mimeType: 'application/json',
        appProperties: { olympiadDgs: '1', projectId: proj.id },
      };
      if (!proj.driveFileId) metadata.parents = [folderId];

      const url = proj.driveFileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(proj.driveFileId)}?uploadType=multipart&fields=id,modifiedTime`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime';

      const res = await driveFetch(url, {
        method: proj.driveFileId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: buildMultipartBody(metadata, proj, boundary),
      });
      const out = await res.json();
      return out.id || proj.driveFileId;
    }

    async function listDriveProjects() {
      const folderId = await ensureAppFolder();
      const q = encodeURIComponent(`'${folderId}' in parents and trashed=false and mimeType='application/json'`);
      const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=drive&pageSize=100&orderBy=modifiedTime desc&fields=files(id,name,modifiedTime,appProperties)`);
      const data = await res.json();
      return data.files || [];
    }

    async function downloadProject(driveFileId) {
      const res = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media`);
      return res.json();
    }

    async function deleteDriveFile(driveFileId) {
      if (!driveFileId || !authState.accessToken) return;
      await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(driveFileId)}`, { method: 'DELETE' });
    }

    async function syncSettingsFromDrive() {
      try {
        const q = encodeURIComponent(`name='settings.json' and trashed=false`);
        const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=appDataFolder&fields=files(id,modifiedTime)`);
        const data = await res.json();
        if (data.files && data.files.length > 0) {
          authState.settingsDriveFileId = data.files[0].id;
          const dl = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(authState.settingsDriveFileId)}?alt=media`);
          const remoteSettings = await dl.json();
          applyUserSettings(remoteSettings);
        } else {
          await saveSettingsToDrive(collectUserSettings());
        }
      } catch (_) {}
    }

    async function saveSettingsToDrive(settingsObj) {
      if (!authState.accessToken) return;
      const boundary = 'olympiad_cfg_' + Date.now();
      const metadata = authState.settingsDriveFileId
        ? { name: 'settings.json', mimeType: 'application/json' }
        : { name: 'settings.json', mimeType: 'application/json', parents: ['appDataFolder'] };
      const url = authState.settingsDriveFileId
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(authState.settingsDriveFileId)}?uploadType=multipart&fields=id`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id';
      const res = await driveFetch(url, {
        method: authState.settingsDriveFileId ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: buildMultipartBody(metadata, settingsObj, boundary),
      });
      const out = await res.json();
      if (out.id) authState.settingsDriveFileId = out.id;
    }

    // --- v15.4: sao lưu toàn bộ tài khoản (dự án + cài đặt) vào Drive appData ---
    async function findAppDataFileId(name) {
      const q = encodeURIComponent(`name='${name}' and trashed=false`);
      const res = await driveFetch(`https://www.googleapis.com/drive/v3/files?q=${q}&spaces=appDataFolder&fields=files(id,modifiedTime)`);
      const data = await res.json();
      return (data.files && data.files[0]) || null;
    }

    async function saveBackupToDrive(bundle) {
      if (!authState.accessToken) throw new Error('NO_TOKEN');
      const existing = await findAppDataFileId('backup.json');
      const boundary = 'olympiad_bak_' + Date.now();
      const metadata = existing
        ? { name: 'backup.json', mimeType: 'application/json' }
        : { name: 'backup.json', mimeType: 'application/json', parents: ['appDataFolder'] };
      const url = existing
        ? `https://www.googleapis.com/upload/drive/v3/files/${encodeURIComponent(existing.id)}?uploadType=multipart&fields=id,modifiedTime`
        : 'https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart&fields=id,modifiedTime';
      const res = await driveFetch(url, {
        method: existing ? 'PATCH' : 'POST',
        headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
        body: buildMultipartBody(metadata, bundle, boundary),
      });
      return res.json();
    }

    async function loadBackupFromDrive() {
      if (!authState.accessToken) throw new Error('NO_TOKEN');
      const existing = await findAppDataFileId('backup.json');
      if (!existing) return null;
      const dl = await driveFetch(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(existing.id)}?alt=media`);
      return { bundle: await dl.json(), modifiedTime: existing.modifiedTime };
    }

    return {
      signIn,
      signOut,
      saveBackupToDrive,
      loadBackupFromDrive,
      uploadProject,
      listDriveProjects,
      downloadProject,
      deleteDriveFile,
      syncSettingsFromDrive,
      saveSettingsToDrive,
      buildMultipartBody,
    };
  })();
}

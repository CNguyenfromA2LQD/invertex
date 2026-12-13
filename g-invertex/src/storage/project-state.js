// =========================================================================
// 9. v9: LOCAL-FIRST STORAGE (IndexedDB), GOOGLE ACCOUNT & DRIVE AUTO-SYNC
// =========================================================================
export const CLIENT_ID_STORAGE_KEY = 'olympiad_dgs_google_client_id';
export const ACTIVE_PROJ_STORAGE_KEY = 'olympiad_dgs_active_project_id';
export const LOCAL_DEBOUNCE_MS = 800;
export const DRIVE_DEBOUNCE_MS = 12000;

export let projectState;

export const SESSION_STORAGE_KEY = 'olympiad_dgs_auth_session';
export const USER_HINT_STORAGE_KEY = 'olympiad_dgs_user_hint';

export const authState = {
  accessToken: null, // Session-scoped in RAM + sessionStorage (never in localStorage)
  tokenExpiresAt: 0,
  user: null,
  tokenClient: null,
  gisLoaded: false,
  driveFolderId: null,
  settingsDriveFileId: null,
  sessionExpired: false,
  emailVerified: false,
};

export function persistAuthSession() {
  try {
    if (authState.accessToken && authState.tokenExpiresAt > Date.now()) {
      sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify({
        accessToken: authState.accessToken,
        tokenExpiresAt: authState.tokenExpiresAt,
        user: authState.user,
      }));
    } else {
      sessionStorage.removeItem(SESSION_STORAGE_KEY);
    }
    if (authState.user && authState.user.email) {
      localStorage.setItem(USER_HINT_STORAGE_KEY, JSON.stringify({
        email: authState.user.email,
        name: authState.user.name || '',
      }));
    }
  } catch (_) {}
}

export function restoreAuthSession() {
  try {
    const raw = sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return false;
    const parsed = JSON.parse(raw);
    if (parsed && parsed.accessToken && parsed.tokenExpiresAt > Date.now() + 60000) {
      authState.accessToken = parsed.accessToken;
      authState.tokenExpiresAt = parsed.tokenExpiresAt;
      authState.user = parsed.user || null;
      authState.sessionExpired = false;
      return true;
    }
    sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch (_) {}
  return false;
}

export function getSavedUserHint() {
  try {
    const raw = localStorage.getItem(USER_HINT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  projectState = {
    currentId: null,
    currentTitle: 'Bài toán chưa đặt tên',
    createdAt: Date.now(),
    updatedAt: Date.now(),
    driveFileId: null,
    dirtyLocal: false,
    dirtyDrive: false,
    sceneDirtyThumb: false,
    lastThumb: '',
    isHydrating: false,
    localTimer: null,
    driveTimer: null,
    settingsTimer: null,
    projectsCache: [],
  };
}

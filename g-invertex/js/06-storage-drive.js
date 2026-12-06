'use strict';

// =========================================================================
// 9. v9: LOCAL-FIRST STORAGE (IndexedDB), GOOGLE ACCOUNT & DRIVE AUTO-SYNC
// =========================================================================
const CLIENT_ID_STORAGE_KEY = 'olympiad_dgs_google_client_id';
const ACTIVE_PROJ_STORAGE_KEY = 'olympiad_dgs_active_project_id';
const LOCAL_DEBOUNCE_MS = 800;
const DRIVE_DEBOUNCE_MS = 12000;

const projectState = {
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

const SESSION_STORAGE_KEY = 'olympiad_dgs_auth_session';
const USER_HINT_STORAGE_KEY = 'olympiad_dgs_user_hint';

const authState = {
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

function persistAuthSession() {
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

function restoreAuthSession() {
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

function getSavedUserHint() {
  try {
    const raw = localStorage.getItem(USER_HINT_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_) {
    return null;
  }
}

// --- 9.1 IndexedDB wrapper with safe in-memory fallback ---
const LocalProjectDB = (() => {
  const DB_NAME = 'OlympiadDGS_DB';
  const STORE = 'projects';
  const memFallback = new Map();
  let dbPromise = null;

  function open() {
    if (dbPromise) return dbPromise;
    dbPromise = new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') { resolve(null); return; }
        const req = indexedDB.open(DB_NAME, 1);
        req.onupgradeneeded = (e) => {
          const db = e.target.result;
          if (!db.objectStoreNames.contains(STORE)) {
            db.createObjectStore(STORE, { keyPath: 'id' });
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
      } catch (_) {
        resolve(null);
      }
    });
    return dbPromise;
  }

  async function getAll() {
    const db = await open();
    if (!db) return Array.from(memFallback.values()).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).getAll();
        req.onsuccess = () => resolve((req.result || []).sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0)));
        req.onerror = () => resolve(Array.from(memFallback.values()));
      } catch (_) {
        resolve(Array.from(memFallback.values()));
      }
    });
  }

  async function get(id) {
    if (!id) return null;
    const db = await open();
    if (!db) return memFallback.get(id) || null;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readonly');
        const req = tx.objectStore(STORE).get(id);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(memFallback.get(id) || null);
      } catch (_) {
        resolve(memFallback.get(id) || null);
      }
    });
  }

  async function put(record) {
    if (!record || !record.id) return;
    memFallback.set(record.id, record);
    const db = await open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).put(record);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    });
  }

  async function remove(id) {
    memFallback.delete(id);
    const db = await open();
    if (!db) return;
    return new Promise((resolve) => {
      try {
        const tx = db.transaction(STORE, 'readwrite');
        tx.objectStore(STORE).delete(id);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch (_) {
        resolve();
      }
    });
  }

  return { open, getAll, get, put, remove };
})();

function generateProjectId() {
  return 'proj_' + Date.now() + '_' + Math.random().toString(36).slice(2, 6);
}

function getConfiguredClientId() {
  if (DEFAULT_GOOGLE_CLIENT_ID && DEFAULT_GOOGLE_CLIENT_ID.trim()) {
    return DEFAULT_GOOGLE_CLIENT_ID.trim();
  }
  try {
    const saved = localStorage.getItem(CLIENT_ID_STORAGE_KEY);
    return saved ? saved.trim() : '';
  } catch (_) {
    return '';
  }
}

// --- 9.2 Clean Serialization & AST Rehydration (Zero eval()) ---
function serializeSceneClean() {
  const snap = engine.snapshot();
  const cleanData = snap.data.map((item) => {
    const params = item.params ? JSON.parse(JSON.stringify(item.params)) : {};
    // Keep raw expressions, omit redundant AST trees to keep JSON compact
    if (item.type === 'inversion_expr' || item.type === 'sym_inversion_expr') {
      if (params.exprRaw) delete params.ast;
    } else if (item.type === 'homothety_expr') {
      if (params.kRaw) delete params.kAst;
    } else if (item.type === 'spiral_expr') {
      if (params.kRaw) delete params.kAst;
      if (params.angRaw) delete params.angAst;
    } else if (item.type === 'rotate_point_expr' || item.type === 'rotate_shape_expr') {
      if (params.angRaw) delete params.angAst;
    } else if (item.type === 'circle_radius_expr') {
      if (params.rRaw) delete params.rAst;
    }
    return {
      id: item.id,
      label: item.label,
      type: item.type,
      deps: item.deps,
      params,
      style: item.style,
    };
  });
  return {
    data: cleanData,
    nextId: snap.nextId,
    labelCounters: snap.labelCounters,
  };
}

function rehydrateSceneSnapshot(sceneSnap) {
  if (!sceneSnap || !Array.isArray(sceneSnap.data)) return null;
  const pointLabelMap = sceneSnap.data
    .filter((item) => item.label)
    .map((item) => ({ label: item.label, id: item.id }))
    .sort((a, b) => b.label.length - a.label.length);
  const rebuiltData = sceneSnap.data.map((item) => {
    const params = item.params ? JSON.parse(JSON.stringify(item.params)) : {};
    try {
      if ((item.type === 'inversion_expr' || item.type === 'sym_inversion_expr') && !params.ast && params.exprRaw) {
        const parsed = parsePowerExpression(params.exprRaw, pointLabelMap);
        if (parsed && parsed.ok) params.ast = parsed.ast;
      } else if (item.type === 'homothety_expr' && !params.kAst && params.kRaw) {
        const parsed = parsePowerExpression(params.kRaw, pointLabelMap);
        if (parsed && parsed.ok) params.kAst = parsed.ast;
      } else if (item.type === 'spiral_expr') {
        if (!params.kAst && params.kRaw) {
          const pk = parsePowerExpression(params.kRaw, pointLabelMap);
          if (pk && pk.ok) params.kAst = pk.ast;
        }
        if (!params.angAst && params.angRaw) {
          const pa = parseAngleExpression(params.angRaw, pointLabelMap);
          if (pa && pa.ok) params.angAst = pa.ast;
        }
      } else if ((item.type === 'rotate_point_expr' || item.type === 'rotate_shape_expr') && !params.angAst && params.angRaw) {
        const pa = parseAngleExpression(params.angRaw, pointLabelMap);
        if (pa && pa.ok) params.angAst = pa.ast;
      } else if (item.type === 'circle_radius_expr' && !params.rAst && params.rRaw) {
        const pr = parsePowerExpression(params.rRaw, pointLabelMap);
        if (pr && pr.ok) params.rAst = pr.ast;
      }
    } catch (_) {}
    return { ...item, params };
  });
  return {
    data: rebuiltData,
    nextId: sceneSnap.nextId || (rebuiltData.length + 1),
    labelCounters: sceneSnap.labelCounters || {},
  };
}

function captureCanvasThumbnail() {
  try {
    if (!canvas || !canvas.width || !canvas.height || engine.order.length === 0) return '';
    const off = document.createElement('canvas');
    off.width = 240;
    off.height = 150;
    const octx = off.getContext('2d');
    octx.fillStyle = '#fcfaf5';
    octx.fillRect(0, 0, off.width, off.height);
    const scale = Math.min(off.width / canvas.width, off.height / canvas.height);
    const dw = canvas.width * scale;
    const dh = canvas.height * scale;
    octx.drawImage(canvas, (off.width - dw) / 2, (off.height - dh) / 2, dw, dh);
    let dataUrl = '';
    try { dataUrl = off.toDataURL('image/webp', 0.65); } catch (_) {}
    if (!dataUrl || !dataUrl.startsWith('data:image/webp')) {
      dataUrl = off.toDataURL('image/jpeg', 0.65);
    }
    return dataUrl;
  } catch (_) {
    return '';
  }
}

function buildCurrentProjectPayload() {
  if (projectState.sceneDirtyThumb || !projectState.lastThumb) {
    projectState.lastThumb = captureCanvasThumbnail();
    projectState.sceneDirtyThumb = false;
  }
  const latexTitleEl = document.getElementById('latexTitleInput');
  const latexEditorEl = document.getElementById('latexEditor');
  const latexLayoutEl = document.getElementById('latexLayoutSelect');
  const latexScaleEl = document.getElementById('latexFigScale');
  return {
    format: 'olympiad-dgs-project',
    schemaVersion: 1,
    id: projectState.currentId || (projectState.currentId = generateProjectId()),
    title: (projectState.currentTitle || 'Bài toán chưa đặt tên').trim() || 'Bài toán chưa đặt tên',
    createdAt: projectState.createdAt || Date.now(),
    updatedAt: projectState.updatedAt || Date.now(),
    driveFileId: projectState.driveFileId || null,
    dirtyDrive: !!projectState.dirtyDrive,
    thumbnail: projectState.lastThumb || '',
    camera: { cx: camera.cx, cy: camera.cy, scale: camera.scale },
    scene: serializeSceneClean(),
    latex: {
      title: latexTitleEl ? latexTitleEl.value : '',
      content: latexEditorEl ? latexEditorEl.value : '',
      layout: latexLayoutEl ? latexLayoutEl.value : 'right',
      figScale: latexScaleEl ? Number(latexScaleEl.value) || 42 : 42,
    },
    comparisons: JSON.parse(JSON.stringify(compareList || [])),
    annotations: JSON.parse(JSON.stringify(canvasAnnotations || { inkStrokes: [], images: [], texts: [] })),
    oxy: uiState.oxy ? { ...uiState.oxy, show: !!uiState.showAxes } : null,
  };
}

function hydrateWorkspaceFromProject(proj) {
  if (!proj) return;
  projectState.isHydrating = true;
  try {
    projectState.currentId = proj.id || generateProjectId();
    projectState.currentTitle = proj.title || 'Bài toán chưa đặt tên';
    projectState.createdAt = proj.createdAt || Date.now();
    projectState.updatedAt = proj.updatedAt || Date.now();
    projectState.driveFileId = proj.driveFileId || null;
    projectState.dirtyLocal = false;
    projectState.dirtyDrive = !!proj.dirtyDrive;
    projectState.lastThumb = proj.thumbnail || '';
    projectState.sceneDirtyThumb = false;

    const titleInp = document.getElementById('projectTitleInput');
    if (titleInp) titleInp.value = projectState.currentTitle;
    try { localStorage.setItem(ACTIVE_PROJ_STORAGE_KEY, projectState.currentId); } catch (_) {}

    engine.undoStack.length = 0;
    engine.redoStack.length = 0;
    if (proj.scene && Array.isArray(proj.scene.data)) {
      const rebuilt = rehydrateSceneSnapshot(proj.scene);
      if (rebuilt) engine.restore(rebuilt);
    } else {
      engine.restore({ data: [], nextId: 1, labelCounters: { point: 0, line: 0, circle: 0 } });
    }
    if (proj.camera && Number.isFinite(proj.camera.scale)) {
      camera.cx = Number.isFinite(proj.camera.cx) ? proj.camera.cx : 0;
      camera.cy = Number.isFinite(proj.camera.cy) ? proj.camera.cy : 0;
      camera.scale = Math.min(4000, Math.max(2, proj.camera.scale));
    }
    if (proj.latex) {
      const lt = document.getElementById('latexTitleInput');
      const le = document.getElementById('latexEditor');
      const ll = document.getElementById('latexLayoutSelect');
      const ls = document.getElementById('latexFigScale');
      if (lt && typeof proj.latex.title === 'string') lt.value = proj.latex.title;
      if (le && typeof proj.latex.content === 'string') le.value = proj.latex.content;
      if (ll && proj.latex.layout) ll.value = proj.latex.layout;
      if (ls && Number.isFinite(Number(proj.latex.figScale))) ls.value = String(proj.latex.figScale);
      if (typeof renderStudioPreview === 'function') renderStudioPreview();
    }
    compareList = Array.isArray(proj.comparisons) ? JSON.parse(JSON.stringify(proj.comparisons)) : [];
    if (typeof renderComparePanel === 'function') renderComparePanel();
    canvasAnnotations = (proj.annotations && typeof proj.annotations === 'object') ? { inkStrokes: proj.annotations.inkStrokes || [], images: proj.annotations.images || [], texts: proj.annotations.texts || [] } : { inkStrokes: [], images: [], texts: [] };
    if (typeof renderCanvasOverlayCards === 'function') renderCanvasOverlayCards();
    uiState.oxy = proj.oxy && proj.oxy.originId ? { originId: proj.oxy.originId, dirId: proj.oxy.dirId, dirKind: proj.oxy.dirKind, unitMode: proj.oxy.unitMode } : null;
    if (proj.oxy && typeof proj.oxy.show === 'boolean') uiState.showAxes = proj.oxy.show;
    if (typeof syncOxyButtons === 'function') syncOxyButtons();
    uiState.selection = [];
    if (typeof closeStylePopover === 'function') closeStylePopover();
    syncUI();
    scheduler.requestRender();
  } finally {
    projectState.isHydrating = false;
  }
  updateSavePill();
}

function collectUserSettings() {
  return {
    toolboxConfig: typeof toolboxConfig !== 'undefined' ? toolboxConfig : null,
    sketchStyle: !!uiState.sketchStyle,
    draftingAnim: !!uiState.draftingAnim,
    orientationMode: typeof orientationMode !== 'undefined' ? orientationMode : 'auto',
    naturalTypeEnabled: typeof naturalTypeEnabled !== 'undefined' ? !!naturalTypeEnabled : true,
    targetFps: targetFps,
    renderFrameBudget: renderFrameBudget,
    customMacros: typeof customMacros !== 'undefined' ? customMacros : [],
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    customTheme: typeof customThemePrefs !== 'undefined' ? customThemePrefs : null,
    shortcuts: typeof shortcutMap !== 'undefined' ? { ...shortcutMap } : null,
    showProBadge: typeof getShowProBadgePref === 'function' ? getShowProBadgePref() : true,
    autoBackup: typeof getAutoBackupPref === 'function' ? getAutoBackupPref() : true,
    updatedAt: Date.now(),
  };
}

function applyUserSettings(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (cfg.toolboxConfig && typeof toolboxConfig !== 'undefined') {
    Object.assign(toolboxConfig, cfg.toolboxConfig);
    try { localStorage.setItem(TOOLBOX_STORAGE_KEY, JSON.stringify(toolboxConfig)); } catch (_) {}
    if (typeof applyToolboxConfig === 'function') applyToolboxConfig();
  }
  if (typeof cfg.sketchStyle === 'boolean') {
    uiState.sketchStyle = cfg.sketchStyle;
    const b = document.getElementById('btnSketchMode');
    if (b) {
      b.classList.toggle('active', uiState.sketchStyle);
      b.textContent = uiState.sketchStyle ? '✎ Nét thô' : '⎯ Nét mượt';
    }
    try { localStorage.setItem('olympiad_dgs_sketch_style', uiState.sketchStyle ? '1' : '0'); } catch (_) {}
  }
  if (typeof cfg.draftingAnim === 'boolean') {
    uiState.draftingAnim = cfg.draftingAnim;
    const b = document.getElementById('btnDraftingAnim');
    if (b) b.classList.toggle('active', uiState.draftingAnim);
    try { localStorage.setItem('olympiad_dgs_drafting_anim', uiState.draftingAnim ? '1' : '0'); } catch (_) {}
  }
  if (cfg.orientationMode && ['auto', 'landscape', 'portrait'].includes(cfg.orientationMode)) {
    const sel = document.getElementById('orientationSelect');
    if (sel) sel.value = cfg.orientationMode;
    if (typeof applyOrientationMode === 'function') applyOrientationMode(cfg.orientationMode);
  }
  if (Number.isFinite(Number(cfg.targetFps)) && typeof setTargetFps === 'function') {
    setTargetFps(Number(cfg.targetFps), false);
  }
  if (Number.isFinite(Number(cfg.renderFrameBudget)) && typeof setRenderFrameBudget === 'function') {
    setRenderFrameBudget(Number(cfg.renderFrameBudget), false);
  }
  if (Array.isArray(cfg.customMacros) && typeof loadCustomMacrosFromArray === 'function') {
    loadCustomMacrosFromArray(cfg.customMacros);
  }
  if ((cfg.theme === 'dark' || cfg.theme === 'light') && typeof applyThemeMode === 'function') {
    applyThemeMode(cfg.theme, false);
  }
  if (cfg.customTheme && typeof applyCustomThemePrefs === 'function') {
    applyCustomThemePrefs(cfg.customTheme, false);
  }
  if (typeof cfg.naturalTypeEnabled === 'boolean' && typeof naturalTypeEnabled !== 'undefined') {
    naturalTypeEnabled = cfg.naturalTypeEnabled;
    const b = document.getElementById('btnNaturalType');
    if (b) b.classList.toggle('active', naturalTypeEnabled);
    try { localStorage.setItem('olympiad_dgs_natural_type', naturalTypeEnabled ? '1' : '0'); } catch (_) {}
  }
  if (cfg.shortcuts && typeof applyShortcutConfig === 'function') applyShortcutConfig(cfg.shortcuts, true);
  if (typeof cfg.showProBadge === 'boolean' && typeof setShowProBadgePref === 'function') setShowProBadgePref(cfg.showProBadge, false);
  if (typeof cfg.autoBackup === 'boolean' && typeof setAutoBackupPref === 'function') setAutoBackupPref(cfg.autoBackup, false);
  scheduler.requestRender();
}

// --- 9.3 Save Status Pill & 2-Tier Auto-Save Scheduler ---
function setSavePill(dotClass, text) {
  const dot = document.getElementById('saveStatusDot');
  const lbl = document.getElementById('saveStatusText');
  if (dot) dot.className = 'save-dot ' + dotClass;
  if (lbl) lbl.textContent = text;
}

function updateSavePill() {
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

function markProjectDirty(source) {
  if (projectState.isHydrating) return;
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

async function flushLocalSave() {
  if (projectState.localTimer) { clearTimeout(projectState.localTimer); projectState.localTimer = null; }
  const payload = buildCurrentProjectPayload();
  await LocalProjectDB.put(payload);
  projectState.dirtyLocal = false;
  try { localStorage.setItem(ACTIVE_PROJ_STORAGE_KEY, payload.id); } catch (_) {}
  updateSavePill();
  return payload;
}

function scheduleSettingsSync() {
  if (!authState.accessToken || authState.sessionExpired) return;
  if (projectState.settingsTimer) clearTimeout(projectState.settingsTimer);
  projectState.settingsTimer = setTimeout(() => {
    GoogleDriveSync.saveSettingsToDrive(collectUserSettings()).catch(() => {});
  }, 2500);
}

// --- 9.4 Google Identity Services + Drive API v3 (Non-Sensitive Scopes Only) ---
const GoogleDriveSync = (() => {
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
          try { if (typeof onGoogleSignedIn === 'function') await onGoogleSignedIn(); } catch (_) {}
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

async function flushDriveSave() {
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

// --- 9.5 Conflict Detection & Resolution Modal ---
let pendingConflictResolver = null;
function promptConflictResolution(localProj, remoteProj) {
  return new Promise((resolve) => {
    pendingConflictResolver = resolve;
    document.getElementById('conflictProjTitle').textContent = remoteProj.title || localProj.title || 'Bài toán';
    document.getElementById('conflictLocalTime').textContent = formatTimeVi(localProj.updatedAt);
    document.getElementById('conflictRemoteTime').textContent = formatTimeVi(remoteProj.updatedAt);
    document.getElementById('conflictModal').classList.add('open');
  });
}

function finishConflictModal(choice) {
  document.getElementById('conflictModal').classList.remove('open');
  const fn = pendingConflictResolver;
  pendingConflictResolver = null;
  if (fn) fn(choice);
}

async function resolveAndOpenProject(localProj, remoteProj) {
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

// --- 9.6 In-Page Action Modal (Replaces prompt/confirm cleanly) ---
let pendingActionCb = null;
function openProjActionModal({ title, desc, showInput = false, defaultValue = '', confirmText = 'Xác nhận', danger = false }, onConfirm) {
  document.getElementById('projActionTitle').textContent = title;
  document.getElementById('projActionDesc').textContent = desc;
  const inp = document.getElementById('projActionInput');
  inp.style.display = showInput ? 'block' : 'none';
  inp.value = defaultValue;
  const btn = document.getElementById('btnConfirmProjAction');
  btn.textContent = confirmText;
  btn.style.background = danger ? '#b91c1c' : '';
  btn.style.borderColor = danger ? '#b91c1c' : '';
  pendingActionCb = onConfirm;
  document.getElementById('projActionModal').classList.add('open');
  if (showInput) setTimeout(() => { inp.focus(); inp.select(); }, 30);
}

function closeProjActionModal() {
  document.getElementById('projActionModal').classList.remove('open');
  pendingActionCb = null;
}

// --- 9.7 My Projects Modal & Auth UI ---
function formatTimeVi(ts) {
  if (!ts) return 'Vừa xong';
  try {
    return new Date(ts).toLocaleString('vi-VN', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit', year: 'numeric' });
  } catch (_) {
    return '';
  }
}

function updateAuthUI() {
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
    if (typeof updateRoleBadgeUI === 'function') updateRoleBadgeUI();
  } else {
    signInBtn.style.display = 'inline-flex';
    avatarBtn.style.display = 'none';
    document.getElementById('userDropdown').classList.remove('open');
    storageBadge.className = 'loc-badge local';
    storageBadge.textContent = authState.sessionExpired ? 'Hết phiên Google · Đang lưu máy' : 'Chế độ Cục bộ (IndexedDB)';
    refreshDriveBtn.style.display = 'none';
    if (typeof updateRoleBadgeUI === 'function') updateRoleBadgeUI();
  }
}

async function renderProjectsGrid() {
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
      ? `<img src="${p.thumbnail}" alt="" />`
      : '<div class="proj-thumb-empty"><span style="font-size:var(--fs-2xl);">△</span><span>Bảng trống / LaTeX</span></div>';
    const safeTitle = (p.title || 'Bài toán chưa đặt tên').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
    return `
      <div class="proj-card ${isActive ? 'active-proj' : ''}" data-proj-id="${p.id}">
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

async function openProjectsModal() {
  await flushLocalSave();
  document.getElementById('projectsModal').classList.add('open');
  await renderProjectsGrid();
}

function hasProjectContent() {
  const le = document.getElementById('latexEditor');
  const hasLatex = !!(le && le.value && le.value.trim().length > 0);
  return engine.order.length > 0 || hasLatex || !!projectState.driveFileId;
}

async function refreshProjectsFromDrive(opts = {}) {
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

async function createNewBlankProject() {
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

function downloadProjectJson(proj) {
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

function openSyncSettingsModal() {
  const inp = document.getElementById('googleClientIdInput');
  inp.value = getConfiguredClientId();
  document.getElementById('syncSettingsModal').classList.add('open');
}

// --- 9.8 Event Wiring for v9 Controls ---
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

// Flush pending local edits when switching tabs or leaving page
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && projectState.dirtyLocal) {
    flushLocalSave().catch(() => {});
  }
});
window.addEventListener('pagehide', () => {
  if (projectState.dirtyLocal) flushLocalSave().catch(() => {});
});

// Ctrl+S / Cmd+S immediate save shortcut
window.addEventListener('keydown', (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
    e.preventDefault();
    if (authState.accessToken && !authState.sessionExpired) {
      flushDriveSave().then((ok) => { if (ok) showToast('Đã lưu lên Google Drive (Ctrl+S)'); });
    } else {
      flushLocalSave().then(() => showToast('Đã lưu trên thiết bị (Ctrl+S)'));
    }
  }
});

// Expose clean internal test hook for Verification Agents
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


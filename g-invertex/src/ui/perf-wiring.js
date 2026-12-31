import { isPhone } from '../app/viewport.js';
import { renderToolIcons } from './icons.js';
import { onKey } from '../app/keyboard.js';
import { canvas, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';
import { drawGhostPreview } from '../render/renderer.js';
import { resolveCanvasColor } from '../render/axes.js';
import { deleteMultiSelected, finalizeCropDrag, finalizeMarqueeSelection, touchMagnifier, updateMarqueeSelectionSet } from '../render/overlays.js';
import { hitTest } from '../render/hit-snap.js';
import { applyToolboxConfig, loadToolboxConfig } from './toolbox.js';
import { getLocalXY, handleToolClick, setTool, showToast, updateHint } from '../tools/interaction.js';
import { loadPreset } from '../tools/presets.js';
import { buildSvgString } from '../export/exporters.js';
import { openStylePopover, resizeCanvas } from './controls.js';
import { applyOrientationMode, orientationMode } from './orientation.js';
import { ACTIVE_PROJ_STORAGE_KEY, SESSION_STORAGE_KEY, authState, getSavedUserHint, persistAuthSession, projectState, restoreAuthSession } from '../storage/project-state.js';
import { LocalProjectDB, generateProjectId, getConfiguredClientId } from '../storage/local-db.js';
import { hydrateWorkspaceFromProject } from '../storage/serialize.js';
import { updateSavePill } from '../storage/autosave.js';
import { GoogleDriveSync } from '../storage/google-drive.js';
import { refreshProjectsFromDrive, updateAuthUI } from '../storage/projects-ui.js';
import { FPS_STORAGE_KEY, FRAME_BUDGET_STORAGE_KEY, setRenderFrameBudget, setTargetFps } from './fps-touch.js';
import { classifyAngleComparison, classifyDistComparison, evalAngleRef, evalDistRef, renderComparePanel } from '../tools/compare.js';
import { buildRegularPolygonNodes, createCircleRadiusExpr, createDirectedAngleRay } from '../tools/expr-dialogs.js';
import { extractMacroDefinition, loadCustomMacros, replayMacroOnInputs } from '../tools/macros.js';
import { applyUiLayoutPrefs, loadUiLayoutPrefs, uiLayoutPrefs } from './layout-custom.js';
import { CUSTOM_THEME_KEY, applyCustomThemePrefs } from './theme-mod.js';
import { GHOST_MODE_KEY, bindPointToTarget, collectConnectedFreePoints, createRotateShapeNode, unbindPointProperty } from '../tools/rotate-bind.js';
import { drawEraserCursor, eraseInkAt, renderCanvasOverlayCards } from '../annotations/overlay-cards.js';
import { loadRolesRegistry, openOnboardingTour, resolveUserRole, updateRoleBadgeUI } from '../account/roles.js';
import { THEME_STORAGE_KEY, applyThemeMode, hitTestInkStroke } from './dark-mode.js';
import { finalizeLocusSelection } from '../tools/locus.js';

// --- 10.4 v11 Wiring: Perf Sliders, Cancel Step, Double-Click Rename, Spacebar Pan ---

// Phase 1 Mục 4: Cross-tab Auth Session Sharing via BroadcastChannel (zero localStorage token leak!)
export let authBroadcast = null;

// Double-click in move mode -> quick rename

// Spacebar Pan from any tool (Figma/GeoGebra style)
export let spacePanHeld = false;

// Expose v10/v11 hooks for Verification Agents

export async function initApp() {
  try {
    if (localStorage.getItem('olympiad_dgs_drafting_anim') === '1') {
      uiState.draftingAnim = true;
      document.getElementById('btnDraftingAnim').classList.add('active');
    }
    if (localStorage.getItem('olympiad_dgs_sketch_style') === '0') {
      uiState.sketchStyle = false;
      const sb = document.getElementById('btnSketchMode');
      if (sb) sb.classList.remove('active');
    }
    const savedFps = Number(localStorage.getItem(FPS_STORAGE_KEY));
    if (Number.isFinite(savedFps) && savedFps >= 10) setTargetFps(savedFps, false);
    const savedBudget = Number(localStorage.getItem(FRAME_BUDGET_STORAGE_KEY));
    if (Number.isFinite(savedBudget) && savedBudget >= 1) setRenderFrameBudget(savedBudget, false);
    if (localStorage.getItem('olympiad_dgs_natural_type') === '0') {
      state.naturalTypeEnabled = false;
      const nb = document.getElementById('btnNaturalType');
      if (nb) nb.classList.remove('active');
    }
  } catch (_) {}
  renderToolIcons();
  loadToolboxConfig();
  loadCustomMacros();
  applyToolboxConfig();
  loadUiLayoutPrefs();
  try { const st = localStorage.getItem(THEME_STORAGE_KEY); if (st === 'dark' || st === 'light') applyThemeMode(st, false); } catch (_) {}
  try { const ct = localStorage.getItem(CUSTOM_THEME_KEY); if (ct) applyCustomThemePrefs(JSON.parse(ct), false); } catch (_) {}
  try { const gm = localStorage.getItem(GHOST_MODE_KEY); if (gm && ['full','light','off'].includes(gm)) { state.ghostPreviewMode = gm; document.getElementById('ghostModeSelect').value = gm; } } catch (_) {}
  try { localStorage.removeItem('ginvertex_role_badge'); } catch (_) {} // xóa cờ ADMIN/PRO tự bật của phiên bản cũ
  updateRoleBadgeUI();
  loadRolesRegistry();
  try {
    const savedOri = localStorage.getItem('olympiad_dgs_orientation');
    if (savedOri && ['auto', 'landscape', 'portrait'].includes(savedOri)) {
      document.getElementById('orientationSelect').value = savedOri;
      applyOrientationMode(savedOri);
    }
  } catch (_) {}
  document.getElementById('sidebar').classList.toggle('collapsed', isPhone() || !uiLayoutPrefs.panelOpen);
  resizeCanvas();
  const hadSession = restoreAuthSession();
  updateAuthUI();
  if (hadSession) {
    GoogleDriveSync.syncSettingsFromDrive().catch(() => {});
    refreshProjectsFromDrive({ silent: true }).catch(() => {});
  } else {
    try { if (authBroadcast) authBroadcast.postMessage({ type: 'REQ_AUTH' }); } catch (_) {}
    const savedHint = getSavedUserHint();
    if (savedHint && savedHint.email && getConfiguredClientId()) {
      const signBtn = document.getElementById('btnGoogleAuth');
      if (signBtn) signBtn.title = `Kết nối lại nhanh (${savedHint.email})`;
    }
  }

  // Restore last active local project if present; otherwise start blank
  let restored = false;
  try {
    const lastId = localStorage.getItem(ACTIVE_PROJ_STORAGE_KEY);
    if (lastId) {
      const existing = await LocalProjectDB.get(lastId);
      if (existing) {
        hydrateWorkspaceFromProject(existing);
        restored = true;
      }
    }
  } catch (_) {}
  if (!restored) {
    projectState.isHydrating = true;
    projectState.currentId = generateProjectId();
    projectState.currentTitle = 'Bài toán chưa đặt tên';
    projectState.createdAt = Date.now();
    projectState.updatedAt = Date.now();
    loadPreset('blank');
    document.getElementById('presetSelect').value = 'blank';
    projectState.isHydrating = false;
    updateSavePill();
  }
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('btnPerfSliders').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('perfPopover').classList.toggle('open');
  });
  document.getElementById('btnClosePerfPopover').addEventListener('click', () => {
    document.getElementById('perfPopover').classList.remove('open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#perfPopover') && !e.target.closest('#btnPerfSliders')) {
      document.getElementById('perfPopover').classList.remove('open');
    }
  });
  document.getElementById('fpsSlider').addEventListener('input', (e) => {
    setTargetFps(Number(e.target.value), true);
  });
  document.getElementById('frameBudgetSlider').addEventListener('input', (e) => {
    setRenderFrameBudget(Number(e.target.value), true);
  });
  document.getElementById('btnResetPerf').addEventListener('click', () => {
    setTargetFps(30, true);
    setRenderFrameBudget(4, true);
    showToast('Đã khôi phục mặc định: 30 FPS · Mức 4');
  });
  document.getElementById('btnBulkDelete').addEventListener('click', deleteMultiSelected);
  try {
    if (typeof BroadcastChannel !== 'undefined') {
      authBroadcast = new BroadcastChannel('olympiad_dgs_auth_sync_v1');
      authBroadcast.onmessage = (ev) => {
        const msg = ev.data || {};
        if (msg.type === 'REQ_AUTH' && authState.accessToken && authState.tokenExpiresAt > Date.now() + 60000) {
          authBroadcast.postMessage({
            type: 'RES_AUTH',
            accessToken: authState.accessToken,
            tokenExpiresAt: authState.tokenExpiresAt,
            user: authState.user,
          });
        } else if (msg.type === 'RES_AUTH' && !authState.accessToken && msg.accessToken && msg.tokenExpiresAt > Date.now() + 60000) {
          authState.accessToken = msg.accessToken;
          authState.tokenExpiresAt = msg.tokenExpiresAt;
          authState.user = msg.user || null;
          authState.sessionExpired = false;
          persistAuthSession();
          updateAuthUI();
          updateSavePill();
        } else if (msg.type === 'SIGN_OUT' && authState.accessToken) {
          authState.accessToken = null;
          authState.user = null;
          try { sessionStorage.removeItem(SESSION_STORAGE_KEY); } catch (_) {}
          updateAuthUI();
          updateSavePill();
        }
      };
    }
  } catch (_) {}
  document.getElementById('btnCancelStep').addEventListener('click', () => {
    uiState.selection = [];
    state.comparePickBuf = { kind: null, first: null, pts: [] };
    updateHint();
    scheduler.requestRender();
    showToast('Đã hủy bước đang chọn');
  });
  canvas.addEventListener('dblclick', (e) => {
    if (uiState.tool !== 'move') return;
    const pos = getLocalXY(e);
    const hit = hitTest(pos.x, pos.y);
    if (hit) {
      openStylePopover(hit, pos.x, pos.y);
      const inp = document.getElementById('popNameInput');
      if (inp) setTimeout(() => { inp.focus(); inp.select(); }, 20);
    }
  });
  onKey('perf-wiring#1', (e) => {
    if (e.code === 'Space' && !spacePanHeld && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
      e.preventDefault();
      spacePanHeld = true;
      canvas.style.cursor = 'grab';
    }
  });
  window.addEventListener('keyup', (e) => {
    if (e.code === 'Space' && spacePanHeld) {
      spacePanHeld = false;
      canvas.style.cursor = uiState.tool === 'move' ? 'grab' : 'crosshair';
    }
  });
  window.__olympiadDgsV10 = {
    setTargetFps,
    getTargetFps: () => state.targetFps,
    classifyDistComparison,
    classifyAngleComparison,
    evalDistRef,
    evalAngleRef,
    getCompareList: () => state.compareList,
    setCompareList: (arr) => { state.compareList = arr; renderComparePanel(); },
    engine,
    touchMagnifier,
    buildSvgString,
    setRenderFrameBudget,
    getRenderFrameBudget: () => state.renderFrameBudget,
    drawGhostPreview,
    handleToolClick,
    setTool,
    uiState,
    deleteMultiSelected,
    updateMarqueeSelectionSet,
    buildRegularPolygonNodes,
    createDirectedAngleRay,
    createCircleRadiusExpr,
    extractMacroDefinition,
    replayMacroOnInputs,
    uiLayoutPrefs,
    applyUiLayoutPrefs,
    applyThemeMode,
    resolveCanvasColor,
    applyCustomThemePrefs,
    createRotateShapeNode,
    collectConnectedFreePoints,
    bindPointToTarget,
    unbindPointProperty,
    getCanvasAnnotations: () => state.canvasAnnotations,
    renderCanvasOverlayCards,
    resolveUserRole,
    openOnboardingTour,
    finalizeLocusSelection,
    hitTestInkStroke,
    drawEraserCursor,
    eraseInkAt,
  };
  window.addEventListener('blur', () => {
    if (uiState.visDrag && uiState.visDrag.active) { uiState.visDrag.active = false; scheduler.requestRender(); }
    if (uiState.marquee && uiState.marquee.active) finalizeMarqueeSelection();
    if (uiState.cropMode && uiState.cropMode.dragging) finalizeCropDrag();
    uiState.isPanning = false;
    uiState.draggingId = null;
    uiState.activePointers.clear();
    uiState.pinchState = null;
  });
  window.addEventListener('resize', () => { applyOrientationMode(orientationMode); resizeCanvas(); });
  window.addEventListener('load', initApp);
  if (document.readyState === 'complete') initApp();
}

import { APP_VERSION } from '../core/config.js';
import { safeColor, sanitizeLabel } from '../app/dom.js';
import { camera, canvas, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';
import { parseAngleExpression, parsePowerExpression } from '../core/expr-parser.js';

import { TOOLBOX_STORAGE_KEY, applyToolboxConfig, toolboxConfig } from '../ui/toolbox.js';
import { syncUI } from '../tools/interaction.js';
import { closeStylePopover } from '../ui/controls.js';
import { applyOrientationMode, orientationMode } from '../ui/orientation.js';
import { renderStudioPreview } from '../studio/latex-studio.js';
import { ACTIVE_PROJ_STORAGE_KEY, projectState } from './project-state.js';
import { generateProjectId } from './local-db.js';
import { resetDocFingerprint, updateSavePill } from './autosave.js';
import { setRenderFrameBudget, setTargetFps } from '../ui/fps-touch.js';
import { renderComparePanel } from '../tools/compare.js';
import { customMacros, loadCustomMacrosFromArray } from '../tools/macros.js';
import { applyCustomThemePrefs, customThemePrefs, syncOxyButtons } from '../ui/theme-mod.js';
import { renderCanvasOverlayCards } from '../annotations/overlay-cards.js';
import { getShowProBadgePref, setShowProBadgePref } from '../account/roles.js';
import { applyThemeMode } from '../ui/dark-mode.js';
import { applyShortcutConfig, shortcutMap } from '../ui/shortcuts.js';
import { getAutoBackupPref, setAutoBackupPref } from '../account/backup.js';

// --- 9.2 Clean Serialization & AST Rehydration (Zero eval()) ---
export function serializeSceneClean() {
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

export function rehydrateSceneSnapshot(sceneSnap) {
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
    const style = { ...(item.style || {}) };
    if ('color' in style) style.color = safeColor(style.color);
    return { ...item, label: sanitizeLabel(item.label), style, params };
  });
  return {
    data: rebuiltData,
    nextId: sceneSnap.nextId || (rebuiltData.length + 1),
    labelCounters: sceneSnap.labelCounters || {},
  };
}

export function captureCanvasThumbnail() {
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

export function buildCurrentProjectPayload() {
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
    appVersion: APP_VERSION,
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
    comparisons: JSON.parse(JSON.stringify(state.compareList || [])),
    annotations: JSON.parse(JSON.stringify(state.canvasAnnotations || { inkStrokes: [], images: [], texts: [] })),
    oxy: uiState.oxy ? { ...uiState.oxy, show: !!uiState.showAxes } : null,
  };
}

export function hydrateWorkspaceFromProject(proj) {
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
      renderStudioPreview();
    }
    state.compareList = Array.isArray(proj.comparisons) ? JSON.parse(JSON.stringify(proj.comparisons)) : [];
    renderComparePanel();
    state.canvasAnnotations = (proj.annotations && typeof proj.annotations === 'object') ? { inkStrokes: proj.annotations.inkStrokes || [], images: proj.annotations.images || [], texts: proj.annotations.texts || [] } : { inkStrokes: [], images: [], texts: [] };
    renderCanvasOverlayCards();
    uiState.oxy = proj.oxy && proj.oxy.originId ? { originId: proj.oxy.originId, dirId: proj.oxy.dirId, dirKind: proj.oxy.dirKind, unitMode: proj.oxy.unitMode } : null;
    if (proj.oxy && typeof proj.oxy.show === 'boolean') uiState.showAxes = proj.oxy.show;
    syncOxyButtons();
    uiState.selection = [];
    closeStylePopover();
    syncUI();
    scheduler.requestRender();
  } finally {
    projectState.isHydrating = false;
    resetDocFingerprint();
  }
  updateSavePill();
}

export function collectUserSettings() {
  return {
    toolboxConfig: typeof toolboxConfig !== 'undefined' ? toolboxConfig : null,
    sketchStyle: !!uiState.sketchStyle,
    draftingAnim: !!uiState.draftingAnim,
    orientationMode: typeof orientationMode !== 'undefined' ? orientationMode : 'auto',
    naturalTypeEnabled: typeof state.naturalTypeEnabled !== 'undefined' ? !!state.naturalTypeEnabled : true,
    targetFps: state.targetFps,
    renderFrameBudget: state.renderFrameBudget,
    customMacros: typeof customMacros !== 'undefined' ? customMacros : [],
    theme: document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light',
    customTheme: typeof customThemePrefs !== 'undefined' ? customThemePrefs : null,
    shortcuts: typeof shortcutMap !== 'undefined' ? { ...shortcutMap } : null,
    showProBadge: getShowProBadgePref(),
    autoBackup: getAutoBackupPref(),
    updatedAt: Date.now(),
  };
}

export function applyUserSettings(cfg) {
  if (!cfg || typeof cfg !== 'object') return;
  if (cfg.toolboxConfig && typeof toolboxConfig !== 'undefined') {
    Object.assign(toolboxConfig, cfg.toolboxConfig);
    try { localStorage.setItem(TOOLBOX_STORAGE_KEY, JSON.stringify(toolboxConfig)); } catch (_) {}
    applyToolboxConfig();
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
    applyOrientationMode(cfg.orientationMode);
  }
  if (Number.isFinite(Number(cfg.targetFps))) {
    setTargetFps(Number(cfg.targetFps), false);
  }
  if (Number.isFinite(Number(cfg.renderFrameBudget))) {
    setRenderFrameBudget(Number(cfg.renderFrameBudget), false);
  }
  if (Array.isArray(cfg.customMacros)) {
    loadCustomMacrosFromArray(cfg.customMacros);
  }
  if ((cfg.theme === 'dark' || cfg.theme === 'light')) {
    applyThemeMode(cfg.theme, false);
  }
  if (cfg.customTheme) {
    applyCustomThemePrefs(cfg.customTheme, false);
  }
  if (typeof cfg.naturalTypeEnabled === 'boolean' && typeof state.naturalTypeEnabled !== 'undefined') {
    state.naturalTypeEnabled = cfg.naturalTypeEnabled;
    const b = document.getElementById('btnNaturalType');
    if (b) b.classList.toggle('active', state.naturalTypeEnabled);
    try { localStorage.setItem('olympiad_dgs_natural_type', state.naturalTypeEnabled ? '1' : '0'); } catch (_) {}
  }
  if (cfg.shortcuts) applyShortcutConfig(cfg.shortcuts, true);
  if (typeof cfg.showProBadge === 'boolean') setShowProBadgePref(cfg.showProBadge, false);
  if (typeof cfg.autoBackup === 'boolean') setAutoBackupPref(cfg.autoBackup, false);
  scheduler.requestRender();
}


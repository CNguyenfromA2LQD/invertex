import { onKey } from '../app/keyboard.js';
import { uiState } from '../app/ui-state.js';
import { onEvent } from '../app/events.js';

import { applyToolboxConfig, openCustomizeToolboxModal, renderPinnedQuickTools } from './toolbox.js';
import { setTool, showToast } from '../tools/interaction.js';
import { resizeCanvas } from './controls.js';
import { uiLayoutPrefs } from './layout-custom.js';

// === v15.1: PORTALED SETTINGS POPOVER & GEOGEBRA CLASSIC TOP TOOLBAR CONTROLLER ===

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  (function initV15GeoGebraUI() {
    const btnSettings = document.getElementById('btnSettingsMenu');
    const popSettings = document.getElementById('settingsPopover');
    const btnCloseSettings = document.getElementById('btnCloseSettingsPop');

    // Portal #settingsPopover to document.body so it never gets clipped or trapped under any z-index
    if (popSettings && popSettings.parentElement !== document.body) {
      document.body.appendChild(popSettings);
    }

    // Collect all GeoGebra categories and portal their dropdown menus to document.body
    const catEntries = [];
    document.querySelectorAll('.ggb-cat').forEach((cat) => {
      const catKey = cat.dataset.cat;
      const catBtn = cat.querySelector('.ggb-cat-btn');
      const menu = cat.querySelector('.ggb-cat-menu');
      if (!catBtn || !menu) return;
      // Disable draggable on tool buttons inside dropdown menus so clicks never get swallowed by drag
      menu.querySelectorAll('.tool-btn').forEach((tb) => tb.removeAttribute('draggable'));
      if (menu.parentElement !== document.body) {
        document.body.appendChild(menu);
      }
      const firstToolBtn = menu.querySelector('.tool-btn[data-tool]');
      if (firstToolBtn && !catBtn.dataset.activeTool) {
        catBtn.dataset.activeTool = firstToolBtn.dataset.tool;
      }
      catEntries.push({ catKey, cat, catBtn, menu });
    });

    function closeSettingsPop() {
      if (popSettings) popSettings.classList.remove('open');
      if (btnSettings) btnSettings.classList.remove('open');
    }
    function closeAllGgbMenus() {
      catEntries.forEach(({ menu }) => menu.classList.remove('open'));
    }

    if (btnSettings && popSettings) {
      btnSettings.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        closeAllGgbMenus();
        const willOpen = !popSettings.classList.contains('open');
        if (willOpen) {
          const r = btnSettings.getBoundingClientRect();
          popSettings.style.top = `${Math.max(8, r.bottom + 6)}px`;
          popSettings.style.right = `${Math.max(8, window.innerWidth - r.right)}px`;
        }
        popSettings.classList.toggle('open', willOpen);
        btnSettings.classList.toggle('open', willOpen);
      });
      if (btnCloseSettings) btnCloseSettings.addEventListener('click', closeSettingsPop);
      const autoCloseIds = [
        'btnMyProjects', 'btnObjects', 'btnCompareLive', 'btnThemeMod',
        'btnCustomizeTools', 'btnExportSvg', 'btnExportAsy', 'btnExportTikz',
        'btnOnboardingTour', 'btnHideTopbar'
      ];
      autoCloseIds.forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.addEventListener('click', () => setTimeout(closeSettingsPop, 0));
      });
    }

    const activeNameEl = document.getElementById('ggbActiveToolName');
    function syncGgbToolbarActive(toolId) {
      if (!toolId) return;
      catEntries.forEach(({ catBtn, menu }) => {
        const matchBtn = menu.querySelector(`.tool-btn[data-tool="${toolId}"]`);
        catBtn.classList.toggle('active', Boolean(matchBtn));
        if (matchBtn) {
          catBtn.dataset.activeTool = toolId;
          const icoSrc = matchBtn.querySelector('.tool-icon');
          const icoDst = catBtn.querySelector('.ggb-cat-ico');
          if (icoSrc && icoDst) icoDst.innerHTML = icoSrc.innerHTML;
          const lblText = matchBtn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || matchBtn.textContent.trim();
          catBtn.title = lblText;
          if (activeNameEl) activeNameEl.textContent = lblText;
        }
      });
    }

    function initCategoryDefaultIcons() {
      catEntries.forEach(({ catBtn, menu }) => {
        const firstTool = menu.querySelector('.tool-btn[data-tool]');
        if (firstTool) {
          const icoSrc = firstTool.querySelector('.tool-icon');
          const icoDst = catBtn.querySelector('.ggb-cat-ico');
          if (icoSrc && icoDst) icoDst.innerHTML = icoSrc.innerHTML;
        }
      });
      syncGgbToolbarActive((typeof uiState !== 'undefined' && uiState.tool) ? uiState.tool : 'move');
    }
    const btnQuickCust = document.getElementById('btnToolbarQuickCust');
    if (btnQuickCust) btnQuickCust.addEventListener('click', () => { openCustomizeToolboxModal(); });
    setTimeout(() => { initCategoryDefaultIcons(); applyToolboxConfig(); }, 50);
    window.addEventListener('load', () => setTimeout(initCategoryDefaultIcons, 60));

    // UI Layout Mode Switcher: 'ggb' (New GeoGebra Top Bar) vs 'classic_left' (Old Left Sidebar)
    const UI_MODE_STORAGE_KEY = 'invertex_ui_layout_mode';
    const appRootEl = document.getElementById('appRoot');
    const sidebarElV15 = document.getElementById('sidebar');
    const btnSwitchUi = document.getElementById('btnSwitchUiMode');
    let currentUiMode = 'ggb';

    function applyUiLayoutMode(mode, persist = true) {
      const isClassic = mode === 'classic_left';
      currentUiMode = isClassic ? 'classic_left' : 'ggb';
      closeAllGgbMenus();
      if (appRootEl) appRootEl.classList.toggle('ui-classic-left', isClassic);

      // Move category menus: inside .ggb-cat when Classic Left, portaled to document.body when GeoGebra Top
      catEntries.forEach(({ cat, menu }) => {
        if (isClassic) {
          menu.classList.remove('open');
          menu.style.left = '';
          menu.style.top = '';
          if (menu.parentElement !== cat) cat.appendChild(menu);
        } else {
          cat.classList.remove('classic-collapsed');
          if (menu.parentElement !== document.body) document.body.appendChild(menu);
        }
      });

      if (sidebarElV15) {
        if (!isClassic) {
          sidebarElV15.style.width = '';
          sidebarElV15.style.flexBasis = '';
        } else if (typeof uiLayoutPrefs !== 'undefined' && Number.isFinite(uiLayoutPrefs.sidebarWidth) && window.innerWidth > 780) {
          const w = `${Math.max(190, Math.min(380, uiLayoutPrefs.sidebarWidth))}px`;
          sidebarElV15.style.width = w;
          sidebarElV15.style.flexBasis = w;
        }
      }

      if (btnSwitchUi) {
        btnSwitchUi.textContent = isClassic ? '🧭 Giao diện: Cũ (Cột trái)' : '🧭 Giao diện: Mới (GeoGebra)';
      }
      if (persist) {
        try { localStorage.setItem(UI_MODE_STORAGE_KEY, currentUiMode); } catch (_) {}
      }
      setTimeout(resizeCanvas, 20);
    }

    if (btnSwitchUi) {
      btnSwitchUi.addEventListener('click', () => {
        applyUiLayoutMode(currentUiMode === 'ggb' ? 'classic_left' : 'ggb', true);
        {
          showToast(currentUiMode === 'classic_left' ? 'Đã chuyển sang giao diện Cũ (Cột trái)' : 'Đã chuyển sang giao diện Mới (GeoGebra ngang)');
        }
      });
    }
    try {
      const savedUiMode = localStorage.getItem(UI_MODE_STORAGE_KEY);
      if (savedUiMode === 'classic_left' || savedUiMode === 'ggb') {
        applyUiLayoutMode(savedUiMode, false);
      } else {
        applyUiLayoutMode('ggb', false);
      }
    } catch (_) {
      applyUiLayoutMode('ggb', false);
    }

    // GeoGebra Classic click behavior (top bar) OR collapsible group header (classic left)
    catEntries.forEach(({ cat, catBtn, menu }) => {
      catBtn.addEventListener('click', (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (currentUiMode === 'classic_left') {
          cat.classList.toggle('classic-collapsed');
          return;
        }
        closeSettingsPop();
        const isOpen = menu.classList.contains('open');
        closeAllGgbMenus();

        // Activate this category's active/last-used tool immediately like GeoGebra Classic
        const targetTool = catBtn.dataset.activeTool;
        if (targetTool && (typeof uiState === 'undefined' || uiState.tool !== targetTool)) {
          setTool(targetTool);
        }

        if (!isOpen) {
          const rect = catBtn.getBoundingClientRect();
          menu.classList.add('open');
          const menuW = menu.offsetWidth || 260;
          const left = Math.max(8, Math.min(rect.left, window.innerWidth - menuW - 8));
          const top = Math.min(rect.bottom + 6, window.innerHeight - 120);
          menu.style.left = `${left}px`;
          menu.style.top = `${top}px`;
        }
      });

      menu.addEventListener('click', (e) => {
        e.stopPropagation();
        const tBtn = e.target.closest('.tool-btn');
        if (!tBtn) return;
        const tid = tBtn.dataset.tool;
        if (tid) {
          setTool(tid);
          syncGgbToolbarActive(tid);
        }
        closeAllGgbMenus();
      });
    });

    // Đồng bộ thanh công cụ trên cùng mỗi khi đổi công cụ (Esc, phím tắt, dock di động…)
    onEvent('tool:changed', (t) => {
      syncGgbToolbarActive(t);
      renderPinnedQuickTools();
    });

    // Outside click & Escape closes all portaled popovers
    document.addEventListener('click', (e) => {
      if (popSettings && !popSettings.contains(e.target) && (!btnSettings || !btnSettings.contains(e.target))) {
        closeSettingsPop();
      }
      const clickedInsideGgb = catEntries.some(({ catBtn, menu }) => catBtn.contains(e.target) || menu.contains(e.target));
      if (!clickedInsideGgb) {
        closeAllGgbMenus();
      }
    });
    onKey('topbar-toolbar#1', (e) => {
      if (e.key === 'Escape') {
        closeSettingsPop();
        closeAllGgbMenus();
      }
    });
    window.addEventListener('resize', () => {
      closeAllGgbMenus();
      closeSettingsPop();
    });
  })();
}

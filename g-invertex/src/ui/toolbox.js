import { uiState } from '../app/ui-state.js';
import { setTool, showToast } from '../tools/interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 7. CUSTOMIZABLE TOOLBOX (COLLAPSE / HIDE GROUPS & TOOLS + LOCALSTORAGE)
// =========================================================================
export const TOOLBOX_STORAGE_KEY = 'olympiad_dgs_toolbox_v4';
export const CORE_LOCKED_TOOLS = new Set(['move', 'smart_sketch']);
export const GROUP_TITLES = {
  basic: 'Cử chỉ & Cơ bản',
  construct: 'Dựng hình cơ bản',
  transform: 'Biến hình Olympiad',
  triangle: 'Tam giác & Đường tròn',
  projective: 'Xạ ảnh & Cực – Đối cực',
};

export let toolboxConfig = {
  collapsedGroups: {},
  hiddenGroups: {},
  hiddenTools: {},
};

export function loadToolboxConfig() {
  try {
    const raw = localStorage.getItem(TOOLBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      toolboxConfig = {
        collapsedGroups: parsed.collapsedGroups || {},
        hiddenGroups: parsed.hiddenGroups || {},
        hiddenTools: parsed.hiddenTools || {},
      };
    }
  } catch (_) {}
}

export function saveToolboxConfig() {
  try {
    localStorage.setItem(TOOLBOX_STORAGE_KEY, JSON.stringify(toolboxConfig));
  } catch (_) {}
  scheduleSettingsSync();
}

export function getAllGgbCatMeta() {
  const cats = Array.from(document.querySelectorAll('#sidebar > .ggb-cat'));
  return cats.map((catEl) => {
    const key = catEl.dataset.cat;
    const title = catEl.dataset.catTitle || key;
    const menuEl = document.querySelector(`.ggb-cat-menu[data-cat-menu="${key}"]`);
    return { key, title, catEl, menuEl };
  });
}

export function renderPinnedQuickTools() {
  const slot = document.getElementById('ggbPinnedSlot');
  if (!slot) return;
  const pinned = Array.isArray(toolboxConfig.pinnedTools) ? toolboxConfig.pinnedTools : [];
  slot.innerHTML = '';
  pinned.forEach((tid) => {
    const srcBtn = document.querySelector(`.tool-btn[data-tool="${tid}"]`);
    if (!srcBtn) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ggb-pin-btn' + (typeof uiState !== 'undefined' && uiState.tool === tid ? ' active' : '');
    b.dataset.pinnedTool = tid;
    const ico = srcBtn.querySelector('.tool-icon');
    b.innerHTML = ico ? ico.innerHTML : '★';
    b.title = '⭐ ' + (srcBtn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || tid);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      setTool(tid);
      renderPinnedQuickTools();
    });
    slot.appendChild(b);
  });
}

export function applyToolboxConfig() {
  if (!toolboxConfig.hiddenGroups) toolboxConfig.hiddenGroups = {};
  if (!toolboxConfig.hiddenTools) toolboxConfig.hiddenTools = {};
  if (!toolboxConfig.collapsedGroups) toolboxConfig.collapsedGroups = {};
  if (!Array.isArray(toolboxConfig.pinnedTools)) toolboxConfig.pinnedTools = [];

  const sidebarEl = document.getElementById('sidebar');
  const pinnedSlot = document.getElementById('ggbPinnedSlot');

  // 1. Apply custom category order freely
  if (sidebarEl && Array.isArray(toolboxConfig.catOrder) && toolboxConfig.catOrder.length) {
    toolboxConfig.catOrder.forEach((key) => {
      const catEl = sidebarEl.querySelector(`:scope > .ggb-cat[data-cat="${key}"]`);
      if (catEl && pinnedSlot) {
        sidebarEl.insertBefore(catEl, pinnedSlot);
      }
    });
  }

  // 2. Apply category visibility & classic-mode collapse
  getAllGgbCatMeta().forEach(({ key, catEl }) => {
    const isHidden = key !== 'move' && Boolean(toolboxConfig.hiddenGroups[key]);
    catEl.classList.toggle('hidden-group', isHidden);
    if (toolboxConfig.collapsedGroups[key]) {
      catEl.classList.add('classic-collapsed');
    }
  });

  // 3. Apply individual tool visibility (only 'move' is locked so user never gets stuck)
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const t = btn.dataset.tool;
    const hidden = t !== 'move' && Boolean(toolboxConfig.hiddenTools[t]);
    btn.classList.toggle('hidden-tool', hidden);
  });

  // 4. Render pinned favorite tools on top bar
  renderPinnedQuickTools();
}

export function openCustomizeToolboxModal() {
  if (!toolboxConfig.hiddenGroups) toolboxConfig.hiddenGroups = {};
  if (!toolboxConfig.hiddenTools) toolboxConfig.hiddenTools = {};
  if (!Array.isArray(toolboxConfig.pinnedTools)) toolboxConfig.pinnedTools = [];

  const metas = getAllGgbCatMeta();
  const groupsHtml = metas.map(({ key, title, menuEl }, idx) => {
    const gChecked = !toolboxConfig.hiddenGroups[key] ? 'checked' : '';
    const toolsHtml = [];
    if (menuEl) {
      menuEl.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
        const t = btn.dataset.tool;
        const locked = t === 'move';
        const tChecked = (locked || !toolboxConfig.hiddenTools[t]) ? 'checked' : '';
        const isPinned = toolboxConfig.pinnedTools.includes(t);
        const labelText = btn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || btn.textContent.trim();
        toolsHtml.push(
          `<div class="cust-tool-row">
             <label class="cust-tool-lbl" style="flex:1;margin:0;">
               <input type="checkbox" data-cust-tool="${t}" ${tChecked} ${locked ? 'disabled' : ''} />
               <span>${labelText}</span>
             </label>
             <button type="button" class="cust-pin-toggle ${isPinned ? 'pinned' : ''}" data-pin-tool="${t}" title="${isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim lên thanh công cụ nhanh 1 chạm'}">★</button>
           </div>`
        );
      });
    }
    return (
      `<div class="cust-group" data-cust-cat-row="${key}">
         <div class="cust-group-bar">
           <label class="cust-group-head" style="margin:0;">
             <input type="checkbox" data-cust-group="${key}" ${gChecked} ${key === 'move' ? 'disabled' : ''} />
             <span>${title}</span>
           </label>
           <div class="cust-order-btns">
             <button type="button" class="mini-btn" data-cat-move="up:${key}" ${idx === 0 ? 'disabled' : ''} title="Đưa nhóm lên trước">↑</button>
             <button type="button" class="mini-btn" data-cat-move="down:${key}" ${idx === metas.length - 1 ? 'disabled' : ''} title="Đưa nhóm xuống sau">↓</button>
           </div>
         </div>
         <div class="cust-tools">${toolsHtml.join('')}</div>
       </div>`
    );
  });

  openModal(
    'Tùy chỉnh thanh công cụ tự do',
    `<p style="font-size:var(--fs-sm);color:var(--muted);margin:0 0 8px;">Bật/tắt tự do mọi nhóm và công cụ, dùng <b>↑ / ↓</b> để đổi thứ tự nhóm, hoặc bấm <b>★</b> để ghim công cụ yêu thích ra thanh bấm 1 chạm.</p>
     <div class="chip-row">
       <button type="button" class="chip-btn" id="profBasic">Hồ sơ: Cơ bản (Gọn)</button>
       <button type="button" class="chip-btn" id="profFull">Hồ sơ: VMO/IMO (Đầy đủ)</button>
       <button type="button" class="chip-btn" id="profReset">Khôi phục mặc định</button>
     </div>
     ${groupsHtml.join('')}`,
    [
      { label: 'Xong', primary: true, onClick: closeModal },
    ]
  );

  const body = document.getElementById('modalBody');
  body.addEventListener('change', (e) => {
    const gCb = e.target.closest('input[data-cust-group]');
    if (gCb) {
      toolboxConfig.hiddenGroups[gCb.dataset.custGroup] = !gCb.checked;
      saveToolboxConfig();
      applyToolboxConfig();
      return;
    }
    const tCb = e.target.closest('input[data-cust-tool]');
    if (tCb) {
      toolboxConfig.hiddenTools[tCb.dataset.custTool] = !tCb.checked;
      saveToolboxConfig();
      applyToolboxConfig();
    }
  });

  body.addEventListener('click', (e) => {
    const pinBtn = e.target.closest('[data-pin-tool]');
    if (pinBtn) {
      const tid = pinBtn.dataset.pinTool;
      const list = Array.isArray(toolboxConfig.pinnedTools) ? toolboxConfig.pinnedTools : [];
      const i = list.indexOf(tid);
      if (i >= 0) list.splice(i, 1);
      else list.push(tid);
      toolboxConfig.pinnedTools = list;
      pinBtn.classList.toggle('pinned', i < 0);
      saveToolboxConfig();
      applyToolboxConfig();
      return;
    }
    const mvBtn = e.target.closest('[data-cat-move]');
    if (mvBtn) {
      const [dir, key] = mvBtn.dataset.catMove.split(':');
      const order = getAllGgbCatMeta().map((m) => m.key);
      const idx = order.indexOf(key);
      if (idx < 0) return;
      const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= order.length) return;
      [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
      toolboxConfig.catOrder = order;
      saveToolboxConfig();
      applyToolboxConfig();
      openCustomizeToolboxModal();
    }
  });

  document.getElementById('profBasic').addEventListener('click', () => {
    toolboxConfig.hiddenGroups = { transform: true };
    toolboxConfig.hiddenTools = {
      ray: true, circle_diam: true, ext_bisector: true, common_tangents: true,
      mixtilinear_in: true, mixtilinear_ex: true, feuerbach: true, apollonius: true, lemoine: true, euler_center: true,
      polar: true, pole: true, harmonic_conj: true, symmedian: true, isogonal_conj: true, isotomic_conj: true, simson_line: true,
    };
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã chuyển sang hồ sơ Cơ bản (Gọn)');
  });

  document.getElementById('profFull').addEventListener('click', () => {
    toolboxConfig.hiddenGroups = {};
    toolboxConfig.hiddenTools = {};
    toolboxConfig.collapsedGroups = {};
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã bật toàn bộ công cụ VMO/IMO');
  });

  document.getElementById('profReset').addEventListener('click', () => {
    toolboxConfig = {
      collapsedGroups: {},
      hiddenGroups: {},
      hiddenTools: {},
      catOrder: ['move', 'point', 'line', 'polygon', 'circle', 'triangle', 'transform', 'measure', 'manage'],
      pinnedTools: [],
    };
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã khôi phục cấu hình mặc định');
  });
}


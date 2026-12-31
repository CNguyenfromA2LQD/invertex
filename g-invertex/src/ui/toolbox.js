import { emit } from '../app/events.js';
import { uiState } from '../app/ui-state.js';
import { setTool, showToast } from '../tools/interaction.js';
import { closeModal, openModal } from '../export/exporters.js';
import { scheduleSettingsSync } from '../storage/autosave.js';

// =========================================================================
// 7. CUSTOMIZABLE TOOLBOX (COLLAPSE / HIDE GROUPS & TOOLS + LOCALSTORAGE)
// =========================================================================
export const TOOLBOX_STORAGE_KEY = 'olympiad_dgs_toolbox_v4';
/** Công cụ ghim trên thanh nhanh khi người dùng chưa tự chọn. */
export const DEFAULT_PINNED = ['move', 'point', 'segment', 'line', 'circle_cp', 'intersect', 'midpoint', 'perp', 'circumcircle'];
/** Nhóm thu gọn sẵn ở lần mở đầu tiên. */
const DEFAULT_COLLAPSED = { circle: true, triangle: true, polygon: true, transform: true, measure: true, manage: true };

export let toolboxConfig = {
  collapsedGroups: { ...DEFAULT_COLLAPSED },
  hiddenGroups: {},
  hiddenTools: {},
  catOrder: [],
  pinnedTools: [],
};

export function loadToolboxConfig() {
  try {
    const raw = localStorage.getItem(TOOLBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      toolboxConfig = {
        collapsedGroups: { ...DEFAULT_COLLAPSED, ...(parsed.collapsedGroups || {}) },
        hiddenGroups: parsed.hiddenGroups || {},
        hiddenTools: parsed.hiddenTools || {},
        catOrder: Array.isArray(parsed.catOrder) ? parsed.catOrder : [],
        pinnedTools: Array.isArray(parsed.pinnedTools) ? parsed.pinnedTools : [],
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

/** Các nhóm công cụ trong bảng, theo thứ tự đang hiển thị. */
export function getToolCategories() {
  return Array.from(document.querySelectorAll('#toolCats > .tool-cat')).map((catEl) => ({
    key: catEl.dataset.cat,
    title: catEl.dataset.catTitle,
    catEl,
  }));
}

/** Tên ngắn của công cụ, như ghi dưới icon. */
export function getToolName(btn) {
  return btn.querySelector('.tool-name')?.textContent.trim() || btn.textContent.trim();
}

export function getPinnedTools() {
  return toolboxConfig.pinnedTools && toolboxConfig.pinnedTools.length ? toolboxConfig.pinnedTools : DEFAULT_PINNED;
}

// Thanh nhanh trên vùng vẽ: công cụ đã ghim, cộng công cụ đang dùng nếu nó chưa được ghim.
export function renderQuickbar() {
  const slot = document.getElementById('pinnedSlot');
  const ids = [...getPinnedTools()];
  const extra = uiState.tool && !ids.includes(uiState.tool) ? uiState.tool : null;
  if (extra) ids.push(extra);
  slot.replaceChildren();
  for (const tid of ids) {
    const src = document.querySelector(`#toolCats .tool-btn[data-tool="${CSS.escape(tid)}"]`);
    if (!src) continue;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'icon-btn' + (uiState.tool === tid ? ' active' : '') + (tid === extra ? ' extra' : '');
    b.dataset.pinnedTool = tid;
    b.title = getToolName(src);
    b.setAttribute('aria-label', b.title);
    b.innerHTML = src.querySelector('.tool-icon').innerHTML;
    b.addEventListener('click', () => setTool(tid));
    slot.appendChild(b);
  }
  slot.querySelector('.active')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function toggleCategoryCollapsed(key) {
  toolboxConfig.collapsedGroups[key] = !toolboxConfig.collapsedGroups[key];
  saveToolboxConfig();
  applyToolboxConfig();
}

export function applyToolboxConfig() {
  for (const k of ['hiddenGroups', 'hiddenTools', 'collapsedGroups']) toolboxConfig[k] = toolboxConfig[k] || {};
  const box = document.getElementById('toolCats');
  const empty = document.getElementById('toolEmpty');
  for (const key of toolboxConfig.catOrder || []) {
    const catEl = box.querySelector(`:scope > .tool-cat[data-cat="${CSS.escape(key)}"]`);
    if (catEl) box.insertBefore(catEl, empty);
  }
  for (const { key, catEl } of getToolCategories()) {
    const collapsed = Boolean(toolboxConfig.collapsedGroups[key]);
    catEl.classList.toggle('hidden-group', key !== 'move' && Boolean(toolboxConfig.hiddenGroups[key]));
    catEl.classList.toggle('collapsed', collapsed);
    catEl.querySelector('.tool-cat-head').setAttribute('aria-expanded', String(!collapsed));
  }
  // Chỉ công cụ Kéo luôn hiện, để người dùng không bị kẹt.
  box.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const t = btn.dataset.tool;
    btn.classList.toggle('hidden-tool', t !== 'move' && Boolean(toolboxConfig.hiddenTools[t]));
  });
  renderQuickbar();
  emit('toolbox:changed');
}

export function openCustomizeToolboxModal() {
  if (!toolboxConfig.hiddenGroups) toolboxConfig.hiddenGroups = {};
  if (!toolboxConfig.hiddenTools) toolboxConfig.hiddenTools = {};
  const pinned = getPinnedTools();

  const metas = getToolCategories();
  const groupsHtml = metas.map(({ key, title, catEl }, idx) => {
    const gChecked = !toolboxConfig.hiddenGroups[key] ? 'checked' : '';
    const toolsHtml = [];
    {
      catEl.querySelectorAll('.tool-grid[data-cat-menu] .tool-btn[data-tool]').forEach((btn) => {
        const t = btn.dataset.tool;
        const locked = t === 'move';
        const tChecked = (locked || !toolboxConfig.hiddenTools[t]) ? 'checked' : '';
        const isPinned = pinned.includes(t);
        const labelText = getToolName(btn);
        toolsHtml.push(
          `<div class="cust-tool-row">
             <label class="cust-tool-lbl" style="flex:1;margin:0;">
               <input type="checkbox" data-cust-tool="${t}" ${tChecked} ${locked ? 'disabled' : ''} />
               <span>${labelText}</span>
             </label>
             <button type="button" class="cust-pin-toggle ${isPinned ? 'pinned' : ''}" data-pin-tool="${t}" title="${isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim lên thanh nhanh'}">${isPinned ? '★' : '☆'}</button>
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
    'Tùy chỉnh công cụ',
    `<p class="field-note">Bỏ chọn để ẩn công cụ khỏi bảng, dùng ↑ ↓ để đổi thứ tự nhóm, bấm ngôi sao để ghim lên thanh nhanh trên vùng vẽ.</p>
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
      const list = [...getPinnedTools()];
      const i = list.indexOf(tid);
      if (i >= 0) list.splice(i, 1);
      else list.push(tid);
      toolboxConfig.pinnedTools = list;
      pinBtn.classList.toggle('pinned', i < 0);
      pinBtn.textContent = i < 0 ? '★' : '☆';
      saveToolboxConfig();
      applyToolboxConfig();
      return;
    }
    const mvBtn = e.target.closest('[data-cat-move]');
    if (mvBtn) {
      const [dir, key] = mvBtn.dataset.catMove.split(':');
      const order = getToolCategories().map((m) => m.key);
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
      collapsedGroups: { ...DEFAULT_COLLAPSED },
      hiddenGroups: {},
      hiddenTools: {},
      catOrder: ['move', 'point', 'line', 'circle', 'triangle', 'polygon', 'transform', 'measure', 'manage'],
      pinnedTools: [],
    };
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã khôi phục cấu hình mặc định');
  });
}


import { onEvent } from '../app/events.js';
import { onKey } from '../app/keyboard.js';
import { openCustomizeToolboxModal, renderQuickbar, toggleCategoryCollapsed } from './toolbox.js';
import { setSidebarOpen } from './controls.js';

// Khung giao diện: thanh điều hướng, bảng công cụ (tìm kiếm, thu gọn nhóm) và bảng Cài đặt.

/** Bỏ dấu tiếng Việt để tìm "doi cuc" ra "Đường đối cực". */
export function foldText(text) {
  return text.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
}

export function filterTools(query) {
  const words = foldText(query).split(/\s+/).filter(Boolean);
  const box = document.getElementById('toolCats');
  let hits = 0;
  box.classList.toggle('searching', words.length > 0);
  box.querySelectorAll('.tool-cat').forEach((cat) => {
    let inCat = 0;
    cat.querySelectorAll('.tool-btn').forEach((btn) => {
      const text = foldText(`${btn.textContent} ${btn.title} ${btn.dataset.tool || ''}`);
      const match = words.every((w) => text.includes(w));
      btn.classList.toggle('no-match', !match);
      if (match) inCat++;
    });
    cat.classList.toggle('no-match', !inCat);
    hits += inCat;
  });
  document.getElementById('toolEmpty').hidden = hits > 0;
}

export function setSettingsOpen(open) {
  const pop = document.getElementById('settingsPopover');
  if (open) {
    // Bảng từng bị kéo đi chỗ khác thì mở lại đúng vị trí gốc.
    pop.classList.remove('win-drag-positioned');
    pop.removeAttribute('style');
  }
  pop.classList.toggle('open', open);
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  const pop = document.getElementById('settingsPopover');
  const btnSettings = document.getElementById('btnSettingsMenu');

  // --- Cài đặt ---
  btnSettings.addEventListener('click', () => setSettingsOpen(!pop.classList.contains('open')));
  document.getElementById('btnCloseSettingsPop').addEventListener('click', () => setSettingsOpen(false));
  // Các mục mở hộp thoại hoặc cần nhìn thấy vùng vẽ thì đóng Cài đặt; công tắc bật/tắt thì giữ nguyên.
  for (const id of ['btnThemeMod', 'btnHideTopbar', 'btnOxySetup', 'btnExportSvg', 'btnExportAsy', 'btnExportTikz',
    'btnCustomizeTools', 'btnShortcutSettings', 'btnBackupSettings', 'btnPerfSliders']) {
    document.getElementById(id).addEventListener('click', () => setSettingsOpen(false));
  }
  document.getElementById('presetSelect').addEventListener('change', () => setSettingsOpen(false));
  document.addEventListener('pointerdown', (e) => {
    if (!pop.contains(e.target) && !btnSettings.contains(e.target)) setSettingsOpen(false);
  });
  onKey('tool-panel#1', (e) => { if (e.key === 'Escape') setSettingsOpen(false); });

  // --- Bảng công cụ ---
  document.getElementById('btnClosePanel').addEventListener('click', () => setSidebarOpen(false));
  document.getElementById('toolCats').addEventListener('click', (e) => {
    const head = e.target.closest('.tool-cat-head');
    if (head) toggleCategoryCollapsed(head.closest('.tool-cat').dataset.cat);
  });
  const search = document.getElementById('toolSearch');
  search.addEventListener('input', () => filterTools(search.value));
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      document.querySelector('#toolCats .tool-cat:not(.no-match):not(.hidden-group) .tool-btn:not(.no-match):not(.hidden-tool)')?.click();
      search.blur();
    } else if (e.key !== 'Escape') return;
    search.value = '';
    filterTools('');
  });

  // --- Thanh nhanh ---
  document.getElementById('btnToolbarQuickCust').addEventListener('click', openCustomizeToolboxModal);
  onEvent('tool:changed', renderQuickbar);

  // --- Nút điều hướng sáng theo bảng đang mở, dù bảng được mở/đóng từ đâu ---
  const links = [
    ['btnToggleTools', 'sidebar', (el) => !el.classList.contains('collapsed')],
    ['btnObjects', 'drawer', (el) => !el.classList.contains('hidden')],
    ['btnCompareLive', 'comparePanel', (el) => el.classList.contains('open')],
    ['btnMyProjects', 'projectsModal', (el) => el.classList.contains('open')],
    ['btnSettingsMenu', 'settingsPopover', (el) => el.classList.contains('open')],
  ];
  for (const [btnId, targetId, isOpen] of links) {
    const btn = document.getElementById(btnId);
    const target = document.getElementById(targetId);
    const sync = () => {
      btn.classList.toggle('active', isOpen(target));
      btn.setAttribute('aria-pressed', String(isOpen(target)));
    };
    new MutationObserver(sync).observe(target, { attributes: true, attributeFilter: ['class'] });
    sync();
  }
}

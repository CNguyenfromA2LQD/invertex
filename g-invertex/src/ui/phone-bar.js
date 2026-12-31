import { onEvent } from '../app/events.js';
import { uiState } from '../app/ui-state.js';
import { PHONE_QUERY, isPhone } from '../app/viewport.js';
import { setTool } from '../tools/interaction.js';
import { resizeCanvas, setSidebarOpen } from './controls.js';
import { uiLayoutPrefs } from './layout-custom.js';
import { filterTools } from './tool-panel.js';
import { getToolCategories, getToolName } from './toolbox.js';

// Giao diện điện thoại: một thanh ngang ở trên, mỗi nút là một nhóm công cụ.
// Khay công cụ chính là bảng #sidebar của máy tính, chỉ hiện nhóm đang chọn;
// menu chính là thanh trên + thanh điều hướng của máy tính. Không có bản sao nào để phải sửa hai nơi.

const SHORT_NAMES = {
  move: 'Phác thảo', point: 'Điểm', line: 'Đường', circle: 'Tròn', triangle: 'Tam giác',
  polygon: 'Đa giác', transform: 'Biến hình', measure: 'Đo, chữ', manage: 'Quản lý',
};
const FIRST_TOOL = { move: 'smart_sketch' };
/** Nhóm này chỉ mở khay, không tự chọn công cụ dùng lần trước (tránh lỡ tay xóa hình). */
const NO_AUTO_SELECT = new Set(['manage']);

const lastTool = {}; // nhóm → công cụ dùng gần nhất
let openKey = null; // nhóm đang xổ, 'search' hoặc null

const el = (id) => document.getElementById(id);

function visibleTools(catEl) {
  return Array.from(catEl.querySelectorAll('.tool-btn[data-tool]:not(.hidden-tool)'));
}

function phoneCategories() {
  const cats = getToolCategories().filter(({ catEl }) => !catEl.classList.contains('hidden-group'));
  // Nút Kéo đứng riêng ở đầu thanh nên nhóm Thao tác lùi lại sau các nhóm dựng hình chính.
  const move = cats.filter((c) => c.key === 'move' && visibleTools(c.catEl).length > 1);
  const rest = cats.filter((c) => c.key !== 'move');
  return [...rest.slice(0, 4), ...move, ...rest.slice(4)];
}

function makeButton(label, iconHtml, title, active, onClick) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = 'phone-btn' + (active ? ' active' : '');
  b.title = title;
  const box = document.createElement('span');
  box.className = 'phone-ico';
  box.innerHTML = iconHtml;
  const name = document.createElement('span');
  name.textContent = label;
  b.append(box, name);
  b.addEventListener('click', onClick);
  return b;
}

export function renderPhoneBar() {
  const box = el('phoneCats');
  const scroll = box.scrollLeft;
  const items = [];
  const moveBtn = document.querySelector('#toolCats .tool-btn[data-tool="move"]');
  items.push(makeButton('Kéo', moveBtn.querySelector('.tool-icon').innerHTML, 'Kéo điểm, di chuyển khung nhìn', uiState.tool === 'move', () => {
    closePhonePanels();
    setTool('move');
  }));
  for (const { key, title, catEl } of phoneCategories()) {
    const tools = visibleTools(catEl);
    const current = tools.find((b) => b.dataset.tool === uiState.tool && uiState.tool !== 'move');
    if (current) lastTool[key] = uiState.tool;
    const shown = current || tools.find((b) => b.dataset.tool === (lastTool[key] || FIRST_TOOL[key])) || tools[0];
    if (!shown) continue;
    const btn = makeButton(SHORT_NAMES[key] || title, shown.querySelector('.tool-icon').innerHTML, `${title}: ${getToolName(shown)}`, Boolean(current), () => {
      if (openKey === key) { closePhonePanels(); return; }
      if (!NO_AUTO_SELECT.has(key) && uiState.tool !== shown.dataset.tool) setTool(shown.dataset.tool);
      openTray(key);
    });
    btn.classList.add('has-tray');
    btn.dataset.phoneCat = key;
    btn.setAttribute('aria-expanded', String(openKey === key));
    items.push(btn);
  }
  box.replaceChildren(...items);
  box.scrollLeft = scroll;
  markOverflow();
}

// Mờ dần mép phải khi còn nhóm chưa thấy, để biết là vuốt tiếp được.
function markOverflow() {
  const box = el('phoneCats');
  box.classList.toggle('more-right', box.scrollLeft + box.clientWidth < box.scrollWidth - 4);
}

/** Xổ khay của một nhóm, hoặc toàn bộ công cụ kèm ô tìm kiếm khi key = 'search'. */
export function openTray(key) {
  closePhoneMenu();
  openKey = key;
  const side = el('sidebar');
  side.classList.toggle('solo', key !== 'search');
  getToolCategories().forEach((c) => c.catEl.classList.toggle('solo-open', c.key === key));
  setSidebarOpen(true);
  el('toolCats').scrollTop = 0;
  el('btnPhoneSearch').setAttribute('aria-expanded', String(key === 'search'));
  renderPhoneBar();
  if (key === 'search') el('toolSearch').focus();
  else el('phoneCats').querySelector(`[data-phone-cat="${key}"]`)?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}

export function closeTray() {
  if (openKey === null) return;
  if (openKey === 'search') {
    el('toolSearch').value = '';
    el('toolSearch').blur(); // hạ bàn phím ảo
    filterTools('');
  }
  openKey = null;
  el('btnPhoneSearch').setAttribute('aria-expanded', 'false');
  setSidebarOpen(false);
  renderPhoneBar();
}

export function closePhoneMenu() {
  el('appRoot').classList.remove('phone-menu-open');
  el('btnPhoneMenu').setAttribute('aria-expanded', 'false');
}

export function closePhonePanels() {
  closeTray();
  closePhoneMenu();
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  el('btnPhoneMenu').addEventListener('click', () => {
    const open = !el('appRoot').classList.contains('phone-menu-open');
    closePhonePanels();
    el('appRoot').classList.toggle('phone-menu-open', open);
    el('btnPhoneMenu').setAttribute('aria-expanded', String(open));
  });
  el('btnPhoneSearch').addEventListener('click', () => (openKey === 'search' ? closeTray() : openTray('search')));

  // Chạm ra ngoài thì khay tự đóng, và cú chạm đó vẫn tác dụng lên vùng vẽ: chọn công cụ xong là vẽ được ngay.
  document.addEventListener('pointerdown', (e) => {
    if (!isPhone() || e.target.closest('#phonebar, #topbar, #rail, #sidebar')) return;
    closePhonePanels();
  });
  el('rail').addEventListener('click', (e) => { if (e.target.closest('.rail-btn')) closePhoneMenu(); });
  el('btnLatexStudio').addEventListener('click', closePhoneMenu);
  // Các nút không đổi công cụ (chèn ảnh, tạo công cụ, tùy chỉnh) cũng đóng khay sau khi chạm.
  el('toolCats').addEventListener('click', (e) => {
    if (isPhone() && e.target.closest('.tool-btn')) closeTray();
  });

  onEvent('tool:changed', () => {
    if (openKey !== null && isPhone()) closeTray();
    renderPhoneBar();
    // Công cụ đang dùng luôn nằm trong tầm nhìn (chừa mép phải đang mờ).
    const act = el('phoneCats').querySelector('.active');
    const box = el('phoneCats');
    if (act && act.offsetLeft + act.offsetWidth > box.offsetLeft + box.scrollLeft + box.clientWidth - 28) {
      box.scrollLeft = act.offsetLeft - box.offsetLeft + act.offsetWidth + 40 - box.clientWidth;
    } else if (act && act.offsetLeft - box.offsetLeft < box.scrollLeft) {
      box.scrollLeft = act.offsetLeft - box.offsetLeft;
    }
  });
  onEvent('toolbox:changed', renderPhoneBar);
  el('phoneCats').addEventListener('scroll', markOverflow, { passive: true });
  window.addEventListener('resize', markOverflow);

  // Xoay máy hoặc đổi cỡ cửa sổ qua ngưỡng: trả bảng công cụ về trạng thái đúng của giao diện mới.
  window.matchMedia(PHONE_QUERY).addEventListener('change', (e) => {
    openKey = null;
    closePhoneMenu();
    el('sidebar').classList.remove('solo');
    el('sidebar').classList.toggle('collapsed', e.matches || !uiLayoutPrefs.panelOpen);
    renderPhoneBar();
    resizeCanvas();
  });
  renderPhoneBar();
}

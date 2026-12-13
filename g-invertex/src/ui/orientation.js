import { showToast } from '../tools/interaction.js';
import { resizeCanvas } from './controls.js';

// =========================================================================
// 12. ORIENTATION LOCK CONTROLLER (AUTO / LANDSCAPE / PORTRAIT)
// =========================================================================
export let orientationMode = 'auto';

export function applyOrientationMode(mode) {
  orientationMode = mode || 'auto';
  try { localStorage.setItem('olympiad_dgs_orientation', orientationMode); } catch (_) {}
  const appEl = document.querySelector('.app');
  appEl.classList.remove('force-landscape', 'force-portrait');

  // Thử khóa hướng gốc trình duyệt (nếu môi trường hỗ trợ)
  try {
    if (screen.orientation) {
      if (orientationMode === 'auto' && screen.orientation.unlock) {
        screen.orientation.unlock();
      } else if (orientationMode === 'landscape' && screen.orientation.lock) {
        screen.orientation.lock('landscape').catch(() => {});
      } else if (orientationMode === 'portrait' && screen.orientation.lock) {
        screen.orientation.lock('portrait').catch(() => {});
      }
    }
  } catch (_) {}

  // Fallback xoay ảo CSS khi trình duyệt/iframe không khóa được hướng phần cứng
  const isPhysicallyPortrait = window.innerHeight > window.innerWidth;
  if (orientationMode === 'landscape' && isPhysicallyPortrait) {
    appEl.classList.add('force-landscape');
  } else if (orientationMode === 'portrait' && !isPhysicallyPortrait) {
    appEl.classList.add('force-portrait');
  }

  requestAnimationFrame(() => resizeCanvas());
}

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('orientationSelect').addEventListener('change', (e) => {
    applyOrientationMode(e.target.value);
    const txt = e.target.value === 'landscape' ? 'Đã cố định màn hình Ngang'
      : e.target.value === 'portrait' ? 'Đã cố định màn hình Dọc' : 'Chế độ xoay Tự động';
    showToast(txt);
  });
  window.addEventListener('orientationchange', () => applyOrientationMode(orientationMode));
}

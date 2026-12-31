import { isPhone } from '../app/viewport.js';
// === v15.2: DRAGGABLE FLOATING WINDOWS / MODALS / POPOVERS ===

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  (function initDraggableWindows() {
    const HANDLE_SEL = '.modal-head, .dgs-modal-header, .settings-pop-head, .pop-head, .compare-head';
    const WIN_SEL = '.modal, .dgs-modal-card, .settings-popover, .style-popover, .compare-panel';
    let dragState = null;

    document.addEventListener('pointerdown', (e) => {
      if (isPhone()) return; // trên điện thoại các bảng nằm cố định sát mép
      if (e.button !== 0 && e.pointerType === 'mouse') return;
      if (e.target.closest('button, input, select, textarea, a, [contenteditable]')) return;
      const handle = e.target.closest(HANDLE_SEL);
      if (!handle) return;
      const win = handle.closest(WIN_SEL);
      if (!win) return;

      const rect = win.getBoundingClientRect();
      win.classList.add('win-drag-positioned');
      win.style.position = 'fixed';
      win.style.left = `${rect.left}px`;
      win.style.top = `${rect.top}px`;
      win.style.right = 'auto';
      win.style.bottom = 'auto';
      win.style.width = `${rect.width}px`;

      dragState = {
        win,
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        w: rect.width,
        h: rect.height,
      };
      try { handle.setPointerCapture(e.pointerId); } catch (_) {}
      e.preventDefault();
    });

    document.addEventListener('pointermove', (e) => {
      if (!dragState || e.pointerId !== dragState.pointerId) return;
      const maxLeft = Math.max(8, window.innerWidth - Math.min(dragState.w, 120));
      const maxTop = Math.max(8, window.innerHeight - 48);
      const nx = Math.max(-dragState.w + 100, Math.min(maxLeft, e.clientX - dragState.offsetX));
      const ny = Math.max(4, Math.min(maxTop, e.clientY - dragState.offsetY));
      dragState.win.style.left = `${nx}px`;
      dragState.win.style.top = `${ny}px`;
    });

    function stopDrag(e) {
      if (!dragState) return;
      if (e && e.pointerId !== undefined && e.pointerId !== dragState.pointerId) return;
      dragState = null;
    }
    document.addEventListener('pointerup', stopDrag);
    document.addEventListener('pointercancel', stopDrag);
  })();
}

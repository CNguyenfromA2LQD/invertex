import { renderStudioPreview } from '../studio/latex-studio.js';

// Chuyển Soạn thảo / Xem trước trong trình soạn LaTeX trên điện thoại.
export function __init() {
  document.getElementById('btnStudioMobEditor').addEventListener('click', () => {
    const sb = document.getElementById('studioBody');
    sb.classList.add('mob-view-editor');
    sb.classList.remove('mob-view-preview');
    document.getElementById('btnStudioMobEditor').classList.add('primary');
    document.getElementById('btnStudioMobPreview').classList.remove('primary');
  });
  document.getElementById('btnStudioMobPreview').addEventListener('click', () => {
    const sb = document.getElementById('studioBody');
    sb.classList.remove('mob-view-editor');
    sb.classList.add('mob-view-preview');
    document.getElementById('btnStudioMobPreview').classList.add('primary');
    document.getElementById('btnStudioMobEditor').classList.remove('primary');
    renderStudioPreview();
  });
}

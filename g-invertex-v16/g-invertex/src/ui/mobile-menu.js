import { applyOrientationMode } from './orientation.js';
import { renderStudioPreview } from '../studio/latex-studio.js';

// --- 10.3 Mobile More Menu & LaTeX Studio Mobile Switcher ---

export const mobForwardMap = [
  ['mobActSketch', 'btnSketchMode'],
  ['mobActDraft', 'btnDraftingAnim'],
  ['mobActGrid', 'btnGrid'],
  ['mobActLabels', 'btnLabels'],
  ['mobActObjects', 'btnObjects'],
  ['mobActCustomize', 'btnCustomizeTools'],
  ['mobActSvg', 'btnExportSvg'],
  ['mobActAsy', 'btnExportAsy'],
  ['mobActTikz', 'btnExportTikz'],
];

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.getElementById('btnMobileMore').addEventListener('click', (e) => {
    e.stopPropagation();
    document.getElementById('mobileMoreMenu').classList.toggle('open');
  });
  document.addEventListener('click', (e) => {
    if (!e.target.closest('#mobileMoreWrap') && !e.target.closest('#mobileMoreMenu')) {
      document.getElementById('mobileMoreMenu').classList.remove('open');
    }
  });
  document.querySelectorAll('#mobileMoreMenu [data-mob-ori]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const ori = btn.dataset.mobOri;
      document.getElementById('orientationSelect').value = ori;
      applyOrientationMode(ori);
      try { localStorage.setItem('olympiad_dgs_orientation', ori); } catch (_) {}
      document.getElementById('mobileMoreMenu').classList.remove('open');
    });
  });
  for (const [mId, tId] of mobForwardMap) {
    const mBtn = document.getElementById(mId);
    if (mBtn) mBtn.addEventListener('click', () => {
      document.getElementById('mobileMoreMenu').classList.remove('open');
      const tBtn = document.getElementById(tId);
      if (tBtn) tBtn.click();
    });
  }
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

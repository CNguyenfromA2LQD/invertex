import { icon } from '../ui/icons.js';
import { registerDocumentPart } from '../core/engine.js';
import { camera, ctx, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';

import { showToast } from '../tools/interaction.js';
import { renderLatexDocumentHtml } from '../studio/latex-studio.js';
import { markProjectDirty } from '../storage/autosave.js';
import { inkState } from './ink-images.js';
import { positionGspEditor } from './gsp-text.js';

// === v15.4 · 3.2 Tẩy nét (stroke eraser) cho bút nháp ===
export function eraserHitsStroke(st, wx, wy, radiusPx) {
  const pts = st.pts;
  if (!pts || !pts.length) return false;
  const reach = radiusPx + (st.width || 3) * 0.5;
  const sc = camera.scale;
  const P = pts.map((q) => camera.worldToScreen(q.x, q.y, { x: 0, y: 0 }));
  const S = camera.worldToScreen(wx, wy, { x: 0, y: 0 });
  if (P.length === 1) return Math.hypot(S.x - P[0].x, S.y - P[0].y) <= reach;
  for (let j = 0; j < P.length - 1; j++) {
    const vx = P[j + 1].x - P[j].x, vy = P[j + 1].y - P[j].y;
    const l2 = vx * vx + vy * vy;
    const t = l2 < 1e-9 ? 0 : Math.max(0, Math.min(1, ((S.x - P[j].x) * vx + (S.y - P[j].y) * vy) / l2));
    if (Math.hypot(S.x - (P[j].x + vx * t), S.y - (P[j].y + vy * t)) <= reach) return true;
  }
  void sc;
  return false;
}
// Xoá các nét nháp chạm vòng tẩy. dragKey: cùng một lần kéo thì chỉ tạo một bước Undo,
// và chỉ tạo khi thật sự có nét bị xoá.
export function eraseInkAt(sx, sy, dragKey) {
  const w = camera.screenToWorld(sx, sy, { x: 0, y: 0 });
  const strokes = state.canvasAnnotations.inkStrokes;
  const keep = strokes.filter((st) => !eraserHitsStroke(st, w.x, w.y, inkState.eraserSize));
  const removed = strokes.length - keep.length;
  if (removed) engine.mutate(dragKey || 'erase', () => { state.canvasAnnotations.inkStrokes = keep; });
  return removed;
}
export function drawEraserCursor() {
  if (!(uiState.tool === 'free_ink' && inkState.eraser && inkState.cursor)) return;
  const c = inkState.cursor;
  ctx.save();
  ctx.beginPath();
  ctx.arc(c.x, c.y, inkState.eraserSize, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(148,163,184,0.18)';
  ctx.fill();
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = document.documentElement.dataset.theme === 'dark' ? '#e2e8f0' : '#334155';
  ctx.setLineDash([4, 3]);
  ctx.stroke();
  ctx.restore();
}
export function updateInkBarMode() {
  const bar = document.getElementById('inkBar');
  if (!bar) return;
  bar.classList.toggle('eraser-on', !!inkState.eraser);
  document.getElementById('btnInkEraser')?.classList.toggle('active', !!inkState.eraser);
  const sl = document.getElementById('inkSizeSlider');
  if (sl) {
    sl.min = inkState.eraser ? 4 : 1; sl.max = inkState.eraser ? 60 : 16;
    sl.value = inkState.eraser ? inkState.eraserSize : inkState.size;
    sl.title = inkState.eraser ? 'Kích cỡ vòng tròn tẩy' : 'Độ dày nét nháp';
  }
  scheduler.requestRender();
}

export function renderCanvasOverlayCards() {
  const layer = document.getElementById('canvasOverlayLayer');
  if (!layer) return;
  layer.innerHTML = '';

  // 1. Pasted / Dropped Problem Images
  for (const imgItem of (state.canvasAnnotations.images || [])) {
    const card = document.createElement('div');
    card.className = 'canvas-card is-img';
    card.dataset.imgId = imgItem.id;
    card.style.left = `${imgItem.x}px`;
    card.style.top = `${imgItem.y}px`;
    card.style.width = `${imgItem.w || 260}px`;
    card.style.opacity = String(Number.isFinite(imgItem.opacity) ? imgItem.opacity : 1);
    card.innerHTML = `
      <div class="canvas-card-bar" data-drag-card="img:${imgItem.id}">
        <span>Ảnh đề bài · ${Math.round(imgItem.w || 260)}px</span>
        <span style="display:flex; gap:3px;">
          <button type="button" class="mini-btn" data-img-sz="minus:${imgItem.id}" title="Thu nhỏ">−</button>
          <button type="button" class="mini-btn" data-img-sz="plus:${imgItem.id}" title="Phóng to">+</button>
          <button type="button" class="mini-btn" data-img-lock="${imgItem.id}" title="Khóa/mở khóa vị trí ảnh">${icon(imgItem.locked ? 'lock' : 'unlock')}</button>
          <button type="button" class="mini-btn" data-del-card="img:${imgItem.id}" style="color:var(--danger);" title="Xóa ảnh">✕</button>
        </span>
      </div>
      <div class="canvas-img-body"><img src="${imgItem.src}" alt="Ảnh đề bài" draggable="false" />
        ${['nw', 'ne', 'sw', 'se'].map((c) => `<span class="img-rs-handle rs-${c}" data-img-rs="${c}:${imgItem.id}" title="Kéo để đổi cỡ (giữ nguyên tỉ lệ)"></span>`).join('')}
      </div>`;
    layer.appendChild(card);
  }

  // 2. Canvas Text / LaTeX Boxes
  for (const tItem of (state.canvasAnnotations.texts || [])) {
    const card = document.createElement('div');
    const editing = state.gspEditorState && state.gspEditorState.item && state.gspEditorState.item.id === tItem.id;
    card.className = 'canvas-card' + (tItem.mode === 'latex' ? ' is-latex' : ' is-plain') + (editing ? ' editing' : '');
    card.dataset.txtId = tItem.id;
    card.style.left = `${tItem.x}px`;
    card.style.top = `${tItem.y}px`;
    const bodyHtml = tItem.mode === 'latex'
      ? renderLatexDocumentHtml(tItem.text || '')
      : (tItem.text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/\n/g, '<br />');
    card.innerHTML = `
      <div class="canvas-card-bar" data-drag-card="txt:${tItem.id}">
        <span>${tItem.mode === 'latex' ? '∑ LaTeX' : '𝐓 Ghi chú'} (${Math.round((tItem.scale || 1) * 100)}%)</span>
        <span style="display:flex; gap:3px;">
          <button type="button" class="mini-btn" data-txt-sc="minus:${tItem.id}" title="Thu nhỏ chữ">−</button>
          <button type="button" class="mini-btn" data-txt-sc="plus:${tItem.id}" title="Phóng to chữ (tới 800%)">+</button>
          <button type="button" class="mini-btn" data-edit-txt="${tItem.id}" title="Sửa nội dung (hoặc bấm đúp vào công thức)">${icon('pencil')}</button>
          <button type="button" class="mini-btn" data-del-card="txt:${tItem.id}" style="color:var(--danger);" title="Xóa">✕</button>
        </span>
      </div>
      <div class="canvas-card-body" style="font-size:${(13.5 * (tItem.scale || 1)).toFixed(1)}px;">${bodyHtml || '<span class="gsp-placeholder">…</span>'}</div>`;
    layer.appendChild(card);
  }
  if (state.gspEditorState) positionGspEditor();
}

export function addImageFromFile(file, dropX = 40, dropY = 60) {
  if (!file || !file.type || !file.type.startsWith('image/')) return;
  const reader = new FileReader();
  reader.onload = () => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 2560;
      const sc = Math.min(1, maxDim / Math.max(img.width || 1, img.height || 1));
      const c = document.createElement('canvas');
      c.width = Math.max(1, Math.round(img.width * sc));
      c.height = Math.max(1, Math.round(img.height * sc));
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      let dataUrl = '';
      try { dataUrl = c.toDataURL('image/webp', 0.9); } catch (_) {}
      if (!dataUrl || !dataUrl.startsWith('data:image/webp')) dataUrl = c.toDataURL('image/jpeg', 0.9);
      engine.mutate(null, () => {
        state.canvasAnnotations.images.push({
          id: 'img_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5),
          src: dataUrl,
          x: Math.max(12, Math.min(camera.width - 200, Math.round(dropX))),
          y: Math.max(12, Math.min(camera.height - 140, Math.round(dropY))),
          w: Math.round(Math.min(Math.max(180, c.width), Math.max(260, camera.width * 0.6))),
          ar: c.width / c.height,
          opacity: 0.96,
        });
      });
      renderCanvasOverlayCards();
      markProjectDirty('scene');
      showToast('Đã chèn ảnh vào khung vẽ (kéo thanh trên để di chuyển)');
    };
    img.src = String(reader.result || '');
  };
  reader.readAsDataURL(file);
}


// Ghi chú trên hình (nét nháp, ảnh, khung chữ/LaTeX) là một phần dữ liệu của bài:
// đăng ký với engine để Undo/Redo chụp và khôi phục cùng hình.
// Ảnh: chỉ sao chép nông từng mục, chuỗi dữ liệu ảnh (src) được dùng chung nên không tốn thêm bộ nhớ.
export function __init() {
  registerDocumentPart('annotations', {
    capture: () => ({
      inkStrokes: state.canvasAnnotations.inkStrokes.map((st) => ({ ...st, pts: st.pts.map((q) => ({ ...q })) })),
      images: state.canvasAnnotations.images.map((it) => ({ ...it })),
      texts: state.canvasAnnotations.texts.map((it) => ({ ...it })),
    }),
    restore: (snap) => {
      if (!snap) return;
      state.canvasAnnotations.inkStrokes = snap.inkStrokes.map((st) => ({ ...st, pts: st.pts.map((q) => ({ ...q })) }));
      state.canvasAnnotations.images = snap.images.map((it) => ({ ...it }));
      state.canvasAnnotations.texts = snap.texts.map((it) => ({ ...it }));
      renderCanvasOverlayCards();
    },
  });
}

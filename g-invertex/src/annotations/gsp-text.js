import { canvas, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { state } from '../app/state.js';

import { setTool, showToast, syncUI } from '../tools/interaction.js';
import { applyLiveNaturalTyping, renderStudioPreview } from '../studio/latex-studio.js';
import { markProjectDirty } from '../storage/autosave.js';
import { inkState } from './ink-images.js';
import { addImageFromFile, renderCanvasOverlayCards, updateInkBarMode } from './overlay-cards.js';

// === v15.4 · 3.3 LaTeX nổi kiểu GSP: khung nhỏ bán trong suốt, xem trước trực tiếp trên hình, không dùng modal ===
export function closeGspEditor(mode) {
  const st = state.gspEditorState;
  if (!st) return;
  state.gspEditorState = null;
  st.el.remove();
  const arr = state.canvasAnnotations.texts;
  const unchanged = !st.isNew && st.item.text === st.orig.text && st.item.mode === st.orig.mode;
  if (mode === 'cancel') {
    if (st.isNew) state.canvasAnnotations.texts = arr.filter((t) => t.id !== st.item.id);
    else Object.assign(st.item, st.orig);
    engine.dropHistoryStep(st.historyStep);
  } else if (!String(st.item.text || '').trim()) {
    state.canvasAnnotations.texts = arr.filter((t) => t.id !== st.item.id); // rỗng → xóa
    if (st.isNew) engine.dropHistoryStep(st.historyStep);
    markProjectDirty('scene');
  } else if (unchanged) {
    engine.dropHistoryStep(st.historyStep);
  } else {
    markProjectDirty('scene');
  }
  renderCanvasOverlayCards();
  if (uiState.tool === 'canvas_text') setTool('move');
}

export function positionGspEditor() {
  const st = state.gspEditorState;
  if (!st) return;
  const stage = st.el.parentElement;
  const card = document.querySelector(`#canvasOverlayLayer [data-txt-id="${st.item.id}"]`);
  const W = st.el.offsetWidth || 300, H = st.el.offsetHeight || 150;
  const sw = stage.clientWidth, sh = stage.clientHeight;
  let x, y;
  if (st.pos) { x = st.pos.x; y = st.pos.y; }
  else {
    x = st.item.x;
    y = card ? st.item.y + card.offsetHeight + 8 : st.item.y + 40;
    if (y + H > sh - 4) y = Math.max(4, st.item.y - H - 8);
  }
  st.el.style.left = Math.max(4, Math.min(sw - W - 4, x)) + 'px';
  st.el.style.top = Math.max(4, Math.min(sh - H - 4, y)) + 'px';
}

export function openAddCanvasTextModal(x, y, existingItem = null) {
  if (state.gspEditorState) closeGspEditor('commit');
  const historyStep = engine.pushHistory(); // trạng thái trước khi thêm/sửa; huỷ nếu thao tác bị bỏ
  let item = existingItem, isNew = false;
  if (!item) {
    isNew = true;
    item = { id: 'txt_' + Date.now() + '_' + Math.random().toString(36).slice(2, 5), x: Math.max(12, Math.round(x)), y: Math.max(12, Math.round(y)), mode: 'latex', text: '' };
    state.canvasAnnotations.texts.push(item);
  }
  const stage = document.getElementById('canvasOverlayLayer').parentElement;
  const el = document.createElement('div');
  el.className = 'gsp-editor';
  el.innerHTML = `
    <div class="gsp-bar" data-gsp-drag>
      <span class="gsp-title">${isNew ? 'Văn bản / LaTeX' : 'Sửa nội dung'}</span>
      <span class="gsp-bar-btns">
        <button type="button" class="mini-btn gsp-mode" data-gsp-mode="latex" title="Công thức LaTeX">∑</button>
        <button type="button" class="mini-btn gsp-mode" data-gsp-mode="plain" title="Văn bản thường">T</button>
        <button type="button" class="mini-btn" data-gsp-ok title="Xong (Ctrl+Enter)">✓</button>
        <button type="button" class="mini-btn" data-gsp-cancel title="Hủy (Esc)">✕</button>
      </span>
    </div>
    <textarea class="gsp-input" rows="3" spellcheck="false" placeholder="Gõ đề bài / lời giải… (/tg, /dd, /ss, >=, <=, $x^2$)"></textarea>
    <div class="gsp-foot">Xem trước ngay trên hình · Ctrl+Enter: xong · Esc: hủy · kéo thanh trên để dời</div>`;
  stage.appendChild(el);
  const ta = el.querySelector('textarea');
  ta.value = item.text || '';
  state.gspEditorState = { item, isNew, orig: { text: item.text, mode: item.mode, x: item.x, y: item.y, scale: item.scale }, el, pos: null, historyStep };
  const syncModeBtns = () => el.querySelectorAll('[data-gsp-mode]').forEach((b) => b.classList.toggle('primary', b.dataset.gspMode === item.mode));
  syncModeBtns();
  const live = () => { item.text = ta.value; renderCanvasOverlayCards(); };
  ta.addEventListener('input', () => { applyLiveNaturalTyping(ta); live(); });
  ta.addEventListener('keydown', (ev) => {
    ev.stopPropagation(); // không để Ctrl+Z / Delete / phím tắt khác lọt ra canvas
    if (ev.key === 'Escape') { ev.preventDefault(); closeGspEditor('cancel'); }
    else if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) { ev.preventDefault(); closeGspEditor('commit'); }
  });
  el.addEventListener('pointerdown', (ev) => {
    ev.stopPropagation();
    const m = ev.target.closest('[data-gsp-mode]');
    if (m) { item.mode = m.dataset.gspMode; syncModeBtns(); live(); return; }
    if (ev.target.closest('[data-gsp-ok]')) { closeGspEditor('commit'); return; }
    if (ev.target.closest('[data-gsp-cancel]')) { closeGspEditor('cancel'); return; }
    const bar = ev.target.closest('[data-gsp-drag]');
    if (bar) {
      const r = el.getBoundingClientRect(), sr = stage.getBoundingClientRect();
      const g = { dx: ev.clientX - r.left, dy: ev.clientY - r.top, sr };
      const mv = (e2) => { state.gspEditorState.pos = { x: e2.clientX - g.sr.left - g.dx, y: e2.clientY - g.sr.top - g.dy }; positionGspEditor(); };
      const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); };
      window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up);
      ev.preventDefault();
    }
  });
  renderCanvasOverlayCards();
  positionGspEditor();
  setTimeout(() => { ta.focus(); ta.setSelectionRange(ta.value.length, ta.value.length); }, 10);
}

// bấm ra ngoài khung soạn → giữ nội dung (như GSP); bấm đúp vào thẻ chữ → sửa

// Wire Ink Bar, Image Upload/Paste/Drop, Overlay Card Drag & LaTeX Studio Upgrades

// Clipboard Paste (Ctrl+V) & Drag-and-Drop Image onto Stage

export let stageElForDrop;

// Drag / Resize / Edit / Delete Overlay Cards
// v15.4: giới hạn ảnh mới — thu nhỏ tới 60px, phóng to tới 6000px (trước đây tối đa 640px, bị CSS chặn ở 480px)
export const IMG_MIN_W = 60;
export const IMG_MAX_W = 6000;
export function clampImgWidth(w) { return Math.max(IMG_MIN_W, Math.min(IMG_MAX_W, Math.round(w))); }
export let resizingImg = null;
export let draggingCard = null;
export let overlayEl;

// LaTeX Studio Upgrades: Insert Live Measurements + Olympiad Problem/Solution Template

// Khởi tạo: các lệnh có tác dụng phụ của module này, main.js gọi theo thứ tự cố định.
export function __init() {
  document.addEventListener('pointerdown', (e) => {
    if (!state.gspEditorState) return;
    if (e.target.closest('.gsp-editor')) return;
    if (e.target.closest('#canvasOverlayLayer [data-txt-id="' + state.gspEditorState.item.id + '"]')) return;
    closeGspEditor('commit');
  }, true);
  document.getElementById('canvasOverlayLayer').addEventListener('dblclick', (e) => {
    const card = e.target.closest('[data-txt-id]');
    if (!card) return;
    const it = state.canvasAnnotations.texts.find((t) => t.id === card.dataset.txtId);
    if (it) openAddCanvasTextModal(it.x, it.y, it);
  });
  document.getElementById('inkBar').addEventListener('click', (e) => {
    const dot = e.target.closest('[data-ink-col]');
    if (dot) {
      inkState.color = dot.dataset.inkCol;
      document.querySelectorAll('#inkBar .ink-dot').forEach((d) => d.classList.toggle('active', d === dot));
    }
  });
  document.getElementById('inkSizeSlider').addEventListener('input', (e) => {
    const v = Number(e.target.value) || 3;
    if (inkState.eraser) inkState.eraserSize = v; else inkState.size = v;
    scheduler.requestRender();
  });
  document.getElementById('btnInkEraser').addEventListener('click', () => {
    inkState.eraser = !inkState.eraser;
    updateInkBarMode();
    canvas.style.cursor = inkState.eraser ? 'none' : 'crosshair';
  });
  document.getElementById('btnInkRedo').addEventListener('click', () => {
    if (engine.redo()) { syncUI(); scheduler.requestRender(); }
  });
  document.getElementById('btnInkHighlighter').addEventListener('click', (e) => {
    inkState.highlighter = !inkState.highlighter;
    e.currentTarget.classList.toggle('active', inkState.highlighter);
  });
  document.getElementById('btnInkUndo').addEventListener('click', () => {
    // v15.4: dùng Undo chung (cả nét vẽ lẫn nét đã tẩy đều hoàn tác được)
    if (engine.undo()) { syncUI(); markProjectDirty('scene'); scheduler.requestRender(); }
  });
  document.getElementById('btnInkClear').addEventListener('click', () => {
    if (state.canvasAnnotations.inkStrokes.length) engine.pushHistory();
    state.canvasAnnotations.inkStrokes = [];
    markProjectDirty('scene');
    scheduler.requestRender();
    showToast('Đã xóa toàn bộ nét nháp');
  });
  document.getElementById('btnInsertImageTool').addEventListener('click', () => {
    document.getElementById('insertImageInput').click();
  });
  document.getElementById('insertImageInput').addEventListener('change', (e) => {
    const f = e.target.files && e.target.files[0];
    if (f) addImageFromFile(f, 36, 56);
    e.target.value = '';
  });
  window.addEventListener('paste', (e) => {
    if (['INPUT', 'TEXTAREA'].includes(document.activeElement?.tagName)) return;
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const it of items) {
      if (it.type && it.type.startsWith('image/')) {
        const f = it.getAsFile();
        if (f) { e.preventDefault(); addImageFromFile(f, 40, 64); return; }
      }
    }
  });
  stageElForDrop = document.getElementById('stage');
  stageElForDrop.addEventListener('dragover', (e) => {
    if (e.dataTransfer && Array.from(e.dataTransfer.types || []).includes('Files')) e.preventDefault();
  });
  stageElForDrop.addEventListener('drop', (e) => {
    const f = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (f && f.type && f.type.startsWith('image/')) {
      e.preventDefault();
      const r = stageElForDrop.getBoundingClientRect();
      addImageFromFile(f, e.clientX - r.left - 80, e.clientY - r.top - 40);
    }
  });
  overlayEl = document.getElementById('canvasOverlayLayer');
  overlayEl.addEventListener('pointerdown', (e) => {
    const del = e.target.closest('[data-del-card]');
    if (del) {
      const [kind, id] = del.dataset.delCard.split(':');
      engine.mutate(null, () => {
        if (kind === 'img') state.canvasAnnotations.images = state.canvasAnnotations.images.filter((x) => x.id !== id);
        else state.canvasAnnotations.texts = state.canvasAnnotations.texts.filter((x) => x.id !== id);
      });
      renderCanvasOverlayCards();
      markProjectDirty('scene');
      return;
    }
    const rs = e.target.closest('[data-img-rs]');
    if (rs) {
      const [corner, id] = rs.dataset.imgRs.split(':');
      const it = state.canvasAnnotations.images.find((x) => x.id === id);
      const cardEl = rs.closest('.canvas-card');
      const imgEl = cardEl && cardEl.querySelector('img');
      if (it && cardEl && imgEl && !it.locked) {
        const r = imgEl.getBoundingClientRect();
        const ar = it.ar || (imgEl.naturalWidth && imgEl.naturalHeight ? imgEl.naturalWidth / imgEl.naturalHeight : r.width / Math.max(1, r.height));
        resizingImg = { key: 'img-resize:' + Date.now(), it, cardEl, corner, ar, startW: it.w || cardEl.offsetWidth, startH: r.height, startX: e.clientX, startY: e.clientY, origX: it.x, origY: it.y };
        e.preventDefault();
        e.stopPropagation();
      } else if (it && it.locked) {
        showToast('Ảnh đang khóa — bấm hình ổ khóa để mở trước khi đổi cỡ');
      }
      return;
    }
    const sz = e.target.closest('[data-img-sz]');
    if (sz) {
      const [dir, id] = sz.dataset.imgSz.split(':');
      const it = state.canvasAnnotations.images.find((x) => x.id === id);
      if (it) {
        engine.mutate(null, () => { it.w = clampImgWidth((it.w || 260) * (dir === 'plus' ? 1.25 : 0.8)); });
        renderCanvasOverlayCards();
        markProjectDirty('scene');
      }
      return;
    }
    const lk = e.target.closest('[data-img-lock]');
    if (lk) {
      const it = state.canvasAnnotations.images.find((x) => x.id === lk.dataset.imgLock);
      if (it) { engine.mutate(null, () => { it.locked = !it.locked; }); renderCanvasOverlayCards(); markProjectDirty('scene'); }
      return;
    }
    const ts = e.target.closest('[data-txt-sc]');
    if (ts) {
      const [dir, id] = ts.dataset.txtSc.split(':');
      const it = state.canvasAnnotations.texts.find((x) => x.id === id);
      if (it) {
        engine.mutate(null, () => { it.scale = Math.max(0.6, Math.min(8.0, Number(((it.scale || 1) + (dir === 'plus' ? 0.35 : -0.25)).toFixed(2)))); });
        renderCanvasOverlayCards(); markProjectDirty('scene');
      }
      return;
    }
    const ed = e.target.closest('[data-edit-txt]');
    if (ed) {
      const it = state.canvasAnnotations.texts.find((x) => x.id === ed.dataset.editTxt);
      if (it) openAddCanvasTextModal(it.x, it.y, it);
      return;
    }
    const bar = e.target.closest('[data-drag-card]');
    if (bar) {
      const [kind, id] = bar.dataset.dragCard.split(':');
      const arr = kind === 'img' ? state.canvasAnnotations.images : state.canvasAnnotations.texts;
      const item = arr.find((x) => x.id === id);
      if (item && !item.locked) {
        draggingCard = { key: 'card-drag:' + Date.now(), item, startX: e.clientX, startY: e.clientY, origX: item.x, origY: item.y, cardEl: bar.closest('.canvas-card') };
        e.preventDefault();
      }
    }
  });
  window.addEventListener('pointermove', (e) => {
    if (resizingImg) {
      const g = resizingImg;
      const east = g.corner.endsWith('e');
      const north = g.corner.startsWith('n');
      const dx = e.clientX - g.startX;
      const newW = clampImgWidth(g.startW + (east ? dx : -dx));
      const newH = newW / g.ar;
      engine.mutate(g.key, () => {
        g.it.w = newW;
        g.it.x = east ? g.origX : g.origX + (g.startW - newW);
        g.it.y = north ? g.origY + (g.startH - newH) : g.origY;
      });
      g.cardEl.style.width = newW + 'px';
      g.cardEl.style.left = g.it.x + 'px';
      g.cardEl.style.top = g.it.y + 'px';
      return;
    }
    if (!draggingCard) return;
    const dc = draggingCard;
    engine.mutate(dc.key, () => {
      dc.item.x = Math.max(4, dc.origX + (e.clientX - dc.startX));
      dc.item.y = Math.max(4, dc.origY + (e.clientY - dc.startY));
    });
    if (draggingCard.cardEl) {
      draggingCard.cardEl.style.left = `${draggingCard.item.x}px`;
      draggingCard.cardEl.style.top = `${draggingCard.item.y}px`;
    }
  });
  window.addEventListener('pointerup', () => {
    if (resizingImg) { resizingImg = null; renderCanvasOverlayCards(); markProjectDirty('scene'); return; }
    if (draggingCard) { draggingCard = null; markProjectDirty('scene'); }
  });
  document.getElementById('btnLatexInsMeasure').addEventListener('click', () => {
    const lines = [];
    for (const id of engine.order) {
      const n = engine.nodes.get(id);
      if (!n || !n.result.defined) continue;
      const v = n.result.value;
      if (v.kind === 'measure_dist') lines.push(`$${v.name} = ${v.dist.toFixed(2)}$`);
      else if (v.kind === 'measure_angle') lines.push(`$\\widehat{${(v.name || '').replace('∠', '')}} = ${v.isRight ? '90^\\circ' : v.deg.toFixed(1) + '^\\circ'}$`);
    }
    if (!lines.length) { showToast('Chưa có số đo cạnh hoặc góc nào trên hình'); return; }
    const ed = document.getElementById('latexEditor');
    ed.value = (ed.value ? ed.value + '\n' : '') + 'Các số đo trên hình: ' + lines.join(', ') + '.';
    renderStudioPreview();
    showToast(`Đã chèn ${lines.length} số đo vào bài LaTeX`);
  });
  document.getElementById('btnLatexTplProblem').addEventListener('click', () => {
    const ed = document.getElementById('latexEditor');
    const tpl = `**Đề bài.** Cho /tg ABC nội tiếp đường tròn (O).\n\n**Lời giải.** Ta có /tg ABM /dd /tg ACN, suy ra AB/AC = MB/MC.\n\n**Nhận xét.** Có thể mở rộng kết quả bằng phép nghịch đảo tâm A.`;
    ed.value = ed.value ? ed.value + '\n\n' + tpl : tpl;
    renderStudioPreview();
    showToast('Đã chèn khung Đề bài / Lời giải chuẩn Olympiad');
  });
}

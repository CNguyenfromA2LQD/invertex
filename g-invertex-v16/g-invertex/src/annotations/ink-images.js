import { camera, ctx } from '../app/context.js';
import { state } from '../app/state.js';
import { tmpPt1, tmpPt2 } from '../render/renderer.js';
import { resolveCanvasColor } from '../render/axes.js';

// === v13 Phase 4: Free Ink, Paste/Drop Images, Canvas Text/LaTeX & Studio Upgrades ===
state.canvasAnnotations = { inkStrokes: [], images: [], texts: [] };
export const inkState = { color: '#ef4444', size: 3, highlighter: false, eraser: false, eraserSize: 14, cursor: null, erasing: null };
state.activeInkStroke = null;
state.gspEditorState = null; // khung soạn LaTeX nổi đang mở (nếu có)

export function drawFreeInkPass() {
  const strokes = state.canvasAnnotations.inkStrokes;
  if (!strokes || !strokes.length) return;
  for (const st of strokes) {
    if (!st.pts || st.pts.length < 2) continue;
    ctx.save();
    ctx.strokeStyle = resolveCanvasColor(st.color || '#ef4444');
    ctx.lineWidth = st.width || 3;
    ctx.globalAlpha = Number.isFinite(st.alpha) ? st.alpha : 0.92;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    if (st.pts.length === 2) {
      camera.worldToScreen(st.pts[0].x, st.pts[0].y, tmpPt1);
      camera.worldToScreen(st.pts[1].x, st.pts[1].y, tmpPt2);
      ctx.moveTo(tmpPt1.x, tmpPt1.y); ctx.lineTo(tmpPt2.x, tmpPt2.y);
    } else {
      camera.worldToScreen(st.pts[0].x, st.pts[0].y, tmpPt1);
      ctx.moveTo(tmpPt1.x, tmpPt1.y);
      for (let i = 1; i < st.pts.length - 1; i++) {
        camera.worldToScreen(st.pts[i].x, st.pts[i].y, tmpPt1);
        camera.worldToScreen(st.pts[i + 1].x, st.pts[i + 1].y, tmpPt2);
        ctx.quadraticCurveTo(tmpPt1.x, tmpPt1.y, (tmpPt1.x + tmpPt2.x) * 0.5, (tmpPt1.y + tmpPt2.y) * 0.5);
      }
      const lastP = st.pts[st.pts.length - 1];
      camera.worldToScreen(lastP.x, lastP.y, tmpPt1);
      ctx.lineTo(tmpPt1.x, tmpPt1.y);
    }
    ctx.stroke();
    ctx.restore();
  }
}


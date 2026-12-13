import { escapeHtml, sanitizeLabel } from '../app/dom.js';
import { camera, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { asLine } from '../core/math.js';
import { formatLabelHtml, formatLabelSvgTspans, getDashArray, getInfiniteLineScreenEndpoints, getRayScreenEndpoints, tmpPt1, tmpPt2 } from '../render/renderer.js';

import { showToast, syncUI } from '../tools/interaction.js';

// =========================================================================
// 10. EXPORTERS (SVG, Asymptote, TikZ) & MODAL HELPERS
// =========================================================================
export function buildSvgString(bgColor = '#fbfaf5', customCrop = null) {
  const crop = customCrop || (uiState && uiState.cropRect) || null;
  const vx = crop ? crop.x : 0;
  const vy = crop ? crop.y : 0;
  const vw = crop ? Math.max(20, crop.w) : camera.width;
  const vh = crop ? Math.max(20, crop.h) : camera.height;
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${vw.toFixed(0)}" height="${vh.toFixed(0)}" viewBox="${vx.toFixed(1)} ${vy.toFixed(1)} ${vw.toFixed(1)} ${vh.toFixed(1)}">`,
    `  <rect x="${vx.toFixed(1)}" y="${vy.toFixed(1)}" width="${vw.toFixed(1)}" height="${vh.toFixed(1)}" fill="${bgColor}"/>`,
  ];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender) continue;
    const v = n.result.value;
    const dArr = getDashArray(n.style);
    const dash = dArr.length ? ` stroke-dasharray="${dArr.join(',')}"` : '';
    if (v.kind === 'segment') {
      const p1 = camera.worldToScreen(v.p1.x, v.p1.y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(v.p2.x, v.p2.y, { x: 0, y: 0 });
      parts.push(`  <line x1="${p1.x.toFixed(2)}" y1="${p1.y.toFixed(2)}" x2="${p2.x.toFixed(2)}" y2="${p2.y.toFixed(2)}" stroke="${n.style.color}" stroke-width="${n.style.width}" stroke-opacity="${Number.isFinite(n.style.alpha) ? n.style.alpha : 1}"${dash}/>`);
    } else if (v.kind === 'ray') {
      getRayScreenEndpoints(v);
      parts.push(`  <line x1="${tmpPt1.x.toFixed(2)}" y1="${tmpPt1.y.toFixed(2)}" x2="${tmpPt2.x.toFixed(2)}" y2="${tmpPt2.y.toFixed(2)}" stroke="${n.style.color}" stroke-width="${n.style.width}" stroke-opacity="${Number.isFinite(n.style.alpha) ? n.style.alpha : 1}"${dash}/>`);
    } else if (v.kind === 'line') {
      getInfiniteLineScreenEndpoints(v);
      parts.push(`  <line x1="${tmpPt1.x.toFixed(2)}" y1="${tmpPt1.y.toFixed(2)}" x2="${tmpPt2.x.toFixed(2)}" y2="${tmpPt2.y.toFixed(2)}" stroke="${n.style.color}" stroke-width="${n.style.width}" stroke-opacity="${Number.isFinite(n.style.alpha) ? n.style.alpha : 1}"${dash}/>`);
    } else if (v.kind === 'circle') {
      const c = camera.worldToScreen(v.center.x, v.center.y, { x: 0, y: 0 });
      const r = v.radius * camera.scale;
      if (r < 20000) {
        parts.push(`  <circle cx="${c.x.toFixed(2)}" cy="${c.y.toFixed(2)}" r="${r.toFixed(2)}" fill="none" stroke="${n.style.color}" stroke-width="${n.style.width}" stroke-opacity="${Number.isFinite(n.style.alpha) ? n.style.alpha : 1}"${dash}/>`);
      }
    }
  }
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender || n.result.value.kind !== 'polygon') continue;
    const ptsStr = n.result.value.points.map((pt) => {
      const sp = camera.worldToScreen(pt.x, pt.y, { x: 0, y: 0 });
      return `${sp.x.toFixed(2)},${sp.y.toFixed(2)}`;
    }).join(' ');
    const op = Number.isFinite(n.style.opacity) ? n.style.opacity : 0.22;
    parts.push(`  <polygon points="${ptsStr}" fill="${n.style.color || '#1d4ed8'}" fill-opacity="${op.toFixed(2)}" stroke="${n.style.color || '#1d4ed8'}" stroke-opacity="0.55" stroke-width="1.2"/>`);
  }
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender || n.result.value.kind !== 'point') continue;
    const p = camera.worldToScreen(n.result.value.x, n.result.value.y, { x: 0, y: 0 });
    parts.push(`  <circle cx="${p.x.toFixed(2)}" cy="${p.y.toFixed(2)}" r="4" fill="${n.style.color}" stroke="#fbfaf5" stroke-width="1.4"/>`);
    if (uiState.showLabels && !n.style.hideLabel && n.label) {
      const sdx = Number.isFinite(n.style.labelDx) ? n.style.labelDx : 7, sdy = Number.isFinite(n.style.labelDy) ? n.style.labelDy : -6;
      parts.push(`  <text x="${(p.x + sdx).toFixed(2)}" y="${(p.y + sdy).toFixed(2)}" font-family="Georgia, serif" font-style="italic" font-size="14" font-weight="600" fill="#1c1917">${formatLabelSvgTspans(n.label)}</text>`);
    }
  }
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender) continue;
    const v = n.result.value;
    if (v.kind === 'measure_dist') {
      const p1 = camera.worldToScreen(v.p1.x, v.p1.y, { x: 0, y: 0 });
      const p2 = camera.worldToScreen(v.p2.x, v.p2.y, { x: 0, y: 0 });
      const mx = (p1.x + p2.x) * 0.5 + (n.params.offsetX || 0);
      const my = (p1.y + p2.y) * 0.5 + (n.params.offsetY !== undefined ? n.params.offsetY : -14);
      parts.push(`  <text x="${mx.toFixed(2)}" y="${my.toFixed(2)}" text-anchor="middle" font-family="sans-serif" font-size="12" font-weight="600" fill="${n.style.color || '#1e3a8a'}">${v.name} = ${v.dist.toFixed(2)}</text>`);
    } else if (v.kind === 'measure_angle') {
      const pA = camera.worldToScreen(v.a.x, v.a.y, { x: 0, y: 0 });
      const pB = camera.worldToScreen(v.b.x, v.b.y, { x: 0, y: 0 });
      const pC = camera.worldToScreen(v.c.x, v.c.y, { x: 0, y: 0 });
      const angA = Math.atan2(pA.y - pB.y, pA.x - pB.x);
      const angC = Math.atan2(pC.y - pB.y, pC.x - pB.x);
      let diff = angC - angA;
      while (diff <= -Math.PI) diff += Math.PI * 2;
      while (diff > Math.PI) diff -= Math.PI * 2;
      const r = 20;
      const midAng = angA + diff * 0.5;
      const lx = pB.x + Math.cos(midAng) * (r + 14);
      const ly = pB.y + Math.sin(midAng) * (r + 14);
      const txt = v.isRight ? '90°' : `${v.deg.toFixed(1)}°`;
      parts.push(`  <text x="${lx.toFixed(2)}" y="${ly.toFixed(2)}" text-anchor="middle" font-family="sans-serif" font-size="11.5" font-weight="600" fill="${n.style.color || '#b45309'}">${txt}</text>`);
    }
  }
  parts.push('</svg>');
  return parts.join('\n');
}

export function exportSVG() {
  const svgStr = buildSvgString('#fbfaf5');
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'olympiad_diagram.svg'; a.click();
  URL.revokeObjectURL(url);
  showToast('Đã tải xuống olympiad_diagram.svg');
}

export function buildAsymptoteCode() {
  const lines = ['import olympiad;', 'size(10cm);', ''];
  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender) continue;
    const v = n.result.value;
    const dIdx = n.style.dashStyle !== undefined ? n.style.dashStyle : (n.style.dashed ? 2 : 0);
    const dashPen = dIdx === 0 ? '' : dIdx === 3 ? 'dashdotted' : dIdx === 4 ? 'dotted' : 'dashed';
    const penA = Number.isFinite(n.style.alpha) ? n.style.alpha : 1;
    const pen = [dashPen, `linewidth(${((Number(n.style.width) || 1.7) * 0.47).toFixed(2)})`, penA < 1 ? `opacity(${penA.toFixed(2)})` : ''].filter(Boolean).join('+');
    if (v.kind === 'point') {
      lines.push(`pair P_${n.id} = (${v.x.toFixed(4)}, ${v.y.toFixed(4)});`);
      if (n.label && !n.style.hideLabel) lines.push(`dot("$${n.label}$", P_${n.id}, NE);`);
      else lines.push(`dot(P_${n.id});`);
    } else if (v.kind === 'segment') {
      lines.push(`draw((${v.p1.x.toFixed(4)},${v.p1.y.toFixed(4)})--(${v.p2.x.toFixed(4)},${v.p2.y.toFixed(4)}), ${pen});`);
    } else if (v.kind === 'circle') {
      lines.push(`draw(circle((${v.center.x.toFixed(4)},${v.center.y.toFixed(4)}), ${v.radius.toFixed(4)}), ${pen});`);
    } else if (v.kind === 'line' || v.kind === 'ray') {
      const lr = asLine(v);
      if (!lr.defined) continue;
      const l = lr.value;
      const p0 = Math.abs(l.b) > Math.abs(l.a) ? { x: -6, y: -(l.a * -6 + l.c) / l.b } : { x: -(l.b * -6 + l.c) / l.a, y: -6 };
      const p1 = Math.abs(l.b) > Math.abs(l.a) ? { x: 6, y: -(l.a * 6 + l.c) / l.b } : { x: -(l.b * 6 + l.c) / l.a, y: 6 };
      lines.push(`draw((${p0.x.toFixed(4)},${p0.y.toFixed(4)})--(${p1.x.toFixed(4)},${p1.y.toFixed(4)}), ${pen});`);
    }
  }
  return lines.join('\n');
}

export function normalizeTikzHex6(rawColor, fallbackHex = '1E293B') {
  if (!rawColor || typeof rawColor !== 'string') return fallbackHex;
  const c = rawColor.trim();
  const mHex6 = c.match(/^#([0-9a-fA-F]{6})$/);
  if (mHex6) return mHex6[1].toUpperCase();
  const mHex3 = c.match(/^#([0-9a-fA-F]{3})$/);
  if (mHex3) return mHex3[1].split('').map((ch) => ch + ch).join('').toUpperCase();
  const mRgb = c.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)/i);
  if (mRgb) {
    return [mRgb[1], mRgb[2], mRgb[3]]
      .map((v) => Math.max(0, Math.min(255, Number(v) || 0)).toString(16).padStart(2, '0'))
      .join('').toUpperCase();
  }
  return fallbackHex;
}

export function buildTikzCode() {
  const colorSet = new Map();
  const regColor = (rawColor, fallback = '1E293B') => {
    const hex = normalizeTikzHex6(rawColor, fallback);
    const name = `gcol_${hex}`;
    if (!colorSet.has(name)) colorSet.set(name, hex);
    return name;
  };

  const polyLines = [];
  const shapeLines = [];
  const pointLines = [];

  for (const id of engine.order) {
    const n = engine.nodes.get(id);
    if (!n || !n.style.visible || !n.result.defined || n.result.skipRender) continue;
    const v = n.result.value;
    const dIdx = n.style.dashStyle !== undefined ? n.style.dashStyle : (n.style.dashed ? 2 : 0);
    const dashOpt = dIdx === 0 ? '' : dIdx === 1 ? 'dash pattern=on 6pt off 2.5pt' : dIdx === 2 ? 'dashed' : dIdx === 3 ? 'dash dot' : 'dotted';
    const lw = Number(n.style.width) || Number(n.style.lineWidth) || 0;
    const strokeA = Number.isFinite(n.style.alpha) ? n.style.alpha : 1;
    const lwOpt = [lw > 0 ? `line width=${(lw * 0.55).toFixed(2)}pt` : '', strokeA < 1 ? `draw opacity=${strokeA.toFixed(2)}` : ''].filter(Boolean).join(', ');

    if (v.kind === 'polygon' && Array.isArray(v.points) && v.points.length >= 3) {
      const cname = regColor(n.style.color, '2563EB');
      const alpha = Number.isFinite(Number(n.style.fillAlpha)) ? Number(n.style.fillAlpha) : 0.16;
      const pathStr = v.points.map((pt) => `(${pt.x.toFixed(3)},${pt.y.toFixed(3)})`).join(' -- ');
      polyLines.push(`  \\fill[${cname}, fill opacity=${alpha.toFixed(2)}] ${pathStr} -- cycle;`);
    } else if (v.kind === 'locus' && Array.isArray(v.polylines)) {
      const cname = regColor(n.style.color, '7C3AED');
      const opts = [`color=${cname}`, lwOpt || 'line width=0.9pt', dashOpt].filter(Boolean).join(', ');
      for (const poly of v.polylines) {
        if (!poly || poly.length < 2) continue;
        const ptsStr = poly.map((pt) => `(${pt.x.toFixed(3)},${pt.y.toFixed(3)})`).join(' -- ');
        shapeLines.push(`  \\draw[${opts}] ${ptsStr};`);
      }
    } else if (v.kind === 'segment') {
      const cname = regColor(n.style.color, '1E293B');
      const opts = [`color=${cname}`, lwOpt, dashOpt].filter(Boolean).join(', ');
      shapeLines.push(`  \\draw[${opts}] (${v.p1.x.toFixed(3)},${v.p1.y.toFixed(3)}) -- (${v.p2.x.toFixed(3)},${v.p2.y.toFixed(3)});`);
    } else if (v.kind === 'circle') {
      const cname = regColor(n.style.color, '2563EB');
      const opts = [`color=${cname}`, lwOpt, dashOpt].filter(Boolean).join(', ');
      shapeLines.push(`  \\draw[${opts}] (${v.center.x.toFixed(3)},${v.center.y.toFixed(3)}) circle (${v.radius.toFixed(3)});`);
    } else if (v.kind === 'line' || v.kind === 'ray') {
      const lr = asLine(v);
      if (!lr.defined) continue;
      const l = lr.value;
      const cname = regColor(n.style.color, '1E293B');
      const opts = [`color=${cname}`, lwOpt, dashOpt].filter(Boolean).join(', ');
      const p0 = Math.abs(l.b) > Math.abs(l.a) ? { x: -6, y: -(l.a * -6 + l.c) / l.b } : { x: -(l.b * -6 + l.c) / l.a, y: -6 };
      const p1 = Math.abs(l.b) > Math.abs(l.a) ? { x: 6, y: -(l.a * 6 + l.c) / l.b } : { x: -(l.b * 6 + l.c) / l.a, y: 6 };
      shapeLines.push(`  \\draw[${opts}] (${p0.x.toFixed(3)},${p0.y.toFixed(3)}) -- (${p1.x.toFixed(3)},${p1.y.toFixed(3)});`);
    } else if (v.kind === 'point') {
      const cname = regColor(n.style.color, '0F172A');
      const lbl = n.label && !n.style.hideLabel ? ` node[above right, text=${cname}] {$${n.label}$}` : '';
      pointLines.push(`  \\fill[${cname}] (${v.x.toFixed(3)},${v.y.toFixed(3)}) circle (1.5pt)${lbl};`);
    }
  }

  const out = [
    '% Yêu cầu khai báo trong phần preamble: \\usepackage{tikz,xcolor}',
    '\\begin{tikzpicture}[scale=1]',
  ];
  for (const [name, hex] of colorSet.entries()) {
    out.push(`  \\definecolor{${name}}{HTML}{${hex}}`);
  }
  if (polyLines.length) out.push(...polyLines);
  if (shapeLines.length) out.push(...shapeLines);
  if (pointLines.length) out.push(...pointLines);
  out.push('\\end{tikzpicture}');
  return out.join('\n');
}

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Đã sao chép vào bộ nhớ tạm!')).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

export function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast('Đã sao chép vào bộ nhớ tạm!'); } catch (_) {}
  document.body.removeChild(ta);
}

export function openRenameModal(node) {
  // Một hàm lưu tên duy nhất cho cả nút "Lưu tên" và phím Enter; có bước Undo.
  const commitRename = () => {
    const rawVal = sanitizeLabel(document.getElementById('renameInput').value.trim());
    const uniqueVal = rawVal ? engine.resolveUniqueLabel(rawVal, node.id) : '';
    engine.mutate(`rename:${node.id}`, () => {
      node.label = uniqueVal;
      node.style.hideLabel = !uniqueVal;
    });
    if (rawVal && uniqueVal !== rawVal) showToast(`Tên "${rawVal}" đã tồn tại → tự đổi thành "${uniqueVal}"`);
    syncUI(); scheduler.requestRender();
    closeModal();
  };
  openModal(
    `Đổi tên đối tượng`,
    `<p>Nhập tên mới (hỗ trợ chỉ số dưới kiểu <code>A_{1}</code>, <code>M_{a}</code>, <code>I_{a}*</code> — để trống nếu muốn ẩn tên):</p>
     <input type="text" id="renameInput" class="expr-input" value="${escapeHtml(node.label || '')}" placeholder="Ví dụ: A_{1}, M', I_{a}" />
     <div class="label-preview" id="renamePreview">${formatLabelHtml(node.label || '') || '<span style="color:var(--muted);font-size:var(--fs-sm);font-style:normal;">(không hiển thị tên)</span>'}</div>`,
    [
      {
        label: 'Lưu tên',
        primary: true,
        onClick: () => commitRename(),
      },
      { label: 'Hủy', onClick: closeModal },
    ]
  );
  const inp = document.getElementById('renameInput');
  const prev = document.getElementById('renamePreview');
  inp.focus(); inp.select();
  inp.addEventListener('input', () => {
    const v = inp.value.trim();
    prev.innerHTML = v ? formatLabelHtml(v) : '<span style="color:var(--muted);font-size:var(--fs-sm);font-style:normal;">(không hiển thị tên)</span>';
  });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitRename();
    }
  });
}

export function openModal(title, bodyHtml, buttons) {
  document.getElementById('modalTitle').textContent = title;
  document.getElementById('modalBody').innerHTML = bodyHtml;
  const foot = document.getElementById('modalFoot');
  foot.innerHTML = '';
  for (const b of buttons) {
    const btn = document.createElement('button');
    btn.className = 'btn ' + (b.primary ? 'primary' : '');
    btn.textContent = b.label;
    btn.addEventListener('click', b.onClick);
    foot.appendChild(btn);
  }
  document.getElementById('modalBackdrop').classList.add('open');
}

export function closeModal() {
  document.getElementById('modalBackdrop').classList.remove('open');
}


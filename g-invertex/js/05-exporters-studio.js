'use strict';

// =========================================================================
// 10. EXPORTERS (SVG, Asymptote, TikZ) & MODAL HELPERS
// =========================================================================
function buildSvgString(bgColor = '#fbfaf5', customCrop = null) {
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

function exportSVG() {
  const svgStr = buildSvgString('#fbfaf5');
  const blob = new Blob([svgStr], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'olympiad_diagram.svg'; a.click();
  URL.revokeObjectURL(url);
  showToast('Đã tải xuống olympiad_diagram.svg');
}

function buildAsymptoteCode() {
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

function normalizeTikzHex6(rawColor, fallbackHex = '1E293B') {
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

function buildTikzCode() {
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

function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(() => showToast('Đã sao chép vào bộ nhớ tạm!')).catch(() => fallbackCopy(text));
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  const ta = document.createElement('textarea');
  ta.value = text;
  document.body.appendChild(ta);
  ta.select();
  try { document.execCommand('copy'); showToast('Đã sao chép vào bộ nhớ tạm!'); } catch (_) {}
  document.body.removeChild(ta);
}

function openRenameModal(node) {
  openModal(
    `Đổi tên đối tượng`,
    `<p>Nhập tên mới (hỗ trợ chỉ số dưới kiểu <code>A_{1}</code>, <code>M_{a}</code>, <code>I_{a}*</code> — để trống nếu muốn ẩn tên):</p>
     <input type="text" id="renameInput" class="expr-input" value="${node.label || ''}" placeholder="Ví dụ: A_{1}, M', I_{a}" />
     <div class="label-preview" id="renamePreview">${formatLabelHtml(node.label || '') || '<span style="color:var(--muted);font-size:var(--fs-sm);font-style:normal;">(không hiển thị tên)</span>'}</div>`,
    [
      {
        label: 'Lưu tên',
        primary: true,
        onClick: () => {
          const rawVal = document.getElementById('renameInput').value.trim();
          const uniqueVal = rawVal ? engine.resolveUniqueLabel(rawVal, node.id) : '';
          node.label = uniqueVal;
          node.style.hideLabel = !uniqueVal;
          if (rawVal && uniqueVal !== rawVal) showToast(`Tên "${rawVal}" đã tồn tại → tự đổi thành "${uniqueVal}"`);
          syncUI(); scheduler.requestRender();
          closeModal();
        },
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
      const rawVal = inp.value.trim();
      const uniqueVal = rawVal ? engine.resolveUniqueLabel(rawVal, node.id) : '';
      node.label = uniqueVal;
      node.style.hideLabel = !uniqueVal;
      if (rawVal && uniqueVal !== rawVal) showToast(`Tên "${rawVal}" đã tồn tại → tự đổi thành "${uniqueVal}"`);
      syncUI(); scheduler.requestRender();
      closeModal();
    }
  });
}

function openModal(title, bodyHtml, buttons) {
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

function closeModal() {
  document.getElementById('modalBackdrop').classList.remove('open');
}

// =========================================================================
// 11. WIRE ALL CONTROLS & RESPONSIVE CANVAS RESIZE
// =========================================================================
document.querySelectorAll('.tool-btn').forEach((btn) => {
  btn.addEventListener('click', () => { if (btn.dataset.tool) setTool(btn.dataset.tool); });
});

document.querySelectorAll('.tool-group-header').forEach((hdr) => {
  hdr.addEventListener('click', () => {
    const g = hdr.dataset.toggleGroup;
    toolboxConfig.collapsedGroups[g] = !toolboxConfig.collapsedGroups[g];
    saveToolboxConfig();
    applyToolboxConfig();
  });
});

document.getElementById('presetSelect').addEventListener('change', (e) => loadPreset(e.target.value));

function setSidebarOpen(open) {
  const sb = document.getElementById('sidebar');
  const bd = document.getElementById('sidebarBackdrop');
  sb.classList.toggle('collapsed', !open);
  bd.classList.toggle('open', open && window.innerWidth <= 780);
  document.getElementById('mobTools').classList.toggle('active', open);
  resizeCanvas();
}

document.getElementById('btnToggleTools').addEventListener('click', () => {
  setSidebarOpen(document.getElementById('sidebar').classList.contains('collapsed'));
});
document.getElementById('sidebarBackdrop').addEventListener('click', () => setSidebarOpen(false));
document.getElementById('btnCustomizeTools').addEventListener('click', openCustomizeToolboxModal);
document.getElementById('btnSidebarCustomize').addEventListener('click', openCustomizeToolboxModal);
document.getElementById('btnFinishSession').addEventListener('click', clearInvSession);

document.getElementById('mobMove').addEventListener('click', () => setTool('move'));
document.getElementById('mobSketch').addEventListener('click', () => setTool('smart_sketch'));
document.getElementById('mobUndo').addEventListener('click', () => {
  if (engine.undo()) { syncUI(); scheduler.requestRender(); }
});
document.getElementById('mobTools').addEventListener('click', () => {
  setSidebarOpen(document.getElementById('sidebar').classList.contains('collapsed'));
});
document.getElementById('mobReset').addEventListener('click', () => {
  camera.cx = 0; camera.cy = 0; camera.scale = 55;
  syncUI(); scheduler.requestRender();
});

document.getElementById('btnUndo').addEventListener('click', () => {
  if (engine.undo()) { syncUI(); scheduler.requestRender(); }
});
document.getElementById('btnRedo').addEventListener('click', () => {
  if (engine.redo()) { syncUI(); scheduler.requestRender(); }
});

// --- GeoGebra-Style Quick Style Popover Controller ---
const DASH_SVG_ICONS = [
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="10,4"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="6,4"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="8,3,2,3"/></svg>',
  '<svg width="34" height="8" viewBox="0 0 34 8"><line x1="1" y1="4" x2="33" y2="4" stroke="currentColor" stroke-width="2" stroke-dasharray="2,3.5"/></svg>',
];

function initStylePopoverDOM() {
  const sw = document.getElementById('popSwatches');
  sw.innerHTML = OLYMPIAD_COLORS.map((c) =>
    `<button type="button" class="swatch-btn" data-hex="${c.hex}" title="${c.name}" style="background:${c.hex};"></button>`
  ).join('');
  const ds = document.getElementById('popDashes');
  ds.innerHTML = DASH_SVG_ICONS.map((svg, idx) =>
    `<button type="button" class="dash-btn" data-dash-idx="${idx}" title="Kiểu nét mức ${idx}">${svg}</button>`
  ).join('');
}

function openStylePopover(node, sx, sy) {
  uiState.popoverNodeId = node.id;
  const pop = document.getElementById('stylePopover');
  const opRow = document.getElementById('popOpacityRow');
  const opSlider = document.getElementById('popOpacitySlider');
  const opVal = document.getElementById('popOpacityVal');
  if (opRow && opSlider && opVal) {
    const isPoly = node.result && node.result.defined && node.result.value.kind === 'polygon';
    opRow.hidden = !isPoly;
    if (isPoly) {
      const pct = Math.round((Number.isFinite(node.style.opacity) ? node.style.opacity : 0.22) * 100);
      opSlider.value = String(pct);
      opVal.textContent = pct + '%';
    }
  }
  const nameInp = document.getElementById('popNameInput');
  nameInp.value = node.label || '';

  const isPoint = node.result.defined && node.result.value.kind === 'point';
  const wSlider = document.getElementById('popWidthSlider');
  const aSlider = document.getElementById('popAlphaSlider');
  document.getElementById('popWidthLabel').textContent = isPoint ? 'Cỡ điểm' : 'Độ dày nét';
  wSlider.min = isPoint ? '2' : '0.5';
  wSlider.max = isPoint ? '12' : '8';
  const curW = isPoint ? (Number.isFinite(node.style.size) ? node.style.size : defaultPointSize(node)) : (Number(node.style.width) || 1.7);
  wSlider.value = String(curW);
  document.getElementById('popWidthVal').textContent = String(curW);
  const curA = Math.round((Number.isFinite(node.style.alpha) ? node.style.alpha : 1) * 100);
  aSlider.value = String(curA);
  document.getElementById('popAlphaVal').textContent = curA + '%';
  document.getElementById('popDashes').style.display = isPoint ? 'none' : 'grid';

  const curDash = node.style.dashStyle !== undefined ? node.style.dashStyle : (node.style.dashed ? 2 : 0);
  document.querySelectorAll('#popSwatches .swatch-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.hex.toLowerCase() === (node.style.color || '').toLowerCase());
  });
  document.querySelectorAll('#popDashes .dash-btn').forEach((b) => {
    b.classList.toggle('active', Number(b.dataset.dashIdx) === curDash);
  });
  const lblShown = !node.style.hideLabel && Boolean(node.label);
  document.getElementById('popToggleLabel').classList.toggle('active', lblShown);

  pop.classList.add('open');
  refreshPopCoords();
  const popW = 248, popH = pop.offsetHeight || (isPoint ? 220 : 268);
  const left = Math.max(8, Math.min(camera.width - popW - 8, sx + 14));
  const top = Math.max(48, Math.min(camera.height - popH - 8, sy - 20));
  pop.style.left = left + 'px';
  pop.style.top = top + 'px';
  scheduler.requestRender();
}

// ---- Toạ độ & phương trình (chỉ hiện khi bật trục Oxy) ----
function fmtCoord(v) {
  if (!Number.isFinite(v)) return '?';
  let t = (Math.abs(v) < 5e-7 ? 0 : v).toFixed(3).replace(/\.?0+$/, '');
  return t === '-0' ? '0' : t;
}
function signedTerm(v, sym, first) {
  if (Math.abs(v) < 5e-7) return '';
  const abs = fmtCoord(Math.abs(v));
  const coef = abs === '1' && sym ? '' : abs;
  const body = coef + sym;
  return first ? (v < 0 ? '−' : '') + body : (v < 0 ? ' − ' : ' + ') + body;
}
function lineEquationParts(a, b, c) {
  // Quy về hệ số nguyên nhỏ nhất nếu có (vd 0.8x+0.6y−2=0 → 4x+3y−10=0), hệ số đầu dương
  const m0 = Math.max(Math.abs(a), Math.abs(b));
  if (m0 > 1e-12) {
    const n = [a / m0, b / m0, c / m0];
    for (let k = 1; k <= 120; k++) {
      if (n.every((v) => Math.abs(v * k - Math.round(v * k)) < 1e-6)) { [a, b, c] = n.map((v) => Math.round(v * k)); break; }
    }
  }
  if (a < -1e-12 || (Math.abs(a) <= 1e-12 && b < 0)) { a = -a; b = -b; c = -c; }
  let terms = '', first = true;
  for (const [v, s] of [[a, 'x'], [b, 'y']]) {
    const t = signedTerm(v, s, first);
    if (t) { terms += t; first = false; }
  }
  const cT = signedTerm(c, '', first);
  const general = (terms + cT || '0') + ' = 0';
  let slope = '';
  if (Math.abs(b) > 1e-9) {
    const m = -a / b, q = -c / b;
    const mT = Math.abs(m) < 5e-7 ? '' : (fmtCoord(m) === '1' ? 'x' : fmtCoord(m) === '-1' ? '−x' : fmtCoord(m).replace('-', '−') + 'x');
    const qT = Math.abs(q) < 5e-7 ? '' : (mT ? (q < 0 ? ' − ' : ' + ') + fmtCoord(Math.abs(q)) : fmtCoord(q).replace('-', '−'));
    slope = 'y = ' + ((mT + qT) || '0');
  } else slope = 'x = ' + fmtCoord(-c / a).replace('-', '−');
  return { general: general.replace(/-/g, '−'), slope };
}
function describeNodeCoords(node) {
  if (!node || !node.result || !node.result.defined) return '';
  const f = getOxyFrame();
  const v = node.result.value;
  const row = (k, t) => `<div><span class="pc-k">${k}</span> <code>${t}</code></div>`;
  const pt = (x, y) => `(${fmtCoord(x)}; ${fmtCoord(y)})`.replace(/-/g, '−');
  const loc = (p) => worldToOxy(f, p.x, p.y);
  // phương trình đường thẳng world a x + b y + c = 0 → trong hệ Oxy
  const lineLocal = (a, b, c) => ({ a: f.s * (a * f.ux + b * f.uy), b: f.s * (-a * f.uy + b * f.ux), c: a * f.ox + b * f.oy + c });
  let head = '';
  if (f.custom) head = `<div class="pc-frame">Hệ Oxy: O = ${f.originLabel}${f.dirLabel ? `, Ox hướng ${f.dirLabel}` : ''}${f.s !== 1 ? ` · 1 đơn vị = ${fmtCoord(f.s)}` : ''}</div>`;
  if (v.kind === 'point') { const q = loc(v); return head + row('Toạ độ', pt(q.x, q.y)); }
  if (v.kind === 'circle') {
    const c = loc(v.center), r = v.radius / f.s, h = c.x, k = c.y;
    const sq = (cc, t) => (Math.abs(cc) < 5e-7 ? `${t}²` : `(${t}${cc > 0 ? ' − ' : ' + '}${fmtCoord(Math.abs(cc))})²`);
    const D = -2 * h, E = -2 * k, F = h * h + k * k - r * r;
    const lin = signedTerm(D, 'x', false) + signedTerm(E, 'y', false) + signedTerm(F, '', false);
    return head + row('Tâm', pt(h, k)) + row('Bán kính', fmtCoord(r))
      + row('Phương trình', `${sq(h, 'x')} + ${sq(k, 'y')} = ${fmtCoord(r * r)}`)
      + row('Khai triển', `x² + y²${lin.replace(/-/g, '−')} = 0`);
  }
  let L, extra = '';
  if (v.kind === 'line') L = lineLocal(v.a, v.b, v.c);
  else if (v.kind === 'segment' || v.kind === 'ray') {
    const p1 = v.kind === 'segment' ? v.p1 : v.origin, p2 = v.kind === 'segment' ? v.p2 : v.through;
    const W = lineFromTwoPoints(p1, p2);
    if (!W.defined) return '';
    L = lineLocal(W.value.a, W.value.b, W.value.c);
    const q1 = loc(p1), q2 = loc(p2);
    extra = row(v.kind === 'segment' ? 'Đầu mút' : 'Gốc tia', v.kind === 'segment' ? `${pt(q1.x, q1.y)} — ${pt(q2.x, q2.y)}` : pt(q1.x, q1.y));
    if (v.kind === 'segment') extra += row('Độ dài', fmtCoord(Math.hypot(q2.x - q1.x, q2.y - q1.y)));
  } else return '';
  const eq = lineEquationParts(L.a, L.b, L.c);
  return head + row('Tổng quát', eq.general) + row('Dạng', eq.slope) + extra;
}
function refreshPopCoords() {
  const box = document.getElementById('popCoords');
  if (!box) return;
  const node = uiState.popoverNodeId ? engine.nodes.get(uiState.popoverNodeId) : null;
  const html = node && uiState.showAxes ? describeNodeCoords(node) : '';
  if (!html) { if (!box.hidden) { box.hidden = true; box.innerHTML = ''; } return; }
  if (box.innerHTML !== html) box.innerHTML = html;
  box.hidden = false;
}
setInterval(() => { if (uiState.popoverNodeId) refreshPopCoords(); }, 200);

function closeStylePopover() {
  if (!uiState.popoverNodeId) return;
  uiState.popoverNodeId = null;
  document.getElementById('stylePopover').classList.remove('open');
  scheduler.requestRender();
}

initStylePopoverDOM();

document.getElementById('popCloseBtn').addEventListener('click', closeStylePopover);
document.getElementById('popNameInput').addEventListener('input', (e) => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const val = e.target.value.trim();
  n.label = val;
  n.style.hideLabel = !val;
  document.getElementById('popToggleLabel').classList.toggle('active', Boolean(val));
  syncUI(); scheduler.requestRender();
});
document.getElementById('popNameInput').addEventListener('change', (e) => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const rawVal = e.target.value.trim();
  if (!rawVal) return;
  const uniqueVal = engine.resolveUniqueLabel(rawVal, n.id);
  if (uniqueVal !== rawVal) {
    n.label = uniqueVal;
    e.target.value = uniqueVal;
    showToast(`Tên "${rawVal}" đã tồn tại → tự đổi thành "${uniqueVal}"`);
    syncUI(); scheduler.requestRender();
  }
});
function defaultPointSize(node) {
  return node.type === 'free_point' || node.type === 'point_on_object' ? 5.2 : 3.9;
}
document.getElementById('popWidthSlider').addEventListener('input', (e) => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const v = Number(e.target.value);
  const isPoint = n.result.defined && n.result.value.kind === 'point';
  if (isPoint) n.style.size = v; else n.style.width = v;
  document.getElementById('popWidthVal').textContent = String(v);
  markProjectDirty('scene');
  scheduler.requestRender();
});
document.getElementById('popAlphaSlider').addEventListener('input', (e) => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const pct = Math.max(10, Math.min(100, Number(e.target.value) || 100));
  n.style.alpha = pct / 100;
  document.getElementById('popAlphaVal').textContent = pct + '%';
  markProjectDirty('scene');
  scheduler.requestRender();
});
document.getElementById('popOpacitySlider').addEventListener('input', (e) => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const pct = Math.max(5, Math.min(90, Number(e.target.value) || 22));
  n.style.opacity = pct / 100;
  document.getElementById('popOpacityVal').textContent = pct + '%';
  markProjectDirty('scene');
  scheduler.requestRender();
});
document.getElementById('popSwatches').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-hex]');
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!b || !n) return;
  n.style.color = b.dataset.hex;
  document.querySelectorAll('#popSwatches .swatch-btn').forEach((x) => x.classList.toggle('active', x === b));
  syncUI(); scheduler.requestRender();
});
document.getElementById('popDashes').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-dash-idx]');
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!b || !n) return;
  const idx = Number(b.dataset.dashIdx);
  n.style.dashStyle = idx;
  n.style.dashed = idx > 0;
  document.querySelectorAll('#popDashes .dash-btn').forEach((x) => x.classList.toggle('active', x === b));
  syncUI(); scheduler.requestRender();
});
document.getElementById('popToggleLabel').addEventListener('click', () => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  const shown = !n.style.hideLabel && Boolean(n.label);
  if (shown) {
    n.style.hideLabel = true;
  } else {
    if (!n.label) {
      const k = n.result.value.kind;
      n.label = engine.nextLabel(k === 'point' ? 'point' : k === 'circle' ? 'circle' : 'line');
      document.getElementById('popNameInput').value = n.label;
    }
    n.style.hideLabel = false;
  }
  document.getElementById('popToggleLabel').classList.toggle('active', !n.style.hideLabel);
  syncUI(); scheduler.requestRender();
});
document.getElementById('popHideObj').addEventListener('click', () => {
  const n = engine.nodes.get(uiState.popoverNodeId);
  if (!n) return;
  n.style.visible = false;
  closeStylePopover();
  syncUI(); scheduler.requestRender();
  showToast(`Đã ẩn ${n.label || n.type} (dùng 👁 Ẩn/hiện hình để hiện lại)`);
});
document.getElementById('popDelObj').addEventListener('click', () => {
  const id = uiState.popoverNodeId;
  if (!id) return;
  closeStylePopover();
  engine.deleteNode(id);
  syncUI(); scheduler.requestRender();
});

document.getElementById('btnSketchMode').addEventListener('click', (e) => {
  uiState.sketchStyle = !uiState.sketchStyle;
  e.currentTarget.classList.toggle('active', uiState.sketchStyle);
  e.currentTarget.textContent = uiState.sketchStyle ? '✎ Nét thô' : '⎯ Nét mượt';
  try { localStorage.setItem('olympiad_dgs_sketch_style', uiState.sketchStyle ? '1' : '0'); } catch (_) {}
  if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
  scheduler.requestRender();
});

document.getElementById('btnDraftingAnim').addEventListener('click', (e) => {
  uiState.draftingAnim = !uiState.draftingAnim;
  e.currentTarget.classList.toggle('active', uiState.draftingAnim);
  try { localStorage.setItem('olympiad_dgs_drafting_anim', uiState.draftingAnim ? '1' : '0'); } catch (_) {}
  if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
  showToast(uiState.draftingAnim ? 'Đã bật chế độ Vẽ dựng hình trên giấy' : 'Đã tắt hoạt ảnh dựng hình (vẽ tức thì)');
});

document.getElementById('btnGrid').addEventListener('click', (e) => {
  uiState.showGrid = !uiState.showGrid;
  e.currentTarget.classList.toggle('active', uiState.showGrid);
  scheduler.requestRender();
});

document.getElementById('btnLabels').addEventListener('click', (e) => {
  uiState.showLabels = !uiState.showLabels;
  e.currentTarget.classList.toggle('active', uiState.showLabels);
  scheduler.requestRender();
});

document.getElementById('btnResetView').addEventListener('click', () => {
  camera.cx = 0; camera.cy = 0; camera.scale = 55;
  syncUI(); scheduler.requestRender();
});

document.getElementById('btnObjects').addEventListener('click', () => {
  document.getElementById('drawer').classList.toggle('hidden');
  syncUI();
  resizeCanvas();
});
document.getElementById('btnCloseDrawer').addEventListener('click', () => {
  document.getElementById('drawer').classList.add('hidden');
  resizeCanvas();
});

document.getElementById('objList').addEventListener('input', (e) => {
  const inp = e.target.closest('input[data-act="color"]');
  if (!inp) return;
  const n = engine.nodes.get(inp.dataset.id);
  if (n) { n.style.color = inp.value; scheduler.requestRender(); }
});

document.getElementById('objList').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-act]');
  if (!btn) return;
  const id = btn.dataset.id;
  const n = engine.nodes.get(id);
  if (!n) return;
  if (btn.dataset.act === 'vis') {
    n.style.visible = !n.style.visible;
    syncUI(); scheduler.requestRender();
  } else if (btn.dataset.act === 'dash') {
    const cur = n.style.dashStyle !== undefined ? n.style.dashStyle : (n.style.dashed ? 2 : 0);
    n.style.dashStyle = (cur + 1) % 5;
    n.style.dashed = n.style.dashStyle > 0;
    syncUI(); scheduler.requestRender();
  } else if (btn.dataset.act === 'del') {
    engine.deleteNode(id);
    syncUI(); scheduler.requestRender();
  } else if (btn.dataset.act === 'rename') {
    openRenameModal(n);
  }
});

document.getElementById('btnExportSvg').addEventListener('click', exportSVG);

document.getElementById('btnExportAsy').addEventListener('click', () => {
  const code = buildAsymptoteCode();
  openModal(
    'Xuất mã Asymptote (.asy)',
    `<p>Dán đoạn mã dưới đây vào trình biên dịch Asymptote hoặc bài đăng AoPS/LaTeX:</p>
     <textarea class="code-box" id="asyCodeArea" readonly></textarea>`,
    [
      { label: 'Sao chép mã', primary: true, onClick: () => copyText(code) },
      { label: 'Đóng', onClick: closeModal },
    ]
  );
  document.getElementById('asyCodeArea').value = code;
});

document.getElementById('btnExportTikz').addEventListener('click', () => {
  const code = buildTikzCode();
  openModal(
    'Xuất mã TikZ (LaTeX)',
    `<p>Dán đoạn mã dưới đây vào tài liệu LaTeX (cần gói <code>\\usepackage{tikz}</code>):</p>
     <textarea class="code-box" id="tikzCodeArea" readonly></textarea>`,
    [
      { label: 'Sao chép mã', primary: true, onClick: () => copyText(code) },
      { label: 'Đóng', onClick: closeModal },
    ]
  );
  document.getElementById('tikzCodeArea').value = code;
});

document.getElementById('btnCloseModal').addEventListener('click', closeModal);
document.getElementById('modalBackdrop').addEventListener('click', (e) => {
  if (e.target.id === 'modalBackdrop') closeModal();
});

window.addEventListener('keydown', (e) => {
  if (document.getElementById('modalBackdrop').classList.contains('open')) {
    if (e.key === 'Escape') closeModal();
    return;
  }
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    if (engine.undo()) { syncUI(); scheduler.requestRender(); }
  } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
    e.preventDefault();
    if (engine.redo()) { syncUI(); scheduler.requestRender(); }
  } else if ((e.key === 'Delete' || e.key === 'Backspace') && !['INPUT', 'TEXTAREA', 'SELECT'].includes(document.activeElement?.tagName)) {
    if (uiState.multiSelected.size > 0) {
      e.preventDefault();
      deleteMultiSelected();
    }
  } else if (e.key === 'Escape') {
    if (uiState.tool === 'toggle_vis' || uiState.tool === 'set_oxy') { setTool('move'); return; }
    uiState.selection = [];
    uiState.multiSelected.clear();
    uiState.marquee.active = false;
    if (uiState.visDrag) uiState.visDrag.active = false;
    uiState.cropMode.active = false;
    uiState.cropMode.dragging = false;
    updateBulkDeleteBtn();
    uiState.sketching = false;
    uiState.sketchPts = [];
    uiState.sketchTouchedIds.clear();
    clearInvSession();
    closeStylePopover();
    updateHint();
    scheduler.requestRender();
  }
});

function resizeCanvas() {
  const stage = document.getElementById('stage');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // Dùng clientWidth/clientHeight (kích thước nội bộ trước CSS rotate) để giữ chuẩn tỉ lệ 1:1 khi xoay ngang
  camera.width = Math.max(100, stage.clientWidth || 300);
  camera.height = Math.max(100, stage.clientHeight || 200);
  canvas.width = Math.round(camera.width * dpr);
  canvas.height = Math.round(camera.height * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  scheduler.requestRender();
}

// =========================================================================
// 12. ORIENTATION LOCK CONTROLLER (AUTO / LANDSCAPE / PORTRAIT)
// =========================================================================
let orientationMode = 'auto';

function applyOrientationMode(mode) {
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

document.getElementById('orientationSelect').addEventListener('change', (e) => {
  applyOrientationMode(e.target.value);
  const txt = e.target.value === 'landscape' ? 'Đã cố định màn hình Ngang'
    : e.target.value === 'portrait' ? 'Đã cố định màn hình Dọc' : 'Chế độ xoay Tự động';
  showToast(txt);
});

window.addEventListener('orientationchange', () => applyOrientationMode(orientationMode));

// =========================================================================
// 13. OLYMPIAD LATEX COMPILER & PDF STUDIO (HÌNH HỌC · SỐ HỌC · GIẢI TÍCH)
// =========================================================================
function expandOlympiadMacros(text) {
  return text
    .replace(/\/tg(?![A-Za-z])/gi, '\\triangle')
    .replace(/\/dd(?![A-Za-z])/gi, '\\sim')
    .replace(/\/ss(?![A-Za-z])/gi, '\\parallel')
    .replace(/\/vg(?![A-Za-z])/gi, '\\perp')
    .replace(/\/pt(?![A-Za-z])/gi, '\\mathcal{P}')
    .replace(/\/goc(?![A-Za-z])/gi, '\\widehat')
    .replace(/\/ch(?![A-Za-z])/gi, '\\mid')
    .replace(/\/kch(?![A-Za-z])/gi, '\\nmid')
    .replace(/\/mod(?![A-Za-z])/gi, '\\equiv \\pmod{m}')
    .replace(/\/lim(?![A-Za-z])/gi, '\\lim_{x \\to \\infty}')
    .replace(/\/tp(?![A-Za-z])/gi, '\\int_{a}^{b} f(x)\\,dx')
    .replace(/\/sum(?![A-Za-z])/gi, '\\sum_{i=1}^{n}')
    .replace(/\/prod(?![A-Za-z])/gi, '\\prod_{i=1}^{n}')
    .replace(/\/can(?![A-Za-z])/gi, '\\sqrt')
    // Toán tử gõ tự nhiên -> lệnh LaTeX chuẩn
    .replace(/<=>/g, '\\Leftrightarrow ')
    .replace(/=>/g, '\\Rightarrow ')
    .replace(/->/g, '\\to ')
    .replace(/>=/g, '\\ge ')
    .replace(/<=/g, '\\le ')
    .replace(/!=/g, '\\neq ')
    .replace(/~=/g, '\\approx ')
    .replace(/\+-/g, '\\pm ')
    // Ký hiệu Unicode đã tự đổi live -> lệnh LaTeX chuẩn khi xuất .tex / render
    .replace(/△/g, '\\triangle ')
    .replace(/∼/g, '\\sim ')
    .replace(/∥/g, '\\parallel ')
    .replace(/⊥/g, '\\perp ')
    .replace(/∣/g, '\\mid ')
    .replace(/∤/g, '\\nmid ')
    .replace(/⇔/g, '\\Leftrightarrow ')
    .replace(/⇒/g, '\\Rightarrow ')
    .replace(/→/g, '\\to ')
    .replace(/≥/g, '\\ge ')
    .replace(/≤/g, '\\le ')
    .replace(/≠/g, '\\neq ')
    .replace(/≈/g, '\\approx ')
    .replace(/±/g, '\\pm ')
    .replace(/∞/g, '\\infty ');
}

// Đổi live các ký tự gõ tự nhiên ngay tại con trỏ trong ô nhập
function applyLiveNaturalTyping(ta) {
  if (!naturalTypeEnabled) return;
  const pos = ta.selectionStart;
  if (pos !== ta.selectionEnd || pos === 0) return;
  const before = ta.value.slice(0, pos);

  const rules = [
    { suf: '<=>', rep: '⇔' },
    { suf: '=>', rep: '⇒' },
    { suf: '->', rep: '→' },
    { suf: '>=', rep: '≥' },
    { suf: '<=', rep: '≤' },
    { suf: '!=', rep: '≠' },
    { suf: '~=', rep: '≈' },
    { suf: '+-', rep: '±' },
    { suf: '/tg ', rep: '△ ' },
    { suf: '/dd ', rep: '∼ ' },
    { suf: '/ss ', rep: '∥ ' },
    { suf: '/vg ', rep: '⊥ ' },
    { suf: '/ch ', rep: '∣ ' },
    { suf: '/kch ', rep: '∤ ' },
    { suf: ' oo ', rep: ' ∞ ' },
  ];

  for (const r of rules) {
    if (before.endsWith(r.suf)) {
      const start = pos - r.suf.length;
      ta.setRangeText(r.rep, start, pos, 'end');
      return;
    }
  }
}

// Chuyển tỉ số AB/AC, \overline{AB}/\overline{AC} sang \dfrac{...}{...}
// Bảo vệ các cụm trong chỉ số dưới _{...} (vd: \mathcal{P}_{P/(O)}) không bị biến thành phân số đứng
function convertRatiosToFrac(mathSrc) {
  const placeholders = [];
  let protectedSrc = mathSrc.replace(/_\{[^{}]+\}/g, (m) => {
    const idx = placeholders.length;
    placeholders.push(m);
    return `@@SUB${idx}@@`;
  });
  const atom = '(?:\\\\(?:overline|overrightarrow|widehat|sqrt)\\{[^{}]+\\}|\\([^()]+\\)|[A-Za-z0-9]+(?:@@SUB\\d+@@|_[A-Za-z0-9])?(?:\\^[A-Za-z0-9{}]+)?[\'\\*]*)';
  const re = new RegExp(`(${atom})\\s*\\/\\s*(${atom})`, 'g');
  for (let pass = 0; pass < 3; pass++) {
    const next = protectedSrc.replace(re, '\\dfrac{$1}{$2}');
    if (next === protectedSrc) break;
    protectedSrc = next;
  }
  return protectedSrc.replace(/@@SUB(\d+)@@/g, (_, idx) => placeholders[Number(idx)]);
}

function normalizeLatexSource(rawText) {
  const parts = rawText.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
  return parts.map((seg) => {
    if (seg.startsWith('$$') && seg.endsWith('$$')) {
      const inner = convertRatiosToFrac(expandOlympiadMacros(seg.slice(2, -2)));
      return `$$${inner}$$`;
    }
    if (seg.startsWith('$') && seg.endsWith('$')) {
      const inner = convertRatiosToFrac(expandOlympiadMacros(seg.slice(1, -1)));
      return `$${inner}$`;
    }
    return expandOlympiadMacros(seg);
  }).join('');
}

function renderMathInlineToHtml(rawMath) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  let s = convertRatiosToFrac(expandOlympiadMacros(rawMath));

  function readBraced(str, startIdx) {
    let idx = startIdx;
    while (idx < str.length && str[idx] === ' ') idx++;
    if (str[idx] !== '{') return null;
    let depth = 0, i = idx;
    while (i < str.length) {
      if (str[i] === '{') depth++;
      else if (str[i] === '}') {
        depth--;
        if (depth === 0) return { content: str.slice(idx + 1, i), end: i + 1 };
      }
      i++;
    }
    return null;
  }

  function readBracketed(str, startIdx) {
    let idx = startIdx;
    while (idx < str.length && str[idx] === ' ') idx++;
    if (str[idx] !== '[') return null;
    let depth = 0, i = idx;
    while (i < str.length) {
      if (str[i] === '[') depth++;
      else if (str[i] === ']') {
        depth--;
        if (depth === 0) return { content: str.slice(idx + 1, i), end: i + 1 };
      }
      i++;
    }
    return null;
  }

  // Đọc tùy chọn _{sub} và ^{sup} theo thứ tự bất kỳ sau toán tử lớn (\sum, \prod, \int, \lim)
  function readSubSup(str, startIdx) {
    let sub = null, sup = null, i = startIdx;
    for (let k = 0; k < 2; k++) {
      while (i < str.length && str[i] === ' ') i++;
      if (str[i] === '_' && sub === null) {
        const b = readBraced(str, i + 1);
        if (b) { sub = b.content; i = b.end; continue; }
        if (i + 1 < str.length) { sub = str[i + 1]; i += 2; continue; }
      }
      if (str[i] === '^' && sup === null) {
        const b = readBraced(str, i + 1);
        if (b) { sup = b.content; i = b.end; continue; }
        if (i + 1 < str.length) { sup = str[i + 1]; i += 2; continue; }
      }
      break;
    }
    return { sub, sup, end: i };
  }

  const SYMBOLS = {
    '\\triangle': '△', '\\sim': '∼', '\\parallel': '∥', '\\perp': '⊥',
    '\\mid': '∣', '\\nmid': '∤', '\\forall': '∀', '\\exists': '∃',
    '\\subset': '⊂', '\\subseteq': '⊆', '\\supset': '⊃',
    '\\lfloor': '⌊', '\\rfloor': '⌋', '\\lceil': '⌈', '\\rceil': '⌉',
    '\\partial': '∂', '\\approx': '≈',
    '\\Rightarrow': '⇒', '\\Leftrightarrow': '⇔', '\\to': '→', '\\rightarrow': '→',
    '\\in': '∈', '\\notin': '∉', '\\cap': '∩', '\\cup': '∪',
    '\\cdot': '·', '\\times': '×', '\\circ': '°', '\\angle': '∠',
    '\\equiv': '≡', '\\neq': '≠', '\\ne': '≠', '\\le': '≤', '\\ge': '≥',
    '\\pm': '±', '\\infty': '∞', '\\alpha': 'α', '\\beta': 'β', '\\gamma': 'γ',
    '\\delta': 'δ', '\\theta': 'θ', '\\omega': 'ω', '\\Omega': 'Ω', '\\pi': 'π', '\\Phi': 'Φ',
  };

  const UPRIGHT_FNS = new Set(['\\gcd', '\\sin', '\\cos', '\\tan', '\\cot', '\\ln', '\\log', '\\max', '\\min', '\\det', '\\deg', '\\mod']);
  const BLACKBOARD = { N: 'ℕ', Z: 'ℤ', Q: 'ℚ', R: 'ℝ', C: 'ℂ', P: 'ℙ' };

  function compile(str) {
    let out = '';
    let i = 0;
    while (i < str.length) {
      const ch = str[i];

      // Môi trường hệ phương trình \begin{cases} ... \end{cases}
      if (str.startsWith('\\begin{cases}', i)) {
        const endTag = '\\end{cases}';
        const endPos = str.indexOf(endTag, i + 13);
        if (endPos !== -1) {
          const inner = str.slice(i + 13, endPos).trim();
          const rows = inner.split(/\\\\/).map((r) => r.trim()).filter(Boolean);
          const rowsHtml = rows.map((r) => {
            const cols = r.split('&').map((c) => `<span>${compile(c.trim())}</span>`).join('');
            return `<div class="math-cases-row">${cols}</div>`;
          }).join('');
          out += `<span class="math-cases"><svg class="math-cases-brace" viewBox="0 0 14 48" preserveAspectRatio="none"><path d="M 12 2 C 6 2 6 8 6 14 L 6 19 C 6 22 4 24 1 24 C 4 24 6 26 6 29 L 6 34 C 6 40 6 46 12 46" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linecap="round"/></svg><span class="math-cases-rows">${rowsHtml}</span></span>`;
          i = endPos + endTag.length;
          continue;
        }
      }

      if (ch === '\\') {
        if (str[i + 1] === ',' || str[i + 1] === ';' || str[i + 1] === ' ') {
          out += '<span style="display:inline-block;width:0.2em;"></span>';
          i += 2; continue;
        }
        const cmdMatch = str.slice(i).match(/^\\[A-Za-z]+/);
        if (cmdMatch) {
          const cmd = cmdMatch[0];
          const after = i + cmd.length;

          if (cmd === '\\quad') { out += '<span style="display:inline-block;width:0.85em;"></span>'; i = after; continue; }
          if (cmd === '\\qquad') { out += '<span style="display:inline-block;width:1.5em;"></span>'; i = after; continue; }

          if (cmd === '\\dfrac' || cmd === '\\frac') {
            const a1 = readBraced(str, after);
            const a2 = a1 ? readBraced(str, a1.end) : null;
            if (a1 && a2) {
              out += `<span class="math-frac"><span class="math-num">${compile(a1.content)}</span><span class="math-den">${compile(a2.content)}</span></span>`;
              i = a2.end; continue;
            }
          }
          if (cmd === '\\binom') {
            const a1 = readBraced(str, after);
            const a2 = a1 ? readBraced(str, a1.end) : null;
            if (a1 && a2) {
              out += `<span class="math-binom"><span class="math-binom-paren">(</span><span class="math-binom-stack"><span>${compile(a1.content)}</span><span>${compile(a2.content)}</span></span><span class="math-binom-paren">)</span></span>`;
              i = a2.end; continue;
            }
          }
          if (cmd === '\\sqrt') {
            const idxBr = readBracketed(str, after);
            const bodyBr = readBraced(str, idxBr ? idxBr.end : after);
            if (bodyBr) {
              const idxHtml = idxBr ? `<span class="math-sqrt-idx">${compile(idxBr.content)}</span>` : '';
              out += `<span class="math-sqrt">${idxHtml}<svg class="math-sqrt-rad" viewBox="0 0 12 22" preserveAspectRatio="none"><polyline points="1,12 4,11 6.5,20 11.5,1" fill="none" stroke="currentColor" stroke-width="1.35" stroke-linejoin="round"/></svg><span class="math-sqrt-body">${compile(bodyBr.content)}</span></span>`;
              i = bodyBr.end; continue;
            }
          }
          if (cmd === '\\sum' || cmd === '\\prod') {
            const lims = readSubSup(str, after);
            const sym = cmd === '\\sum' ? '∑' : '∏';
            out += `<span class="math-bigop">${lims.sup !== null ? `<span class="math-bigop-lim">${compile(lims.sup)}</span>` : ''}<span class="math-bigop-sym">${sym}</span>${lims.sub !== null ? `<span class="math-bigop-lim">${compile(lims.sub)}</span>` : ''}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\lim') {
            const lims = readSubSup(str, after);
            out += `<span class="math-lim"><span class="math-lim-word">lim</span>${lims.sub !== null ? `<span class="math-lim-sub">${compile(lims.sub)}</span>` : ''}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\int') {
            const lims = readSubSup(str, after);
            const boundsHtml = (lims.sup !== null || lims.sub !== null)
              ? `<span class="math-int-bounds"><span>${lims.sup !== null ? compile(lims.sup) : ''}</span><span>${lims.sub !== null ? compile(lims.sub) : ''}</span></span>`
              : '';
            out += `<span class="math-int"><span class="math-int-sym">∫</span>${boundsHtml}</span>`;
            i = lims.end; continue;
          }
          if (cmd === '\\overline') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-overline">${compile(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\overrightarrow' || cmd === '\\vec') {
            const a1 = readBraced(str, after);
            if (a1) {
              out += `<span class="math-vec"><svg class="math-vec-arrow" viewBox="0 0 40 6" preserveAspectRatio="none"><line x1="1" y1="3.5" x2="36" y2="3.5" stroke="currentColor" stroke-width="1.2"/><polyline points="32,1 37,3.5 32,5.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg><span>${compile(a1.content)}</span></span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\widehat') {
            const a1 = readBraced(str, after);
            if (a1) {
              out += `<span class="math-hat"><svg class="math-hat-mark" viewBox="0 0 36 6" preserveAspectRatio="none"><polyline points="2,5.5 18,1 34,5.5" fill="none" stroke="currentColor" stroke-width="1.2"/></svg><span>${compile(a1.content)}</span></span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\pmod') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-pmod">(mod ${compile(a1.content)})</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\mathbb') {
            const a1 = readBraced(str, after);
            if (a1) {
              const mapped = a1.content.split('').map((c) => BLACKBOARD[c] || esc(c)).join('');
              out += `<span class="math-bb">${mapped}</span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\operatorname') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span class="math-fn">${esc(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (cmd === '\\mathcal') {
            const a1 = readBraced(str, after);
            if (a1) {
              const txt = a1.content === 'P' ? '𝒫' : a1.content === 'I' ? 'ℐ' : esc(a1.content);
              out += `<span>${txt}</span>`;
              i = a1.end; continue;
            }
          }
          if (cmd === '\\text') {
            const a1 = readBraced(str, after);
            if (a1) { out += `<span style="font-style:normal;">${esc(a1.content)}</span>`; i = a1.end; continue; }
          }
          if (UPRIGHT_FNS.has(cmd)) {
            out += `<span class="math-fn">${cmd.slice(1)}</span>`;
            i = after; continue;
          }
          if (SYMBOLS[cmd]) {
            const isPrefix = cmd === '\\triangle' || cmd === '\\angle' || cmd === '\\forall' || cmd === '\\exists';
            const isBinOp = ['\\sim', '\\parallel', '\\perp', '\\mid', '\\nmid', '\\subset', '\\subseteq', '\\supset', '\\approx', '\\Rightarrow', '\\Leftrightarrow', '\\to', '\\rightarrow', '\\in', '\\notin', '\\cap', '\\cup', '\\cdot', '\\times', '\\equiv', '\\neq', '\\ne', '\\le', '\\ge', '\\pm'].includes(cmd);
            const cls = isPrefix ? 'math-prefix' : isBinOp ? 'math-op' : '';
            out += cls ? `<span class="${cls}">${SYMBOLS[cmd]}</span>` : `<span>${SYMBOLS[cmd]}</span>`;
            let nextI = after;
            if (isPrefix || isBinOp) {
              while (nextI < str.length && str[nextI] === ' ') nextI++;
            }
            i = nextI; continue;
          }
          out += esc(cmd);
          i = after; continue;
        }
      }

      if (ch === '_' || ch === '^') {
        const tag = ch === '_' ? 'sub' : 'sup';
        if (str[i + 1] === '{') {
          const b = readBraced(str, i + 1);
          if (b) { out += `<${tag}>${compile(b.content)}</${tag}>`; i = b.end; continue; }
        } else if (i + 1 < str.length) {
          out += `<${tag}>${compile(str[i + 1])}</${tag}>`;
          i += 2; continue;
        }
      }

      if (/[A-Za-z]/.test(ch)) {
        out += `<span class="math-var">${ch}</span>`;
        i++; continue;
      }
      if (ch === '=' || ch === '+' || ch === '-' || ch === '<' || ch === '>') {
        out += `<span class="math-op">${ch === '-' ? '−' : esc(ch)}</span>`;
        i++; continue;
      }
      if (ch === ' ') {
        i++; continue;
      }
      out += esc(ch);
      i++;
    }
    return out;
  }

  return compile(s);
}

function renderLatexDocumentHtml(rawText) {
  const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
  const paragraphs = rawText.split(/\n{2,}/);
  return paragraphs.map((para) => {
    const segs = para.split(/(\$\$[\s\S]*?\$\$|\$[^$\n]+?\$)/g);
    const html = segs.map((seg) => {
      if (seg.startsWith('$$') && seg.endsWith('$$')) {
        return `<span class="math-display">${renderMathInlineToHtml(seg.slice(2, -2))}</span>`;
      }
      if (seg.startsWith('$') && seg.endsWith('$')) {
        return `<span class="math-inline">${renderMathInlineToHtml(seg.slice(1, -1))}</span>`;
      }
      let plain = esc(seg)
        .replace(/\/tg(?![A-Za-z])/gi, '△')
        .replace(/\/dd(?![A-Za-z])/gi, '∼')
        .replace(/\/ss(?![A-Za-z])/gi, '∥')
        .replace(/\/vg(?![A-Za-z])/gi, '⊥')
        .replace(/\/ch(?![A-Za-z])/gi, '∣')
        .replace(/\/kch(?![A-Za-z])/gi, '∤')
        .replace(/\/pt(?![A-Za-z])/gi, '𝒫');
      if (typeof naturalTypeEnabled === 'undefined' || naturalTypeEnabled) {
        plain = plain
          .replace(/&lt;=&gt;/g, '<span class="math-op">⇔</span>')
          .replace(/=&gt;/g, '<span class="math-op">⇒</span>')
          .replace(/-&gt;/g, '<span class="math-op">→</span>')
          .replace(/&gt;=/g, '<span class="math-op">≥</span>')
          .replace(/&lt;=/g, '<span class="math-op">≤</span>')
          .replace(/!=/g, '<span class="math-op">≠</span>')
          .replace(/~=/g, '<span class="math-op">≈</span>')
          .replace(/\+-/g, '<span class="math-op">±</span>')
          // Tự động hiển thị phân số đứng cho tỉ số tự nhiên ngoài $...$ (tránh ngày tháng 20/11/2026)
          .replace(/(?<![0-9A-Za-z\/])([A-Za-z0-9]{1,4})\/([A-Za-z0-9]{1,4})(?![0-9A-Za-z\/])/g,
            '<span class="math-inline"><span class="math-frac"><span class="math-num">$1</span><span class="math-den">$2</span></span></span>');
      }
      return plain.replace(/\n/g, '<br/>');
    }).join('');
    return `<p>${html}</p>`;
  }).join('');
}

function buildFullLatexTex() {
  const title = document.getElementById('latexTitleInput').value.trim() || 'Bài toán Olympiad';
  const bodyTex = normalizeLatexSource(document.getElementById('latexEditor').value);
  const layout = document.getElementById('latexLayoutSelect').value;

  let mainBlock = bodyTex;
  if (layout === 'right') {
    const tikzCode = buildTikzCode();
    mainBlock = `\\noindent\\begin{minipage}[t]{0.54\\textwidth}\n${bodyTex}\n\\end{minipage}\\hfill\n\\begin{minipage}[t]{0.42\\textwidth}\n\\centering\n${tikzCode}\n\\end{minipage}`;
  } else if (layout === 'top') {
    const tikzCode = buildTikzCode();
    mainBlock = `\\begin{center}\n${tikzCode}\n\\end{center}\n\\vspace{10pt}\n${bodyTex}`;
  }

  const pkgs = layout === 'text' ? 'amsmath,amssymb,geometry' : 'amsmath,amssymb,geometry,tikz';
  return [
    '\\documentclass[12pt,a4paper]{article}',
    '\\usepackage[utf8]{vietnam}',
    `\\usepackage{${pkgs}}`,
    '\\geometry{margin=18mm}',
    '\\begin{document}',
    `\\begin{center}\\Large\\textbf{${title}}\\end{center}`,
    '\\vspace{6pt}',
    mainBlock,
    '\\end{document}',
  ].join('\n');
}

// Studio Controller (3 Tabs + Wrap Modes + 3 Layouts + Print PDF + Download .tex)
let activeWrapMode = null; // null | 'bar' | 'vec' | 'hat' | 'sqrt'
let naturalTypeEnabled = true;

const WRAP_CMDS = {
  bar: { cmd: '\\overline', label: 'độ dài đại số \\overline{...}', btnId: 'btnWrapBar' },
  vec: { cmd: '\\overrightarrow', label: 'vectơ \\overrightarrow{...}', btnId: 'btnWrapVec' },
  hat: { cmd: '\\widehat', label: 'mũ góc \\widehat{...}', btnId: 'btnWrapHat' },
  sqrt: { cmd: '\\sqrt', label: 'căn bậc hai \\sqrt{...}', btnId: 'btnWrapSqrt' },
};

function wrapEditorSelection(mode) {
  const ta = document.getElementById('latexEditor');
  const start = ta.selectionStart, end = ta.selectionEnd;
  if (start === end) return false;
  const selected = ta.value.slice(start, end);
  const cfg = WRAP_CMDS[mode];
  if (!cfg) return false;
  ta.setRangeText(`${cfg.cmd}{${selected}}`, start, end, 'end');
  ta.focus();
  renderStudioPreview();
  return true;
}

function insertAtEditorCursor(snippet) {
  const ta = document.getElementById('latexEditor');
  const start = ta.selectionStart, end = ta.selectionEnd;
  ta.setRangeText(snippet, start, end, 'end');
  ta.focus();
  renderStudioPreview();
}

function renderStudioPreview() {
  const title = document.getElementById('latexTitleInput').value.trim();
  if (typeof markProjectDirty === 'function') markProjectDirty('latex');
  const layout = document.getElementById('latexLayoutSelect').value;
  const figPct = document.getElementById('latexFigScale').value + '%';
  document.getElementById('latexFigScaleVal').textContent = figPct;
  document.getElementById('latexFigScaleWrap').style.display = layout === 'text' ? 'none' : 'flex';

  const bodyHtml = renderLatexDocumentHtml(document.getElementById('latexEditor').value);
  const sheet = document.getElementById('latexPreviewSheet');

  let contentHtml = '';
  if (layout === 'text') {
    contentHtml = `<div class="latex-text-box">${bodyHtml}</div>`;
  } else {
    const svgHtml = buildSvgString('#ffffff');
    const layoutClass = layout === 'right' ? 'latex-layout-right' : 'latex-layout-top';
    contentHtml = layout === 'right'
      ? `<div class="${layoutClass}" style="--fig-pct:${figPct};">
           <div class="latex-text-box">${bodyHtml}</div>
           <div class="latex-fig-box">${svgHtml}</div>
         </div>`
      : `<div class="${layoutClass}" style="--fig-pct:${figPct};">
           <div class="latex-fig-box">${svgHtml}</div>
           <div class="latex-text-box">${bodyHtml}</div>
         </div>`;
  }

  sheet.innerHTML = `${title ? `<div class="latex-sheet-title">${title.replace(/</g, '&lt;')}</div>` : ''}${contentHtml}`;
}

function openLatexStudio() {
  const ta = document.getElementById('latexEditor');
  if (!ta.value.trim()) {
    ta.value = 'Cho $/tg ABC$ nội tiếp $(O)$. Xét tỉ số $AB/AC = \\overline{MB}/\\overline{MC}$ và $/tg ABM /dd /tg ACN$.\n\nTa có $MN /ss BC$, $AH /vg BC$ và $/pt_{P/(O)} = \\overrightarrow{PA} \\cdot \\overrightarrow{PB}$.';
  }
  renderStudioPreview();
  document.getElementById('studioBackdrop').classList.add('open');
}

function closeLatexStudio() {
  document.getElementById('studioBackdrop').classList.remove('open');
}

document.getElementById('btnLatexStudio').addEventListener('click', openLatexStudio);
document.getElementById('btnCloseStudio').addEventListener('click', closeLatexStudio);
document.getElementById('studioBackdrop').addEventListener('click', (e) => {
  if (e.target.id === 'studioBackdrop') closeLatexStudio();
});

document.getElementById('latexTabs').addEventListener('click', (e) => {
  const btn = e.target.closest('button[data-ltab]');
  if (!btn) return;
  const tab = btn.dataset.ltab;
  document.querySelectorAll('#latexTabs .ltab-btn').forEach((b) => b.classList.toggle('active', b === btn));
  document.querySelectorAll('#latexToolbar .latex-tab-panel').forEach((p) => {
    p.classList.toggle('active', p.dataset.ltabPanel === tab);
  });
});

document.getElementById('latexTitleInput').addEventListener('input', renderStudioPreview);
document.getElementById('btnNaturalType').addEventListener('click', (e) => {
  naturalTypeEnabled = !naturalTypeEnabled;
  e.currentTarget.classList.toggle('active', naturalTypeEnabled);
  try { localStorage.setItem('olympiad_dgs_natural_type', naturalTypeEnabled ? '1' : '0'); } catch (_) {}
  if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
  renderStudioPreview();
  showToast(naturalTypeEnabled ? 'Đã bật Gõ tự nhiên (>=, <=, =>, AB/AC tự đổi live)' : 'Đã tắt Gõ tự nhiên (chế độ LaTeX thuần)');
});

document.getElementById('latexEditor').addEventListener('input', (e) => {
  applyLiveNaturalTyping(e.target);
  renderStudioPreview();
});
document.getElementById('latexLayoutSelect').addEventListener('change', renderStudioPreview);
document.getElementById('latexFigScale').addEventListener('input', renderStudioPreview);

function toggleWrapBtn(mode) {
  if (wrapEditorSelection(mode)) {
    showToast(`Đã bọc ${WRAP_CMDS[mode].label}`);
    return;
  }
  activeWrapMode = activeWrapMode === mode ? null : mode;
  for (const [m, cfg] of Object.entries(WRAP_CMDS)) {
    document.getElementById(cfg.btnId).classList.toggle('wrap-active', activeWrapMode === m);
  }
  if (activeWrapMode) {
    showToast(`Hãy bôi đen đoạn chữ trong ô gõ để tự bọc ${WRAP_CMDS[activeWrapMode].label}`);
  }
}

document.getElementById('btnWrapBar').addEventListener('click', () => toggleWrapBtn('bar'));
document.getElementById('btnWrapVec').addEventListener('click', () => toggleWrapBtn('vec'));
document.getElementById('btnWrapHat').addEventListener('click', () => toggleWrapBtn('hat'));
document.getElementById('btnWrapSqrt').addEventListener('click', () => toggleWrapBtn('sqrt'));

['mouseup', 'touchend'].forEach((evt) => {
  document.getElementById('latexEditor').addEventListener(evt, () => {
    if (!activeWrapMode) return;
    setTimeout(() => {
      if (activeWrapMode && wrapEditorSelection(activeWrapMode)) {
        showToast(`Đã bọc ${WRAP_CMDS[activeWrapMode].label}`);
      }
    }, 15);
  });
});

document.getElementById('latexToolbar').addEventListener('click', (e) => {
  const b = e.target.closest('button[data-ins]');
  if (b) insertAtEditorCursor(b.dataset.ins);
});

document.getElementById('btnCopyTex').addEventListener('click', () => copyText(buildFullLatexTex()));
document.getElementById('btnDownloadTex').addEventListener('click', () => {
  const tex = buildFullLatexTex();
  const blob = new Blob([tex], { type: 'text/x-tex;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = 'olympiad_solution.tex'; a.click();
  URL.revokeObjectURL(url);
  showToast('Đã tải xuống file olympiad_solution.tex');
});

document.getElementById('btnExportPdf').addEventListener('click', () => {
  renderStudioPreview();
  const printArea = document.getElementById('printArea');
  printArea.innerHTML = '';
  const clone = document.getElementById('latexPreviewSheet').cloneNode(true);
  printArea.appendChild(clone);
  window.print();
});


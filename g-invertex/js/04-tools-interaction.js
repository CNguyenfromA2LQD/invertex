'use strict';

// =========================================================================
// 6. 3-STEP INVERSION & 4-STEP SYMMETRY-INVERSION SESSION WORKFLOW
// =========================================================================
function updateSessionBar() {
  const bar = document.getElementById('sessionBar');
  const lbl = document.getElementById('sessionLabel');
  const sess = uiState.invSession;
  if (!sess || sess.step !== 'pick') {
    bar.classList.remove('active');
    return;
  }
  const cLabel = engine.nodes.get(sess.centerId)?.label || 'O';
  if (sess.mode === 'inversion') {
    lbl.textContent = `Nghịch đảo I(${cLabel}, ${sess.exprRaw}) — Click các hình cần lấy ảnh`;
  } else if (sess.mode === 'sym_inversion') {
    const aLabel = engine.nodes.get(sess.axisId)?.label || 'd';
    lbl.textContent = `Nghịch đảo ĐX S_${aLabel} ∘ I(${cLabel}, ${sess.exprRaw}) — Click các hình cần lấy ảnh`;
  } else if (sess.mode === 'homothety') {
    lbl.textContent = `Vị tự H(${cLabel}, ${sess.kRaw}) — Click các điểm/hình cần vị tự`;
  } else if (sess.mode === 'spiral_sim') {
    const arrow = sess.dir === -1 ? '↻' : '↺';
    lbl.textContent = `Vị tự quay S(${cLabel}, ${sess.kRaw}, ${arrow} ${sess.angRaw}) — Click các điểm/hình`;
  }
  bar.classList.add('active');
}

function clearInvSession() {
  uiState.invSession = null;
  updateSessionBar();
  updateHint();
  scheduler.requestRender();
}

function openPowerPromptModal(mode, centerNode) {
  // Build helpful quick suggestion chips from existing points
  const pts = engine.getPointLabelMap();
  const chips = ['4', '9', '-4'];
  const names = pts.map((p) => p.label);
  if (names.includes('A') && names.includes('B') && names.includes('C')) {
    chips.unshift('AB.AC', 'AB^2', '-AB.AC');
  } else if (names.length >= 3) {
    chips.unshift(`${names[0]}${names[1]}.${names[0]}${names[2]}`);
  } else if (names.length >= 2) {
    chips.unshift(`${names[0]}${names[1]}^2`);
  }

  const title = mode === 'inversion'
    ? `Nhập phương tích k — Nghịch đảo tâm ${centerNode.label}`
    : `Nhập phương tích k — Nghịch đảo đối xứng tâm ${centerNode.label}`;

  openModal(
    title,
    `<p>Nhập số thực hoặc biểu thức theo tên điểm trên bảng (quy ước <code>AB.AC</code> là <strong>AB × AC</strong>, <code>AB^2</code> là bình phương, dấu <code>-</code> cho nghịch đảo âm):</p>
     <input type="text" id="powerExprInput" class="expr-input" placeholder="Ví dụ: AB.AC, AB^2, -AB.AC, 4" value="${chips[0]}" />
     <div class="expr-error" id="powerExprError"></div>
     <div class="chip-row" id="powerChips">${chips.map((c) => `<button type="button" class="chip-btn" data-chip="${c}">${c}</button>`).join('')}</div>`,
    [
      {
        label: 'Xác nhận phương tích',
        primary: true,
        onClick: () => submitPowerExpr(mode, centerNode),
      },
      {
        label: 'Hủy',
        onClick: () => { closeModal(); clearInvSession(); },
      },
    ]
  );

  const inp = document.getElementById('powerExprInput');
  inp.focus();
  inp.select();
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitPowerExpr(mode, centerNode); }
  });
  document.getElementById('powerChips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-chip]');
    if (!btn) return;
    inp.value = btn.dataset.chip;
    document.getElementById('powerExprError').textContent = '';
    inp.focus();
  });
}

function submitPowerExpr(mode, centerNode) {
  const raw = document.getElementById('powerExprInput').value.trim();
  const parsed = parsePowerExpression(raw, engine.getPointLabelMap());
  const errEl = document.getElementById('powerExprError');
  if (!parsed.ok) {
    errEl.textContent = parsed.error;
    return;
  }
  const testVal = evalPowerAst(parsed.ast, (id) => {
    const n = engine.nodes.get(id);
    return n && n.result.defined && n.result.value.kind === 'point' ? n.result.value : null;
  });
  if (!Number.isFinite(testVal) || isZero(testVal)) {
    errEl.textContent = 'Phương tích k hiện bằng 0 hoặc không xác định, hãy nhập giá trị khác 0.';
    return;
  }

  closeModal();
  if (mode === 'inversion') {
    uiState.invSession = {
      mode: 'inversion',
      step: 'pick',
      centerId: centerNode.id,
      exprRaw: raw,
      ast: parsed.ast,
      exprDepIds: parsed.depIds,
      axisId: null,
    };
    updateHint(`Phép nghịch đảo I(${centerNode.label}, ${raw}): Click tùy ý các điểm, đường thẳng hoặc đường tròn cần lấy ảnh`);
    updateSessionBar();
  } else {
    uiState.invSession = {
      mode: 'sym_inversion',
      step: 'axis',
      centerId: centerNode.id,
      exprRaw: raw,
      ast: parsed.ast,
      exprDepIds: parsed.depIds,
      axisId: null,
    };
    updateHint(`Bước 3/4: Chọn 1 đường thẳng (hoặc đoạn thẳng/tia) làm trục đối xứng d`);
  }
  scheduler.requestRender();
}

function openHomothetyModal(centerNode) {
  const chips = ['1/2', '2', '-1/2', '-1', '-2', '1/3', '3'];
  openModal(
    `Nhập tỉ số k — Phép vị tự tâm ${centerNode.label}`,
    `<p>Nhập phân số, số thực hoặc tỉ số đoạn thẳng (vd: <code>1/2</code>, <code>2</code>, <code>-1/2</code>, <code>AB/AC</code>):</p>
     <input type="text" id="homoKInput" class="expr-input" placeholder="Ví dụ: 1/2, 2, -1/2, AB/AC" value="1/2" />
     <div class="expr-error" id="homoKError"></div>
     <div class="chip-row" id="homoKChips">${chips.map((c) => `<button type="button" class="chip-btn" data-chip="${c}">${c}</button>`).join('')}</div>`,
    [
      { label: 'Xác nhận tỉ số k', primary: true, onClick: () => submitHomothetyParams(centerNode) },
      { label: 'Hủy', onClick: () => { closeModal(); clearInvSession(); } },
    ]
  );
  const inp = document.getElementById('homoKInput');
  inp.focus(); inp.select();
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); submitHomothetyParams(centerNode); } });
  document.getElementById('homoKChips').addEventListener('click', (e) => {
    const btn = e.target.closest('button[data-chip]');
    if (!btn) return;
    inp.value = btn.dataset.chip;
    document.getElementById('homoKError').textContent = '';
    inp.focus();
  });
}

function submitHomothetyParams(centerNode) {
  const raw = document.getElementById('homoKInput').value.trim();
  const parsed = parsePowerExpression(raw, engine.getPointLabelMap());
  const errEl = document.getElementById('homoKError');
  if (!parsed.ok) { errEl.textContent = parsed.error; return; }
  const testVal = evalPowerAst(parsed.ast, (id) => {
    const n = engine.nodes.get(id);
    return n && n.result.defined && n.result.value.kind === 'point' ? n.result.value : null;
  });
  if (!Number.isFinite(testVal)) { errEl.textContent = 'Tỉ số k không hợp lệ.'; return; }

  closeModal();
  uiState.invSession = {
    mode: 'homothety',
    step: 'pick',
    centerId: centerNode.id,
    kRaw: raw,
    kAst: parsed.ast,
    kDepIds: parsed.depIds,
  };
  updateHint(`Phép vị tự H(${centerNode.label}, ${raw}): Click tùy ý các điểm hoặc hình cần vị tự`);
  updateSessionBar();
  scheduler.requestRender();
}

function openSpiralModal(centerNode) {
  const pts = engine.getPointLabelMap().map((p) => p.label);
  const angChips = ['30', '45', '60', '90', '120'];
  if (pts.includes('A') && pts.includes('B') && pts.includes('C')) {
    angChips.unshift('goc(A,B,C)', 'goc(A,B,C)/2');
  } else if (pts.length >= 3) {
    angChips.unshift(`goc(${pts[0]},${pts[1]},${pts[2]})`);
  }
  const kChips = ['1/2', '2', '1', '-1/2', '1.5'];
  let chosenDir = 1; // +1 = Ngược chiều kim đồng hồ (CCW), -1 = Cùng chiều (CW)

  openModal(
    `Phép vị tự quay — Tâm ${centerNode.label}`,
    `<div style="display:flex; flex-direction:column; gap:8px;">
       <div>
         <label style="font-weight:700; font-size:var(--fs-sm);">Bước 2: Tỉ số vị tự k (vd: 1/2, 2, AB/AC)</label>
         <input type="text" id="spKInput" class="expr-input" value="1/2" style="margin-top:4px;" />
         <div class="chip-row" id="spKChips" style="margin-top:5px;">${kChips.map((c) => `<button type="button" class="chip-btn" data-kchip="${c}">${c}</button>`).join('')}</div>
       </div>
       <div>
         <label style="font-weight:700; font-size:var(--fs-sm);">Bước 3: Góc quay θ (độ hoặc <code>goc(A,B,C)</code>)</label>
         <input type="text" id="spAngInput" class="expr-input" value="60" style="margin-top:4px;" />
         <div class="chip-row" id="spAngChips" style="margin-top:5px;">${angChips.map((c) => `<button type="button" class="chip-btn" data-achip="${c}">${c}</button>`).join('')}</div>
       </div>
       <div>
         <label style="font-weight:700; font-size:var(--fs-sm);">Hướng quay quy ước:</label>
         <div class="dir-toggle" style="margin-top:4px;">
           <button type="button" class="dir-btn active" id="btnDirCCW">↺ Ngược chiều kim đồng hồ (+)</button>
           <button type="button" class="dir-btn" id="btnDirCW">↻ Cùng chiều kim đồng hồ (-)</button>
         </div>
       </div>
       <div class="expr-error" id="spError"></div>
     </div>`,
    [
      { label: 'Xác nhận & Chọn đối tượng', primary: true, onClick: () => submitSpiralParams(centerNode, chosenDir) },
      { label: 'Hủy', onClick: () => { closeModal(); clearInvSession(); } },
    ]
  );

  const kInp = document.getElementById('spKInput');
  const aInp = document.getElementById('spAngInput');
  const btnCCW = document.getElementById('btnDirCCW');
  const btnCW = document.getElementById('btnDirCW');
  kInp.focus(); kInp.select();

  btnCCW.addEventListener('click', () => {
    chosenDir = 1;
    btnCCW.classList.add('active'); btnCW.classList.remove('active');
  });
  btnCW.addEventListener('click', () => {
    chosenDir = -1;
    btnCW.classList.add('active'); btnCCW.classList.remove('active');
  });
  document.getElementById('spKChips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-kchip]');
    if (b) { kInp.value = b.dataset.kchip; document.getElementById('spError').textContent = ''; }
  });
  document.getElementById('spAngChips').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-achip]');
    if (b) { aInp.value = b.dataset.achip; document.getElementById('spError').textContent = ''; }
  });
  aInp.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); submitSpiralParams(centerNode, chosenDir); }
  });
}

function submitSpiralParams(centerNode, dir) {
  const kRaw = document.getElementById('spKInput').value.trim();
  const angRaw = document.getElementById('spAngInput').value.trim();
  const errEl = document.getElementById('spError');
  const ptMap = engine.getPointLabelMap();
  const parsedK = parsePowerExpression(kRaw, ptMap);
  if (!parsedK.ok) { errEl.textContent = 'Lỗi tỉ số k: ' + parsedK.error; return; }
  const parsedA = parseAngleExpression(angRaw, ptMap);
  if (!parsedA.ok) { errEl.textContent = 'Lỗi góc quay: ' + parsedA.error; return; }

  const getP = (id) => {
    const n = engine.nodes.get(id);
    return n && n.result.defined && n.result.value.kind === 'point' ? n.result.value : null;
  };
  const kVal = evalPowerAst(parsedK.ast, getP);
  const aVal = evalAngleAstDeg(parsedA.ast, getP);
  if (!Number.isFinite(kVal) || !Number.isFinite(aVal)) {
    errEl.textContent = 'Tỉ số k hoặc góc quay không xác định (kiểm tra các điểm không trùng nhau).';
    return;
  }

  closeModal();
  uiState.invSession = {
    mode: 'spiral_sim',
    step: 'pick',
    centerId: centerNode.id,
    kRaw,
    kAst: parsedK.ast,
    angRaw,
    angAst: parsedA.ast,
    dir,
    depIds: Array.from(new Set([...parsedK.depIds, ...parsedA.depIds])),
  };
  const dirTxt = dir === -1 ? 'cùng chiều' : 'ngược chiều';
  updateHint(`Vị tự quay tâm ${centerNode.label}, k=${kRaw}, góc ${angRaw} (${dirTxt}): Click các điểm/hình cần biến đổi`);
  updateSessionBar();
  scheduler.requestRender();
}

function handleInversionSessionClick(sx, sy) {
  const mode = uiState.tool; // 'inversion' or 'sym_inversion'
  const sess = uiState.invSession;

  // Bước 1: Chọn tâm O
  if (!sess || sess.mode !== mode || sess.step === 'center') {
    const pt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!pt) {
      showToast('Bước 1: Hãy click vào một điểm có sẵn làm tâm O');
      return;
    }
    uiState.invSession = { mode, step: 'power', centerId: pt.id };
    if (mode === 'homothety') openHomothetyModal(pt);
    else if (mode === 'spiral_sim') openSpiralModal(pt);
    else openPowerPromptModal(mode, pt);
    scheduler.requestRender();
    return;
  }

  // Bước 3 (chỉ cho Nghịch đảo đối xứng): Chọn trục đối xứng d
  if (sess.mode === 'sym_inversion' && sess.step === 'axis') {
    const axisNode = hitTest(sx, sy, (n) => n.result.defined && (
      n.result.value.kind === 'line' || n.result.value.kind === 'segment' || n.result.value.kind === 'ray'
    ));
    if (!axisNode) {
      showToast('Bước 3: Hãy chọn một đường thẳng, đoạn thẳng hoặc tia làm trục đối xứng');
      return;
    }
    sess.axisId = axisNode.id;
    sess.step = 'pick';
    const cLbl = engine.nodes.get(sess.centerId)?.label || 'O';
    updateHint(`Nghịch đảo đối xứng tâm ${cLbl}, k = ${sess.exprRaw}: Click tùy ý các đối tượng cần lấy ảnh`);
    updateSessionBar();
    scheduler.requestRender();
    return;
  }

  // Bước cuối: Click tùy ý nhiều đối tượng để tạo ảnh
  if (sess.step === 'pick') {
    const target = hitTest(sx, sy);
    if (!target || !target.result.defined) return;
    if (target.id === sess.centerId && (sess.mode === 'inversion' || sess.mode === 'sym_inversion')) {
      showToast('Điểm trùng tâm nghịch đảo O (ảnh ở vô cực — bỏ qua)');
      return;
    }
    const centerPt = engine.nodes.get(sess.centerId)?.result?.value;
    if (!centerPt) return;

    const isPoint = target.result.value.kind === 'point';

    // Tối ưu: Bỏ qua đường thẳng bất biến (không tạo node thừa trong DAG)
    if (!isPoint && sess.mode === 'inversion' && isLineThroughPoint(target.result.value, centerPt)) {
      showToast('Đường thẳng đi qua tâm O — bất biến (giữ nguyên, không tạo trùng)');
      return;
    }
    if (!isPoint && sess.mode === 'sym_inversion') {
      const axisVal = engine.nodes.get(sess.axisId)?.result?.value;
      const axisL = axisVal ? asLine(axisVal) : undef('none');
      if (axisL.defined && isLineInvariantUnderSymInversion(target.result.value, centerPt, axisL.value)) {
        showToast('Đường thẳng bất biến qua cả nghịch đảo và đối xứng (giữ nguyên)');
        return;
      }
    }

    if (sess.mode === 'homothety') {
      const label = isPoint ? `${target.label}'` : '';
      engine.addNode({
        type: 'homothety_expr',
        deps: [target.id, sess.centerId, ...sess.kDepIds],
        params: { srcId: target.id, centerId: sess.centerId, kRaw: sess.kRaw, kAst: sess.kAst },
        label,
        style: { hideLabel: !isPoint },
      });
    } else if (sess.mode === 'spiral_sim') {
      const label = isPoint ? `${target.label}'` : '';
      engine.addNode({
        type: 'spiral_expr',
        deps: [target.id, sess.centerId, ...sess.depIds],
        params: {
          srcId: target.id,
          centerId: sess.centerId,
          kRaw: sess.kRaw,
          kAst: sess.kAst,
          angRaw: sess.angRaw,
          angAst: sess.angAst,
          dir: sess.dir,
        },
        label,
        style: { hideLabel: !isPoint },
      });
    } else {
      // Quy tắc nhãn nghịch đảo: Điểm thêm '*', Đường/Tròn không tạo tên nhãn mới!
      const label = isPoint ? `${target.label}*` : '';
      const hideLabel = !isPoint;
      if (sess.mode === 'inversion') {
        engine.addNode({
          type: 'inversion_expr',
          deps: [target.id, sess.centerId, ...sess.exprDepIds],
          params: { srcId: target.id, centerId: sess.centerId, exprRaw: sess.exprRaw, ast: sess.ast },
          label,
          style: { hideLabel },
        });
      } else {
        engine.addNode({
          type: 'sym_inversion_expr',
          deps: [target.id, sess.centerId, sess.axisId, ...sess.exprDepIds],
          params: { srcId: target.id, centerId: sess.centerId, axisId: sess.axisId, exprRaw: sess.exprRaw, ast: sess.ast },
          label,
          style: { hideLabel },
        });
      }
    }
    syncUI();
    scheduler.requestRender();
  }
}

// =========================================================================
// 7. CUSTOMIZABLE TOOLBOX (COLLAPSE / HIDE GROUPS & TOOLS + LOCALSTORAGE)
// =========================================================================
const TOOLBOX_STORAGE_KEY = 'olympiad_dgs_toolbox_v4';
const CORE_LOCKED_TOOLS = new Set(['move', 'smart_sketch']);
const GROUP_TITLES = {
  basic: 'Cử chỉ & Cơ bản',
  construct: 'Dựng hình cơ bản',
  transform: 'Biến hình Olympiad',
  triangle: 'Tam giác & Đường tròn',
  projective: 'Xạ ảnh & Cực – Đối cực',
};

let toolboxConfig = {
  collapsedGroups: {},
  hiddenGroups: {},
  hiddenTools: {},
};

function loadToolboxConfig() {
  try {
    const raw = localStorage.getItem(TOOLBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      toolboxConfig = {
        collapsedGroups: parsed.collapsedGroups || {},
        hiddenGroups: parsed.hiddenGroups || {},
        hiddenTools: parsed.hiddenTools || {},
      };
    }
  } catch (_) {}
}

function saveToolboxConfig() {
  try {
    localStorage.setItem(TOOLBOX_STORAGE_KEY, JSON.stringify(toolboxConfig));
  } catch (_) {}
  if (typeof scheduleSettingsSync === 'function') scheduleSettingsSync();
}

function getAllGgbCatMeta() {
  const cats = Array.from(document.querySelectorAll('#sidebar > .ggb-cat'));
  return cats.map((catEl) => {
    const key = catEl.dataset.cat;
    const title = catEl.dataset.catTitle || key;
    const menuEl = document.querySelector(`.ggb-cat-menu[data-cat-menu="${key}"]`);
    return { key, title, catEl, menuEl };
  });
}

function renderPinnedQuickTools() {
  const slot = document.getElementById('ggbPinnedSlot');
  if (!slot) return;
  const pinned = Array.isArray(toolboxConfig.pinnedTools) ? toolboxConfig.pinnedTools : [];
  slot.innerHTML = '';
  pinned.forEach((tid) => {
    const srcBtn = document.querySelector(`.tool-btn[data-tool="${tid}"]`);
    if (!srcBtn) return;
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'ggb-pin-btn' + (typeof uiState !== 'undefined' && uiState.tool === tid ? ' active' : '');
    b.dataset.pinnedTool = tid;
    const ico = srcBtn.querySelector('.tool-icon');
    b.innerHTML = ico ? ico.innerHTML : '★';
    b.title = '⭐ ' + (srcBtn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || tid);
    b.addEventListener('click', (e) => {
      e.stopPropagation();
      if (typeof setTool === 'function') setTool(tid);
      renderPinnedQuickTools();
    });
    slot.appendChild(b);
  });
}

function applyToolboxConfig() {
  if (!toolboxConfig.hiddenGroups) toolboxConfig.hiddenGroups = {};
  if (!toolboxConfig.hiddenTools) toolboxConfig.hiddenTools = {};
  if (!toolboxConfig.collapsedGroups) toolboxConfig.collapsedGroups = {};
  if (!Array.isArray(toolboxConfig.pinnedTools)) toolboxConfig.pinnedTools = [];

  const sidebarEl = document.getElementById('sidebar');
  const pinnedSlot = document.getElementById('ggbPinnedSlot');

  // 1. Apply custom category order freely
  if (sidebarEl && Array.isArray(toolboxConfig.catOrder) && toolboxConfig.catOrder.length) {
    toolboxConfig.catOrder.forEach((key) => {
      const catEl = sidebarEl.querySelector(`:scope > .ggb-cat[data-cat="${key}"]`);
      if (catEl && pinnedSlot) {
        sidebarEl.insertBefore(catEl, pinnedSlot);
      }
    });
  }

  // 2. Apply category visibility & classic-mode collapse
  getAllGgbCatMeta().forEach(({ key, catEl }) => {
    const isHidden = key !== 'move' && Boolean(toolboxConfig.hiddenGroups[key]);
    catEl.classList.toggle('hidden-group', isHidden);
    if (toolboxConfig.collapsedGroups[key]) {
      catEl.classList.add('classic-collapsed');
    }
  });

  // 3. Apply individual tool visibility (only 'move' is locked so user never gets stuck)
  document.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
    const t = btn.dataset.tool;
    const hidden = t !== 'move' && Boolean(toolboxConfig.hiddenTools[t]);
    btn.classList.toggle('hidden-tool', hidden);
  });

  // 4. Render pinned favorite tools on top bar
  renderPinnedQuickTools();
}

function openCustomizeToolboxModal() {
  if (!toolboxConfig.hiddenGroups) toolboxConfig.hiddenGroups = {};
  if (!toolboxConfig.hiddenTools) toolboxConfig.hiddenTools = {};
  if (!Array.isArray(toolboxConfig.pinnedTools)) toolboxConfig.pinnedTools = [];

  const metas = getAllGgbCatMeta();
  const groupsHtml = metas.map(({ key, title, menuEl }, idx) => {
    const gChecked = !toolboxConfig.hiddenGroups[key] ? 'checked' : '';
    const toolsHtml = [];
    if (menuEl) {
      menuEl.querySelectorAll('.tool-btn[data-tool]').forEach((btn) => {
        const t = btn.dataset.tool;
        const locked = t === 'move';
        const tChecked = (locked || !toolboxConfig.hiddenTools[t]) ? 'checked' : '';
        const isPinned = toolboxConfig.pinnedTools.includes(t);
        const labelText = btn.textContent.replace(/^[^A-Za-zÀ-ỹ+]+/, '').trim() || btn.textContent.trim();
        toolsHtml.push(
          `<div class="cust-tool-row">
             <label class="cust-tool-lbl" style="flex:1;margin:0;">
               <input type="checkbox" data-cust-tool="${t}" ${tChecked} ${locked ? 'disabled' : ''} />
               <span>${labelText}</span>
             </label>
             <button type="button" class="cust-pin-toggle ${isPinned ? 'pinned' : ''}" data-pin-tool="${t}" title="${isPinned ? 'Bỏ ghim khỏi thanh nhanh' : 'Ghim lên thanh công cụ nhanh 1 chạm'}">★</button>
           </div>`
        );
      });
    }
    return (
      `<div class="cust-group" data-cust-cat-row="${key}">
         <div class="cust-group-bar">
           <label class="cust-group-head" style="margin:0;">
             <input type="checkbox" data-cust-group="${key}" ${gChecked} ${key === 'move' ? 'disabled' : ''} />
             <span>${title}</span>
           </label>
           <div class="cust-order-btns">
             <button type="button" class="mini-btn" data-cat-move="up:${key}" ${idx === 0 ? 'disabled' : ''} title="Đưa nhóm lên trước">↑</button>
             <button type="button" class="mini-btn" data-cat-move="down:${key}" ${idx === metas.length - 1 ? 'disabled' : ''} title="Đưa nhóm xuống sau">↓</button>
           </div>
         </div>
         <div class="cust-tools">${toolsHtml.join('')}</div>
       </div>`
    );
  });

  openModal(
    'Tùy chỉnh thanh công cụ tự do',
    `<p style="font-size:var(--fs-sm);color:var(--muted);margin:0 0 8px;">Bật/tắt tự do mọi nhóm và công cụ, dùng <b>↑ / ↓</b> để đổi thứ tự nhóm, hoặc bấm <b>★</b> để ghim công cụ yêu thích ra thanh bấm 1 chạm.</p>
     <div class="chip-row">
       <button type="button" class="chip-btn" id="profBasic">Hồ sơ: Cơ bản (Gọn)</button>
       <button type="button" class="chip-btn" id="profFull">Hồ sơ: VMO/IMO (Đầy đủ)</button>
       <button type="button" class="chip-btn" id="profReset">Khôi phục mặc định</button>
     </div>
     ${groupsHtml.join('')}`,
    [
      { label: 'Xong', primary: true, onClick: closeModal },
    ]
  );

  const body = document.getElementById('modalBody');
  body.addEventListener('change', (e) => {
    const gCb = e.target.closest('input[data-cust-group]');
    if (gCb) {
      toolboxConfig.hiddenGroups[gCb.dataset.custGroup] = !gCb.checked;
      saveToolboxConfig();
      applyToolboxConfig();
      return;
    }
    const tCb = e.target.closest('input[data-cust-tool]');
    if (tCb) {
      toolboxConfig.hiddenTools[tCb.dataset.custTool] = !tCb.checked;
      saveToolboxConfig();
      applyToolboxConfig();
    }
  });

  body.addEventListener('click', (e) => {
    const pinBtn = e.target.closest('[data-pin-tool]');
    if (pinBtn) {
      const tid = pinBtn.dataset.pinTool;
      const list = Array.isArray(toolboxConfig.pinnedTools) ? toolboxConfig.pinnedTools : [];
      const i = list.indexOf(tid);
      if (i >= 0) list.splice(i, 1);
      else list.push(tid);
      toolboxConfig.pinnedTools = list;
      pinBtn.classList.toggle('pinned', i < 0);
      saveToolboxConfig();
      applyToolboxConfig();
      return;
    }
    const mvBtn = e.target.closest('[data-cat-move]');
    if (mvBtn) {
      const [dir, key] = mvBtn.dataset.catMove.split(':');
      const order = getAllGgbCatMeta().map((m) => m.key);
      const idx = order.indexOf(key);
      if (idx < 0) return;
      const swapIdx = dir === 'up' ? idx - 1 : idx + 1;
      if (swapIdx < 0 || swapIdx >= order.length) return;
      [order[idx], order[swapIdx]] = [order[swapIdx], order[idx]];
      toolboxConfig.catOrder = order;
      saveToolboxConfig();
      applyToolboxConfig();
      openCustomizeToolboxModal();
    }
  });

  document.getElementById('profBasic').addEventListener('click', () => {
    toolboxConfig.hiddenGroups = { transform: true };
    toolboxConfig.hiddenTools = {
      ray: true, circle_diam: true, ext_bisector: true, common_tangents: true,
      mixtilinear_in: true, mixtilinear_ex: true, feuerbach: true, apollonius: true, lemoine: true, euler_center: true,
      polar: true, pole: true, harmonic_conj: true, symmedian: true, isogonal_conj: true, isotomic_conj: true, simson_line: true,
    };
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã chuyển sang hồ sơ Cơ bản (Gọn)');
  });

  document.getElementById('profFull').addEventListener('click', () => {
    toolboxConfig.hiddenGroups = {};
    toolboxConfig.hiddenTools = {};
    toolboxConfig.collapsedGroups = {};
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã bật toàn bộ công cụ VMO/IMO');
  });

  document.getElementById('profReset').addEventListener('click', () => {
    toolboxConfig = {
      collapsedGroups: {},
      hiddenGroups: {},
      hiddenTools: {},
      catOrder: ['move', 'point', 'line', 'polygon', 'circle', 'triangle', 'transform', 'measure', 'manage'],
      pinnedTools: [],
    };
    saveToolboxConfig();
    applyToolboxConfig();
    openCustomizeToolboxModal();
    showToast('Đã khôi phục cấu hình mặc định');
  });
}

// =========================================================================
// 8. TOOL HINTS, HANDLERS & INTERACTION
// =========================================================================
const TOOL_HINTS = {
  move: 'Con trỏ (Kéo): Kéo điểm xanh để dịch chuyển · Kéo vùng trống để di chuyển khung nhìn · Cuộn để Zoom',
  set_oxy: 'Oxy: Bấm một điểm làm gốc O, rồi bấm điểm P hoặc một đường để chỉ hướng Ox (Oy tự sinh) · Esc để thoát',
  smart_sketch: 'Vẽ tay: Bắt đầu vẽ từ bất kỳ điểm có sẵn nào · Quẹt thẳng = Đoạn · Khoanh vòng qua A, B, C = Đường tròn qua chúng · Gạch zíc-zắc = Xóa',
  point: 'Click để tạo điểm (tự động bắt dính giao điểm & đường cong)',
  segment: 'Chọn 2 điểm để dựng đoạn thẳng',
  line: 'Chọn 2 điểm để dựng đường thẳng vô hạn',
  ray: 'Tia: Chọn điểm gốc A, sau đó chọn điểm B xác định hướng tia',
  circle_cp: 'Đường tròn: Chọn tâm O, sau đó chọn 1 điểm trên đường tròn',
  circle_diam: 'Đường tròn đường kính AB: Chọn 2 đầu mút A, B',
  intersect: 'Giao điểm: Chọn 2 đối tượng (Đường thẳng / Đoạn / Tia / Đường tròn)',
  midpoint: 'Trung điểm / Tâm: Bấm vào đường tròn để lấy tâm, hoặc bấm đoạn thẳng / 2 điểm để lấy trung điểm',
  perp: 'Đường vuông góc: Chọn Điểm → Đường hoặc Đường → Điểm (xem trước live theo chuột)',
  foot_perp: 'Hình chiếu vuông góc: Chọn Điểm → Đường hoặc Đường → Điểm (xem trước live theo chuột)',
  parallel: 'Đường song song: Chọn Điểm → Đường hoặc Đường → Điểm (xem trước live theo chuột)',
  perp_bisector: 'Đường trung trực: Chọn 2 điểm A, B',
  angle_bisector: 'Phân giác trong: Chọn 3 điểm A, B (đỉnh góc), C',
  ext_bisector: 'Phân giác ngoài: Chọn 3 điểm A, B (đỉnh góc), C',
  tangents: 'Tiếp tuyến: Chọn 1 điểm P, sau đó chọn 1 đường tròn',
  common_tangents: 'Tiếp tuyến chung 2 đường tròn: Chọn lần lượt 2 đường tròn',
  homothety: 'Vị tự (Bước 1/3): Chọn điểm tâm vị tự O',
  inversion: 'Nghịch đảo (Bước 1/3): Chọn điểm tâm nghịch đảo O',
  sym_inversion: 'Nghịch đảo đối xứng (Bước 1/4): Chọn điểm tâm nghịch đảo O',
  spiral_sim: 'Vị tự quay (Bước 1/4): Chọn điểm tâm vị tự quay O',
  reflect_line: 'Đối xứng trục: Chọn đối tượng, rồi chọn đường thẳng trục đối xứng',
  reflect_point: 'Đối xứng tâm: Chọn đối tượng, rồi chọn điểm tâm đối xứng',
  translate_vec: 'Tịnh tiến theo vectơ AB: Chọn đối tượng cần tịnh tiến, rồi chọn điểm đầu A và điểm cuối B',
  find_center: 'Định vị tâm: Bấm vào bất kỳ đường tròn nào để tạo điểm tâm gắn DAG',
  measure_dist: 'Đo độ dài cạnh: Bấm vào 1 đoạn thẳng HOẶC chọn lần lượt 2 điểm A, B',
  measure_angle: 'Đo độ lớn góc: Chọn lần lượt 3 điểm A, B, C (B là đỉnh góc)',
  cmp_dist: 'So sánh 2 cạnh live: Chọn cạnh 1 (1 đoạn hoặc 2 điểm), rồi chọn cạnh 2',
  cmp_angle: 'So sánh 2 góc live: Chọn 2 góc đã đo HOẶC chọn 3 điểm góc 1 rồi 3 điểm góc 2',
  regular_polygon: 'Đa giác đều: Chọn 2 đỉnh liên tiếp A, B rồi nhập số cạnh n và hướng quay',
  angle_ray_expr: 'Tạo góc động: Chọn điểm A trên cạnh đầu, rồi chọn đỉnh góc B',
  circle_radius_expr: 'Đường tròn bán kính cho trước: Chọn tâm O rồi nhập bán kính hoặc chọn đoạn thẳng',
  polygon_fill: 'Vẽ đa giác: Click lần lượt các đỉnh rồi bấm lại đỉnh đầu để tạo vùng tô & cạnh đoạn thẳng thật',
  rotate_shape: 'Phép quay: Chọn đối tượng cần quay, chọn điểm tâm quay O, rồi nhập góc quay động',
  move_component: 'Dời cụm hình: Nhấn giữ và kéo bất kỳ điểm/hình nào để dịch chuyển nguyên cụm liên thông của nó',
  bind_point: 'Gán tính chất điểm: Chọn 1 điểm tự do A rồi chọn điểm đích (H, I, O...) để A dính theo · Bấm lại A đang gán để gỡ',
  locus: 'Quỹ tích: Bước 1 chọn điểm phụ thuộc P · Bước 2 chọn 1 hoặc nhiều điểm di chuyển · Nhấn Enter để vẽ',
  homothety_centers: 'Tâm vị tự ngoài & trong: Chọn lần lượt 2 đường tròn',
  miquel_spiral_center: 'Tâm vị tự quay (AB → CD): Chọn lần lượt 4 điểm A, B, C, D',
  circumcircle: 'Đường tròn ngoại tiếp: Chọn 3 đỉnh A, B, C',
  incircle: 'Đường tròn nội tiếp: Chọn 3 đỉnh A, B, C',
  excircle: 'Đường tròn bàng tiếp góc A: Chọn 3 đỉnh A (góc bàng tiếp), B, C',
  euler_circle: 'Đường tròn Euler (9 điểm): Chọn 3 đỉnh A, B, C',
  mixtilinear_in: 'Đường tròn Mixtilinear nội tiếp góc A: Chọn 3 đỉnh A, B, C',
  mixtilinear_ex: 'Đường tròn Mixtilinear ngoài góc A: Chọn đỉnh A trước, rồi 2 đỉnh B, C',
  feuerbach: 'Điểm Feuerbach Fₑ (tiếp điểm (I) và (Euler)): Chọn 3 đỉnh A, B, C',
  apollonius: 'Đường tròn A-Apollonius: Chọn đỉnh A trước, rồi 2 đỉnh B, C (cân tại A → đường trung trực BC)',
  circumcenter: 'Tâm ngoại tiếp O: Chọn 3 đỉnh A, B, C',
  incenter: 'Tâm nội tiếp I: Chọn 3 đỉnh A, B, C',
  excenter: 'Tâm bàng tiếp Ia: Chọn 3 đỉnh A, B, C',
  orthocenter: 'Trực tâm H: Chọn 3 đỉnh A, B, C',
  centroid: 'Trọng tâm G: Chọn 3 đỉnh A, B, C',
  lemoine: 'Điểm Lemoine K: Chọn 3 đỉnh A, B, C',
  euler_center: 'Tâm đường tròn Euler N: Chọn 3 đỉnh A, B, C',
  radical_axis: 'Trục đẳng phương: Chọn 2 đường tròn',
  radical_center: 'Tâm đẳng phương: Chọn 3 đường tròn',
  polar: 'Đường đối cực: Chọn 1 điểm P, sau đó chọn 1 đường tròn',
  pole: 'Cực của đường thẳng: Chọn 1 đường thẳng/đoạn, sau đó chọn 1 đường tròn',
  harmonic_conj: 'Liên hợp điều hòa D của C qua A, B: Chọn lần lượt 3 điểm A, B, C',
  symmedian: 'Đường đối trung từ đỉnh A: Chọn 3 đỉnh A, B, C',
  isogonal_conj: 'Liên hợp đẳng giác P*: Chọn điểm P trước, rồi 3 đỉnh A, B, C',
  isotomic_conj: 'Liên hợp đẳng cự: Chọn điểm P trước, rồi 3 đỉnh A, B, C',
  simson_line: 'Đường thẳng Simson của P: Chọn điểm P trước, rồi 3 đỉnh A, B, C',
  delete: 'Click vào đối tượng muốn xóa (xóa kèm các đối tượng phụ thuộc)',
  toggle_vis: 'Ẩn/hiện hình: Click từng hình hoặc kéo khung để ẩn / hiện hàng loạt nhiều đối tượng',
  toggle_label: 'Ẩn/hiện tên: Click trực tiếp vào bất kỳ đối tượng nào để ẩn hoặc hiện nhãn tên',
  rename_obj: 'Đổi tên đối tượng: Click vào điểm/đường/tròn muốn đổi tên (hỗ trợ chỉ số dưới A_{1})',
};

// v15.4: dùng chung cho công cụ Giao điểm và phím tắt Ctrl+Shift+I
function createIntersectionsForPair(id1, id2) {
  const n1 = engine.nodes.get(id1);
  const n2 = engine.nodes.get(id2);
  if (!n1 || !n2 || !n1.result.defined || !n2.result.defined) { showToast('Đối tượng chưa xác định'); return 0; }
  const pts = intersectShapes(n1.result.value, n2.result.value);
  if (pts.length === 0) {
    showToast('Hai đối tượng hiện chưa có giao điểm');
    return 0;
  }
  const findExistingPointAt = (pt) => {
    for (const id of engine.order) {
      const en = engine.nodes.get(id);
      if (!en || !en.result.defined || en.result.value.kind !== 'point') continue;
      if (Math.hypot(en.result.value.x - pt.x, en.result.value.y - pt.y) < 1e-4) return en;
    }
    return null;
  };
  let addedCount = 0;
  const reusedLabels = [];
  for (let idx = 0; idx < pts.length; idx++) {
    const dup = findExistingPointAt(pts[idx]);
    if (dup) {
      if (!dup.style.visible) dup.style.visible = true;
      reusedLabels.push(dup.label || dup.id);
    } else {
      engine.addNode({
        type: 'intersection',
        deps: [id1, id2],
        params: { index: idx },
        recordHistory: addedCount === 0,
      });
      addedCount++;
    }
  }
  if (addedCount === 0 && reusedLabels.length) {
    showToast(`Giao điểm đã tồn tại (${reusedLabels.join(', ')}) — không tạo trùng`);
  } else if (reusedLabels.length) {
    showToast(`Đã tạo ${addedCount} giao điểm mới (giữ nguyên ${reusedLabels.join(', ')})`);
  } else if (addedCount) {
    showToast(`Đã tạo ${addedCount} giao điểm`);
  }
  return addedCount;
}

function showToast(msg) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.classList.add('show');
  clearTimeout(t._timer);
  t._timer = setTimeout(() => t.classList.remove('show'), 2400);
}

function updateHint(custom) {
  document.getElementById('hintPill').textContent = custom || TOOL_HINTS[uiState.tool] || '';
  const cancelBtn = document.getElementById('btnCancelStep');
  if (cancelBtn) {
    const hasStep = uiState.selection.length > 0 || (typeof comparePickBuf !== 'undefined' && (comparePickBuf.first || (comparePickBuf.pts && comparePickBuf.pts.length > 0)));
    cancelBtn.classList.toggle('visible', !!hasStep);
  }
}
const setHint = updateHint;

function syncUI() {
  const noUndo = engine.undoStack.length === 0;
  if (typeof markProjectDirty === 'function') markProjectDirty('scene');
  document.getElementById('btnUndo').disabled = noUndo;
  document.getElementById('mobUndo').disabled = noUndo;
  document.getElementById('btnRedo').disabled = engine.redoStack.length === 0;
  document.getElementById('objCount').textContent = String(engine.order.length);
  document.getElementById('zoomReadout').textContent =
    'Zoom: ' + Math.round((camera.scale / 55) * 100) + '%';

  const listEl = document.getElementById('objList');
  if (!document.getElementById('drawer').classList.contains('hidden')) {
    listEl.innerHTML = '';
    for (const id of engine.order) {
      const n = engine.nodes.get(id);
      if (!n) continue;
      const row = document.createElement('div');
      row.className = 'obj-item' + (n.result.defined ? '' : ' undef');
      const displayLbl = n.label || `(${n.type})`;
      let sub = '';
      if (!n.result.defined) sub = 'suy biến / vô định';
      else if (n.type === 'free_point') sub = `(${n.params.x.toFixed(1)}, ${n.params.y.toFixed(1)})`;
      else if (n.type === 'point_on_object') sub = `trượt trên ${engine.nodes.get(n.deps[0])?.label || 'hình'}`;
      else if (n.type === 'inversion_expr') sub = `I(${engine.nodes.get(n.params.centerId)?.label || 'O'}, ${n.params.exprRaw})`;
      else if (n.type === 'sym_inversion_expr') sub = `S∘I(${engine.nodes.get(n.params.centerId)?.label || 'O'}, ${n.params.exprRaw})`;
      else if (n.type === 'homothety_expr') sub = `H(${engine.nodes.get(n.params.centerId)?.label || 'O'}, ${n.params.kRaw})`;
      else if (n.type === 'spiral_expr') sub = `S(${engine.nodes.get(n.params.centerId)?.label || 'O'}, ${n.params.kRaw}, ${n.params.dir === -1 ? '↻' : '↺'}${n.params.angRaw})`;
      else sub = `${n.type}(${n.deps.map((d) => engine.nodes.get(d)?.label || d).join(', ')})`;

      row.innerHTML = `
        <div class="obj-meta">
          <input type="color" class="color-pick" data-act="color" data-id="${n.id}" value="${n.style.color}" title="Đổi màu" />
          <div class="obj-text">
            <button class="obj-label-btn" data-act="rename" data-id="${n.id}" title="Đổi tên nhãn">${formatLabelHtml(displayLbl)}</button>
            <div class="obj-sub">${sub}</div>
          </div>
        </div>
        <div class="obj-actions">
          <button class="mini-btn ${n.style.dashed ? 'on' : ''}" data-act="dash" data-id="${n.id}" title="Nét đứt">┄</button>
          <button class="mini-btn" data-act="vis" data-id="${n.id}" title="Ẩn/hiện">${n.style.visible ? '👁' : '🚫'}</button>
          <button class="mini-btn" data-act="del" data-id="${n.id}" title="Xóa">✕</button>
        </div>
      `;
      listEl.appendChild(row);
    }
  }
}

function setTool(tool) {
  // v15.4 · 3.5: chọn điểm/đối tượng rồi bấm "Ẩn/Hiện hình" → ẩn ngay + vào chế độ Ẩn/Hiện liên tục
  let preHide = null;
  if (tool === 'toggle_vis' && uiState.tool !== 'toggle_vis') {
    const ids = new Set(uiState.multiSelected);
    if (uiState.popoverNodeId) ids.add(uiState.popoverNodeId);
    if (uiState.tool === 'move') for (const id of uiState.selection) ids.add(id);
    preHide = Array.from(ids).map((id) => engine.nodes.get(id)).filter((n) => n && n.style && n.style.visible);
  }
  closeStylePopover();
  uiState.tool = tool;
  uiState.selection = [];
  if (tool === 'toggle_vis') {
    if (preHide && preHide.length) {
      engine.pushHistory();
      for (const n of preHide) n.style.visible = false;
      showToast(`Đã ẩn ${preHide.length} đối tượng — đang ở chế độ Ẩn/Hiện: bấm để ẩn thêm hoặc hiện lại (Esc để thoát)`);
    }
    uiState.multiSelected.clear();
    if (typeof updateBulkDeleteBtn === 'function') updateBulkDeleteBtn();
    if (preHide && preHide.length) syncUI();
  }
  document.body.classList.toggle('vis-mode', tool === 'toggle_vis');
  if (typeof syncOxyButtons === 'function') syncOxyButtons();
  uiState.sketching = false;
  uiState.sketchPts = [];
  uiState.sketchTouchedIds.clear();
  const sessionTools = new Set(['inversion', 'sym_inversion', 'homothety', 'spiral_sim']);
  if (!sessionTools.has(tool)) {
    uiState.invSession = null;
    updateSessionBar();
  } else {
    uiState.invSession = { mode: tool, step: 'center' };
    updateSessionBar();
  }
  document.querySelectorAll('.tool-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.tool === tool);
  });
  document.getElementById('mobMove').classList.toggle('active', tool === 'move');
  document.getElementById('mobSketch').classList.toggle('active', tool === 'smart_sketch');
  document.getElementById('homothetyBox').classList.remove('visible');
  document.getElementById('spiralBox').classList.remove('visible');
  canvas.style.cursor = tool === 'move' ? 'grab' : 'crosshair';
  canvas.classList.toggle('cursor-cross', tool !== 'move');
  const ib = document.getElementById('inkBar'); if (ib) ib.classList.toggle('open', tool === 'free_ink');
  const lcBtn = document.getElementById('btnConfirmLocus'); if (lcBtn && tool !== 'locus') lcBtn.classList.remove('visible');
  if (window.innerWidth <= 780) setSidebarOpen(false);
  updateHint();
  scheduler.requestRender();
}

function handleToolClick(sx, sy) {
  const tool = uiState.tool;

  if (tool && tool.startsWith('macro:')) {
    handleMacroToolClick(tool.slice(6), sx, sy);
    return;
  }

  if (tool === 'inversion' || tool === 'sym_inversion' || tool === 'homothety' || tool === 'spiral_sim') {
    handleInversionSessionClick(sx, sy);
    return;
  }

  if (tool === 'toggle_vis') {
    const hit = hitTest(sx, sy);
    if (hit) {
      engine.pushHistory();
      hit.style.visible = !hit.style.visible;
      showToast(hit.style.visible ? `Đã hiện ${hit.label || hit.type}` : `Đã ẩn ${hit.label || hit.type}`);
      syncUI(); scheduler.requestRender();
    } else {
      showToast('Hãy bấm trực tiếp lên điểm, cạnh hoặc đường tròn muốn ẩn/hiện');
    }
    return;
  }

  if (tool === 'toggle_label') {
    let hit = hitTest(sx, sy);
    if (!hit) {
      hit = hitTest(sx - 10, sy + 8, (n) => n.result.defined && n.result.value.kind === 'point');
    }
    if (hit) {
      engine.pushHistory();
      const currentlyShown = !hit.style.hideLabel && Boolean(hit.label);
      if (currentlyShown) {
        hit.style.hideLabel = true;
        showToast(`Đã ẩn tên ${hit.label}`);
      } else {
        if (!hit.label) {
          const k = hit.result.value.kind;
          hit.label = engine.nextLabel(k === 'point' ? 'point' : k === 'circle' ? 'circle' : 'line');
        }
        hit.style.hideLabel = false;
        if (!uiState.showLabels) {
          uiState.showLabels = true;
          const b = document.getElementById('btnLabels');
          if (b) b.classList.add('active');
        }
        showToast(`Đã hiện tên ${hit.label}`);
      }
      syncUI(); scheduler.requestRender();
    } else {
      showToast('Hãy bấm vào đối tượng hoặc chữ tên để ẩn/hiện nhãn');
    }
    return;
  }

  // v15.4: chọn gốc O và hướng Ox cho hệ toạ độ Oxy (giải bằng phương pháp toạ độ)
  if (tool === 'set_oxy') {
    if (uiState.selection.length === 0) {
      const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
      if (!hitPt) { showToast('Bấm vào một điểm để làm gốc toạ độ O'); return; }
      uiState.selection = [hitPt.id];
      updateHint(`Gốc O = ${hitPt.label || 'điểm đã chọn'}. Bây giờ bấm một điểm P (Ox hướng theo OP) hoặc một đường thẳng/đoạn/tia (Ox song song với nó)`);
    } else {
      const originId = uiState.selection[0];
      const hitPt = hitTest(sx, sy, (n) => n.id !== originId && n.result.defined && n.result.value.kind === 'point');
      const hitLn = hitPt ? null : hitTest(sx, sy, (n) => n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind));
      const dir = hitPt || hitLn;
      if (!dir) { showToast('Bấm vào một điểm khác O, hoặc một đường thẳng / đoạn / tia để chỉ hướng Ox'); return; }
      uiState.oxy = { originId, dirId: dir.id, dirKind: hitPt ? 'point' : 'line', unitMode: hitPt ? 'dir' : 'world' };
      uiState.showAxes = true;
      const O = engine.nodes.get(originId);
      showToast(`Oxy: O = ${O.label || 'O'}, Ox ${hitPt ? 'hướng ' + (dir.label || 'P') : 'song song ' + (dir.label || 'đường đã chọn')}${hitPt ? ' · 1 đơn vị = độ dài OP' : ''}`);
      markProjectDirty('scene');
      setTool('move');
      syncOxyButtons();
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  if (tool === 'rename_obj') {
    const hit = hitTest(sx, sy);
    if (hit) openRenameModal(hit);
    return;
  }

  if (tool === 'point') {
    resolveSmartPointAt(sx, sy, true);
    syncUI(); scheduler.requestRender();
    return;
  }

  if (tool === 'delete') {
    const hit = hitTest(sx, sy);
    if (hit) {
      engine.deleteNode(hit.id);
      showToast(`Đã xóa ${hit.label || hit.type} và các hình phụ thuộc`);
      syncUI(); scheduler.requestRender();
    }
    return;
  }

  // Merged GeoGebra-style Midpoint / Circle Center tool
  if (tool === 'midpoint') {
    if (uiState.selection.length === 0) {
      const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
      const hitCirc = !hitPt ? hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle') : null;
      const hitSeg = (!hitPt && !hitCirc) ? hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'segment') : null;
      if (hitCirc) {
        const created = engine.addNode({ type: 'find_center', deps: [hitCirc.id] });
        triggerDraftingAnim(created);
        showToast(`Đã định vị tâm ${created.label} của đường tròn`);
        syncUI(); scheduler.requestRender();
        return;
      }
      if (hitSeg) {
        const created = engine.addNode({ type: 'midpoint', deps: [hitSeg.id] });
        triggerDraftingAnim(created);
        showToast(`Đã tạo trung điểm ${created.label}`);
        syncUI(); scheduler.requestRender();
        return;
      }
      const pt = resolveSmartPointAt(sx, sy, true);
      uiState.selection.push(pt.id);
      updateHint('Trung điểm: Chọn điểm thứ 2 (hoặc bấm khoảng trống để tạo điểm)');
      syncUI(); scheduler.requestRender();
      return;
    } else {
      const pt = resolveSmartPointAt(sx, sy, true);
      if (pt.id !== uiState.selection[0]) {
        const created = engine.addNode({ type: 'midpoint', deps: [uiState.selection[0], pt.id] });
        triggerDraftingAnim(created);
      }
      uiState.selection = [];
      updateHint();
      syncUI(); scheduler.requestRender();
      return;
    }
  }

  // 2-point tools
  if (['segment', 'line', 'ray', 'circle_cp', 'circle_diam', 'perp_bisector'].includes(tool)) {
    const pt = resolveSmartPointAt(sx, sy, true);
    uiState.selection.push(pt.id);
    if (uiState.selection.length === 2) {
      if (uiState.selection[0] !== uiState.selection[1]) {
        engine.addNode({
          type: tool,
          deps: [...uiState.selection],
          style: tool === 'perp_bisector' ? { dashed: true } : {},
        });
      }
      uiState.selection = [];
    }
    updateHint();
    syncUI(); scheduler.requestRender();
    return;
  }

  // 3-point tools
  if ([
    'circumcircle', 'incircle', 'excircle', 'euler_circle', 'mixtilinear_in', 'mixtilinear_ex', 'feuerbach', 'apollonius',
    'circumcenter', 'incenter', 'excenter', 'orthocenter', 'centroid', 'lemoine', 'euler_center',
    'angle_bisector', 'ext_bisector', 'symmedian', 'harmonic_conj',
  ].includes(tool)) {
    const pt = resolveSmartPointAt(sx, sy, true);
    if (!uiState.selection.includes(pt.id)) uiState.selection.push(pt.id);
    if (uiState.selection.length === 3) {
      const dashedTools = new Set(['angle_bisector', 'ext_bisector', 'symmedian']);
      let customLbl = undefined;
      if (tool === 'mixtilinear_in') {
        const vA = engine.nodes.get(uiState.selection[0])?.label || 'A';
        const cleanBase = vA.replace(/_\{([^}]+)\}/g, '$1');
        customLbl = `${cleanBase}_{mix}`;
      }
      if (tool === 'mixtilinear_ex') {
        const vA = engine.nodes.get(uiState.selection[0])?.label || 'A';
        customLbl = `${vA.replace(/_\{([^}]+)\}/g, '$1')}_{mix-ex}`;
      } else if (tool === 'feuerbach') {
        customLbl = engine.nextLabel('point', 'F_e');
      }
      const created = engine.addNode({
        type: tool,
        deps: [...uiState.selection],
        label: customLbl,
        style: dashedTools.has(tool) ? { dashed: true } : {},
      });
      triggerDraftingAnim(created);
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // 4-point tools
  if (['isogonal_conj', 'isotomic_conj', 'simson_line', 'miquel_spiral_center'].includes(tool)) {
    const pt = resolveSmartPointAt(sx, sy, true);
    if (!uiState.selection.includes(pt.id)) uiState.selection.push(pt.id);
    if (uiState.selection.length === 4) {
      const pNode = engine.nodes.get(uiState.selection[0]);
      const lbl = tool === 'isogonal_conj' ? `${pNode.label}*`
        : tool === 'miquel_spiral_center' ? 'Z'
        : tool === 'simson_line' ? '' : undefined;
      engine.addNode({
        type: tool,
        deps: [...uiState.selection],
        label: lbl,
        style: tool === 'simson_line' ? { dashed: true, hideLabel: true } : {},
      });
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Intersection
  if (tool === 'intersect') {
    const hit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind !== 'point');
    if (!hit) return;
    if (!uiState.selection.includes(hit.id)) uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      createIntersectionsForPair(uiState.selection[0], uiState.selection[1]);
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Phase 2: Bidirectional Point <-> Linear tools (perp, parallel, foot_perp)
  if (tool === 'perp' || tool === 'parallel' || tool === 'foot_perp') {
    const isLinearNode = (n) => n && n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind);
    if (uiState.selection.length === 0) {
      const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
      const hitLine = !hitPt ? hitTest(sx, sy, isLinearNode) : null;
      if (hitLine) {
        uiState.selection.push(hitLine.id);
        updateHint('Đã chọn đường thẳng — chọn điểm (hoặc bấm khoảng trống) để dựng');
      } else {
        const pt = hitPt || resolveSmartPointAt(sx, sy, true);
        uiState.selection.push(pt.id);
        updateHint(`Đã chọn điểm ${pt.label || ''} — hãy chọn đường thẳng, đoạn thẳng hoặc tia`);
      }
      syncUI(); scheduler.requestRender();
      return;
    } else {
      const firstNode = engine.nodes.get(uiState.selection[0]);
      const firstIsLinear = isLinearNode(firstNode);
      let ptId = null, lineId = null;
      if (firstIsLinear) {
        const pt = resolveSmartPointAt(sx, sy, true);
        ptId = pt.id;
        lineId = firstNode.id;
      } else {
        const hitLine = hitTest(sx, sy, isLinearNode);
        if (!hitLine) { showToast('Hãy chọn một đường thẳng, đoạn thẳng hoặc tia'); return; }
        ptId = firstNode.id;
        lineId = hitLine.id;
      }
      const created = engine.addNode({
        type: tool,
        deps: [ptId, lineId],
        style: tool === 'foot_perp' ? {} : { dashed: true },
      });
      triggerDraftingAnim(created);
      uiState.selection = [];
      updateHint();
      syncUI(); scheduler.requestRender();
      return;
    }
  }

  // Tangents: Point + Circle
  if (tool === 'tangents') {
    const needPoint = uiState.selection.length === 0;
    const hit = needPoint
      ? resolveSmartPointAt(sx, sy, true)
      : hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
    if (!hit) { showToast('Hãy chọn một đường tròn'); return; }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      const pN = engine.nodes.get(uiState.selection[0]);
      const cN = engine.nodes.get(uiState.selection[1]);
      const lines = tangentLinesFromPoint(pN.result.value, cN.result.value);
      if (lines.length === 0) showToast('Điểm đang nằm bên trong đường tròn');
      else {
        engine.addNode({ type: 'tangents', deps: [...uiState.selection], params: { index: 0 }, label: '', style: { hideLabel: true } });
        if (lines.length === 2) {
          engine.addNode({ type: 'tangents', deps: [...uiState.selection], params: { index: 1 }, label: '', style: { hideLabel: true }, recordHistory: false });
        }
      }
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // 2-circle tools: radical_axis, common_tangents, homothety_centers
  if (tool === 'radical_axis' || tool === 'common_tangents' || tool === 'homothety_centers') {
    const hit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
    if (!hit) { showToast('Hãy chọn đường tròn'); return; }
    if (!uiState.selection.includes(hit.id)) uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      if (tool === 'radical_axis') {
        engine.addNode({ type: 'radical_axis', deps: [...uiState.selection], style: { dashed: true } });
      } else if (tool === 'common_tangents') {
        const c1 = engine.nodes.get(uiState.selection[0]).result.value;
        const c2 = engine.nodes.get(uiState.selection[1]).result.value;
        const lines = commonTangentsOf(c1, c2);
        if (lines.length === 0) showToast('Hai đường tròn không có tiếp tuyến chung');
        else {
          lines.forEach((_, idx) => {
            engine.addNode({
              type: 'common_tangents',
              deps: [...uiState.selection],
              params: { index: idx },
              label: '',
              style: { hideLabel: true, dashed: idx >= 2 },
              recordHistory: idx === 0,
            });
          });
        }
      } else {
        engine.addNode({ type: 'homothety_centers', deps: [...uiState.selection], params: { index: 0 }, label: 'S+' });
        engine.addNode({ type: 'homothety_centers', deps: [...uiState.selection], params: { index: 1 }, label: 'S-', recordHistory: false });
      }
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // 3-circle tool: radical_center
  if (tool === 'radical_center') {
    const hit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
    if (!hit) { showToast('Hãy chọn 3 đường tròn'); return; }
    if (!uiState.selection.includes(hit.id)) uiState.selection.push(hit.id);
    if (uiState.selection.length === 3) {
      engine.addNode({ type: 'radical_center', deps: [...uiState.selection], label: 'R' });
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Polar (Point + Circle) & Pole (Line + Circle)
  if (tool === 'polar' || tool === 'pole') {
    const step0 = uiState.selection.length === 0;
    const hit = step0
      ? (tool === 'polar'
        ? resolveSmartPointAt(sx, sy, true)
        : hitTest(sx, sy, (n) => n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind)))
      : hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
    if (!hit) { showToast(step0 ? 'Hãy chọn đường thẳng/đoạn thẳng' : 'Hãy chọn đường tròn'); return; }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      engine.addNode({ type: tool, deps: [...uiState.selection], style: tool === 'polar' ? { dashed: true } : {} });
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Reflection across line
  if (tool === 'reflect_line') {
    const hit = uiState.selection.length === 0
      ? hitTest(sx, sy)
      : hitTest(sx, sy, (n) => n.result.defined && ['line', 'segment', 'ray'].includes(n.result.value.kind));
    if (!hit) { showToast(uiState.selection.length === 0 ? 'Chọn đối tượng cần đối xứng' : 'Chọn đường thẳng làm trục'); return; }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      const src = engine.nodes.get(uiState.selection[0]);
      const isPt = src?.result?.value?.kind === 'point';
      engine.addNode({ type: 'reflect_line', deps: [...uiState.selection], label: isPt ? `${src.label}'` : '', style: { hideLabel: !isPt } });
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Homothety / Spiral Similarity / Point Reflection
  if (tool === 'homothety' || tool === 'spiral_sim' || tool === 'reflect_point') {
    const hit = uiState.selection.length === 0
      ? hitTest(sx, sy)
      : hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hit) { showToast(uiState.selection.length === 0 ? 'Chọn đối tượng cần biến đổi' : 'Chọn điểm làm tâm O'); return; }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 2) {
      const src = engine.nodes.get(uiState.selection[0]);
      const isPt = src?.result?.value?.kind === 'point';
      let params = {};
      if (tool === 'homothety') {
        const k = parseFloat(document.getElementById('homothetyK').value);
        params = { k: Number.isFinite(k) ? k : 0.5 };
      } else if (tool === 'spiral_sim') {
        const k = parseFloat(document.getElementById('spiralK').value);
        const ang = parseFloat(document.getElementById('spiralAngle').value);
        params = { k: Number.isFinite(k) ? k : 1.2, angleDeg: Number.isFinite(ang) ? ang : 45 };
      }
      engine.addNode({ type: tool, deps: [...uiState.selection], params, label: isPt ? `${src.label}'` : '', style: { hideLabel: !isPt } });
      uiState.selection = [];
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Translation by vector AB: select object -> point A -> point B
  if (tool === 'translate_vec') {
    const hit = uiState.selection.length === 0
      ? hitTest(sx, sy)
      : hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hit) {
      showToast(
        uiState.selection.length === 0
          ? 'Chọn đối tượng cần tịnh tiến'
          : (uiState.selection.length === 1 ? 'Chọn điểm đầu A của vectơ' : 'Chọn điểm cuối B của vectơ')
      );
      return;
    }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 1) {
      setHint('Tịnh tiến (Bước 2/3): Chọn điểm đầu A của vectơ tịnh tiến');
    } else if (uiState.selection.length === 2) {
      setHint('Tịnh tiến (Bước 3/3): Chọn điểm cuối B của vectơ tịnh tiến');
    } else if (uiState.selection.length === 3) {
      const src = engine.nodes.get(uiState.selection[0]);
      const isPt = src?.result?.value?.kind === 'point';
      const created = engine.addNode({
        type: 'translate_vec',
        deps: [...uiState.selection],
        label: isPt ? `${src.label}'` : '',
        style: { hideLabel: !isPt },
      });
      triggerDraftingAnim(created);
      uiState.selection = [];
      setHint();
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // v10: Find Circle Center
  if (tool === 'find_center') {
    const hit = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'circle');
    if (!hit) { showToast('Hãy bấm vào một đường tròn để định vị tâm'); return; }
    const created = engine.addNode({ type: 'find_center', deps: [hit.id] });
    triggerDraftingAnim(created);
    showToast(`Đã định vị tâm ${created.label} của đường tròn`);
    syncUI(); scheduler.requestRender();
    return;
  }

  // v10: Measure Distance (1 segment OR 2 points)
  if (tool === 'measure_dist') {
    if (uiState.selection.length === 0) {
      const hitSeg = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'segment');
      const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
      if (hitPt) {
        uiState.selection.push(hitPt.id);
        setHint('Đo độ dài: Chọn điểm thứ 2 để đo khoảng cách');
      } else if (hitSeg) {
        engine.addNode({ type: 'measure_dist', deps: [hitSeg.id], label: '', style: { hideLabel: true } });
        showToast('Đã hiện độ dài cạnh live');
      } else {
        showToast('Hãy chọn một đoạn thẳng hoặc 2 điểm');
      }
    } else {
      const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
      if (!hitPt || hitPt.id === uiState.selection[0]) { showToast('Chọn điểm thứ 2 khác điểm đầu'); return; }
      engine.addNode({ type: 'measure_dist', deps: [uiState.selection[0], hitPt.id], label: '', style: { hideLabel: true } });
      uiState.selection = [];
      setHint();
      showToast('Đã hiện khoảng cách giữa 2 điểm live');
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // v10/v11: Measure Angle (3 points A, B, C with vertex B + Auto-Point + Live Preview)
  if (tool === 'measure_angle') {
    const hitPt = resolveSmartPointAt(sx, sy, true);
    if (!hitPt || uiState.selection.includes(hitPt.id)) { showToast('Hãy chọn 3 điểm phân biệt'); return; }
    uiState.selection.push(hitPt.id);
    if (uiState.selection.length === 1) setHint('Đo góc (2/3): Chọn đỉnh góc B');
    else if (uiState.selection.length === 2) setHint('Đo góc (3/3): Chọn điểm thứ 3 C');
    else if (uiState.selection.length === 3) {
      engine.addNode({ type: 'measure_angle', deps: [...uiState.selection], label: '', style: { hideLabel: true } });
      uiState.selection = [];
      setHint();
      showToast('Đã hiện độ lớn góc live');
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // v14: Locus tool (Target point P -> 1 or more driver points -> Enter)
  if (tool === 'locus') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hitPt) { showToast('Hãy bấm vào một điểm'); return; }
    if (uiState.selection.length === 0) {
      uiState.selection.push(hitPt.id);
      updateHint(`Quỹ tích của ${hitPt.label}: Chọn 1 hoặc nhiều điểm di chuyển (rồi nhấn Enter)`);
    } else {
      if (hitPt.id === uiState.selection[0]) { showToast('Điểm di chuyển phải khác điểm quỹ tích'); return; }
      if (hitPt.type !== 'point_on_object' && hitPt.type !== 'free_point') {
        showToast('Hãy chọn điểm trượt trên hình hoặc điểm tự do làm điểm di chuyển');
        return;
      }
      if (!uiState.selection.includes(hitPt.id)) uiState.selection.push(hitPt.id);
      const pLbl = engine.nodes.get(uiState.selection[0])?.label || 'P';
      const dLbls = uiState.selection.slice(1).map((id) => engine.nodes.get(id)?.label || id).join(', ');
      updateHint(`Quỹ tích của ${pLbl} — Điểm di chuyển: ${dLbls}. Nhấn Enter để vẽ`);
      document.getElementById('btnConfirmLocus').classList.add('visible');
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // v13 Phase 3: Rotate Shape around Center O by Dynamic Angle
  if (tool === 'rotate_shape') {
    const hit = uiState.selection.length === 0
      ? hitTest(sx, sy)
      : hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hit) { showToast(uiState.selection.length === 0 ? 'Chọn đối tượng cần quay' : 'Chọn điểm làm tâm quay O'); return; }
    uiState.selection.push(hit.id);
    if (uiState.selection.length === 1) {
      updateHint(`Phép quay (2/2): Đã chọn ${hit.label || hit.type} — chọn điểm tâm quay O`);
    } else if (uiState.selection.length === 2) {
      const [srcId, centerId] = uiState.selection;
      uiState.selection = [];
      updateHint();
      openRotateShapeModal(srcId, centerId);
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // v13 Phase 3: Bind / Unbind Point Property (e.g., make free point A follow Orthocenter H)
  if (tool === 'bind_point') {
    const hitPt = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'point');
    if (!hitPt) { showToast('Hãy bấm vào một điểm'); return; }
    if (uiState.selection.length === 0) {
      if (hitPt.type === 'bound_point') {
        unbindPointProperty(hitPt.id);
        syncUI(); scheduler.requestRender();
        return;
      }
      if (hitPt.type !== 'free_point') {
        showToast('Hãy chọn một điểm tự do (hoặc điểm đang gán để gỡ ràng buộc)');
        return;
      }
      uiState.selection.push(hitPt.id);
      updateHint(`Gán tính chất cho ${hitPt.label}: Bấm vào điểm đích (vd: Trực tâm H, Tâm nội I...)`);
    } else {
      const freeId = uiState.selection[0];
      uiState.selection = [];
      updateHint();
      const res = bindPointToTarget(freeId, hitPt.id);
      showToast(res.ok ? res.msg : res.error);
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Phase 3: Regular Polygon (2 consecutive vertices -> modal for n & dir)
  if (tool === 'regular_polygon') {
    const pt = resolveSmartPointAt(sx, sy, true);
    if (!uiState.selection.includes(pt.id)) uiState.selection.push(pt.id);
    if (uiState.selection.length === 1) {
      updateHint(`Đa giác đều (2/2): Đã chọn ${pt.label} — chọn đỉnh liên tiếp thứ 2`);
    } else if (uiState.selection.length === 2) {
      const [aId, bId] = uiState.selection;
      uiState.selection = [];
      updateHint();
      openRegularPolygonModal(aId, bId);
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Phase 3: Directed Angle / Ray by Dynamic Angle Expression (A -> vertex B -> modal)
  if (tool === 'angle_ray_expr') {
    const pt = resolveSmartPointAt(sx, sy, true);
    if (!uiState.selection.includes(pt.id)) uiState.selection.push(pt.id);
    if (uiState.selection.length === 1) {
      updateHint(`Tạo góc động (2/2): Đã chọn cạnh đầu qua ${pt.label} — chọn đỉnh góc B`);
    } else if (uiState.selection.length === 2) {
      const [aId, bId] = uiState.selection;
      uiState.selection = [];
      updateHint();
      openDirectedAngleModal(aId, bId);
    }
    syncUI(); scheduler.requestRender();
    return;
  }

  // Phase 3: Circle by Center + Dynamic Radius (number / expr / pick segment)
  if (tool === 'circle_radius_expr') {
    if (uiState.selection.length === 1 && uiState.circleRadPickSeg) {
      const hitSeg = hitTest(sx, sy, (n) => n.result.defined && n.result.value.kind === 'segment');
      if (!hitSeg) { showToast('Hãy bấm vào một đoạn thẳng trên hình để lấy bán kính động'); return; }
      const centerId = uiState.selection[0];
      uiState.selection = [];
      uiState.circleRadPickSeg = false;
      const created = engine.addNode({
        type: 'circle_radius_expr',
        deps: [centerId, hitSeg.id],
        params: { centerId, segId: hitSeg.id },
      });
      triggerDraftingAnim(created);
      updateHint();
      syncUI(); scheduler.requestRender();
      showToast('Đã dựng đường tròn với bán kính bằng đoạn thẳng (cập nhật live)');
      return;
    }
    const pt = resolveSmartPointAt(sx, sy, true);
    uiState.circleRadPickSeg = false;
    openCircleRadiusModal(pt.id);
    syncUI(); scheduler.requestRender();
    return;
  }

  // Phase 3: Polygon Fill (click vertices -> click first vertex to close)
  if (tool === 'polygon_fill') {
    if (uiState.selection.length >= 3) {
      const firstNode = engine.nodes.get(uiState.selection[0]);
      if (firstNode && firstNode.result.defined) {
        const s0 = camera.worldToScreen(firstNode.result.value.x, firstNode.result.value.y, { x: 0, y: 0 });
        if (Math.hypot(sx - s0.x, sy - s0.y) <= (uiState.lastPointerType === 'touch' ? 26 : 16)) {
          const verts = [...uiState.selection];
          engine.addNode({
            type: 'polygon_fill',
            deps: verts,
            label: '',
            style: { color: '#1d4ed8', opacity: 0.22, hideLabel: true },
          });
          // Tự động tạo các cạnh đoạn thẳng DAG thật cho viền đa giác (bỏ qua cạnh đã tồn tại)
          const hasEdge = (u, v) => {
            for (const nid of engine.order) {
              const en = engine.nodes.get(nid);
              if (en && en.type === 'segment' && en.deps.length === 2) {
                if ((en.deps[0] === u && en.deps[1] === v) || (en.deps[0] === v && en.deps[1] === u)) return true;
              }
            }
            return false;
          };
          for (let ei = 0; ei < verts.length; ei++) {
            const u = verts[ei], v = verts[(ei + 1) % verts.length];
            if (!hasEdge(u, v)) {
              engine.addNode({
                type: 'segment',
                deps: [u, v],
                label: '',
                style: { color: '#1d4ed8', hideLabel: true },
                recordHistory: false,
              });
            }
          }
          uiState.selection = [];
          updateHint();
          syncUI(); scheduler.requestRender();
          showToast(`Đã vẽ đa giác ${verts.length} cạnh (kèm cạnh đoạn thẳng DAG & vùng tô)`);
          return;
        }
      }
    }
    const pt = resolveSmartPointAt(sx, sy, true);
    if (!uiState.selection.includes(pt.id)) uiState.selection.push(pt.id);
    updateHint(`Tô đa giác (${uiState.selection.length} đỉnh): Chọn đỉnh tiếp theo${uiState.selection.length >= 3 ? ' hoặc bấm lại đỉnh đầu tiên để khép kín' : ''}`);
    syncUI(); scheduler.requestRender();
    return;
  }

  // v10: Live Compare Distance / Angle
  if (tool === 'cmp_dist' || tool === 'cmp_angle') {
    handleComparePick(tool, sx, sy);
    return;
  }
}

// Pointer Events + Multi-Touch Pinch-Zoom & 2-Finger Pan
function getLocalXY(e) {
  const rect = canvas.getBoundingClientRect();
  const appEl = document.querySelector('.app');
  if (appEl.classList.contains('force-landscape')) {
    return { x: e.clientY - rect.top, y: rect.right - e.clientX };
  }
  if (appEl.classList.contains('force-portrait')) {
    return { x: rect.bottom - e.clientY, y: e.clientX - rect.left };
  }
  return { x: e.clientX - rect.left, y: e.clientY - rect.top };
}

canvas.addEventListener('contextmenu', (e) => e.preventDefault());

canvas.addEventListener('pointerdown', (e) => {
  uiState.lastPointerType = e.pointerType || 'mouse';
  canvas.setPointerCapture(e.pointerId);
  const pos = getLocalXY(e);
  if (e.pointerType === 'touch') uiState.activePointers.set(e.pointerId, pos);

  // v10: Track multi-finger quick tap (2-finger Undo, 3-finger Redo)
  if (e.pointerType === 'touch') {
    if (uiState.activePointers.size === 1) {
      multiTapState.maxFingers = 1;
      multiTapState.startTime = performance.now();
      multiTapState.moved = false;
      multiTapState.startPos = { x: pos.x, y: pos.y };
      startLongPressTimer(pos.x, pos.y);
      touchMagnifier.active = (uiState.tool !== 'smart_sketch');
      touchMagnifier.x = pos.x;
      touchMagnifier.y = pos.y;
      touchMagnifier.snapped = !!findSmartSnap(pos.x, pos.y);
    } else {
      cancelLongPressTimer();
      touchMagnifier.active = false;
      multiTapState.maxFingers = Math.max(multiTapState.maxFingers, uiState.activePointers.size);
    }
  }

  if (uiState.activePointers.size === 2) {
    uiState.sketching = false;
    uiState.sketchPts = [];
    uiState.sketchTouchedIds.clear();
    uiState.draggingId = null;
    const pts = Array.from(uiState.activePointers.values());
    uiState.pinchState = {
      dist: Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1,
      mid: { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 },
      camCx: camera.cx,
      camCy: camera.cy,
      camScale: camera.scale,
    };
    return;
  }

  const { x, y } = pos;
  // Phase 5 Mục 10: Custom Crop Region Drag for LaTeX/SVG
  if (uiState.cropMode && uiState.cropMode.active && e.button === 0) {
    uiState.cropMode.dragging = true;
    uiState.cropMode.x0 = x; uiState.cropMode.y0 = y;
    uiState.cropMode.x1 = x; uiState.cropMode.y1 = y;
    scheduler.requestRender();
    return;
  }
  // Right-click drag = Marquee Selection (giữ Ctrl/Cmd để cộng dồn vùng chọn)
  if (e.button === 2) {
    closeStylePopover();
    const additive = Boolean(e.ctrlKey || e.metaKey);
    uiState.marquee = {
      active: true, x0: x, y0: y, x1: x, y1: y,
      baseSelected: additive ? new Set(uiState.multiSelected) : new Set(),
    };
    if (!additive) uiState.multiSelected.clear();
    updateBulkDeleteBtn();
    canvas.style.cursor = 'crosshair';
    scheduler.requestRender();
    return;
  }
  // Ctrl/Cmd + Left Click = Toggle item in multiSelected
  if (e.button === 0 && (e.ctrlKey || e.metaKey)) {
    const hit = hitTest(x, y);
    if (hit) {
      if (uiState.multiSelected.has(hit.id)) uiState.multiSelected.delete(hit.id);
      else uiState.multiSelected.add(hit.id);
      updateBulkDeleteBtn();
      scheduler.requestRender();
    }
    return;
  }
  if (e.button === 1 || e.shiftKey || (typeof spacePanHeld !== 'undefined' && spacePanHeld)) {
    uiState.isPanning = true;
    uiState.panStartScreen = { x, y };
    uiState.panStartCam = { cx: camera.cx, cy: camera.cy };
    canvas.style.cursor = 'grabbing';
    return;
  }

  if (uiState.tool === 'toggle_vis' && e.button === 0) {
    uiState.visDrag = { active: true, x0: x, y0: y, x1: x, y1: y, moved: false };
    scheduler.requestRender();
    return;
  }

  // v13 Phase 3: Move Connected Component (drag entire figure without moving unrelated points)
  if (uiState.tool === 'move_component' && e.button === 0) {
    const hit = hitTest(x, y);
    if (hit) {
      const compFreeIds = collectConnectedFreePoints(hit.id);
      if (compFreeIds.size > 0) {
        const origins = new Map();
        for (const fid of compFreeIds) {
          const fn = engine.nodes.get(fid);
          if (fn && fn.type === 'free_point') origins.set(fid, { x: fn.params.x, y: fn.params.y });
        }
        engine.pushHistory();
        uiState.bulkDrag = {
          startWorld: camera.screenToWorld(x, y, { x: 0, y: 0 }),
          origins,
        };
        canvas.style.cursor = 'grabbing';
        showToast(`Đang dời cụm hình (${origins.size} điểm gốc)`);
        return;
      }
    }
    showToast('Hãy nhấn giữ trực tiếp lên một điểm hoặc cạnh của cụm hình muốn dời');
    return;
  }

  // v13/v14: Free Ink Annotation Pen (integrated into unified Undo/Redo + auto-white in dark mode)
  if (uiState.tool === 'free_ink' && e.button === 0 && inkState.eraser) {
    engine.pushHistory();
    inkState.cursor = { x, y };
    inkState.erasing = { erased: 0 };
    inkState.erasing.erased += eraseInkAt(x, y);
    try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
    scheduler.requestRender();
    return;
  }
  if (uiState.tool === 'free_ink' && e.button === 0) {
    engine.pushHistory();
    const wpt = camera.screenToWorld(x, y, { x: 0, y: 0 });
    const isDark = document.documentElement.dataset.theme === 'dark';
    const drawCol = (isDark && (inkState.color === '#1c1917' || inkState.color === '#000000')) ? '#f8fafc' : inkState.color;
    activeInkStroke = {
      color: drawCol,
      width: inkState.highlighter ? Math.max(12, inkState.size * 3) : inkState.size,
      alpha: inkState.highlighter ? 0.34 : 0.92,
      pts: [{ x: wpt.x, y: wpt.y }],
    };
    canvasAnnotations.inkStrokes.push(activeInkStroke);
    scheduler.requestRender();
    return;
  }
  if (uiState.tool === 'canvas_text' && e.button === 0) {
    openAddCanvasTextModal(x, y);
    return;
  }

  if (uiState.tool === 'smart_sketch') {
    uiState.sketching = true;
    uiState.sketchTouchedIds.clear();
    const startSnap = findSmartSnap(x, y);
    const startPt = startSnap ? { x: startSnap.screenPt.x, y: startSnap.screenPt.y } : { x, y };
    if (startSnap && startSnap.kind === 'existing_point') uiState.sketchTouchedIds.add(startSnap.node.id);
    uiState.sketchPts = [startPt];
    scheduler.requestRender();
    return;
  }

  if (uiState.tool === 'move') {
    uiState.moveDownPos = { x, y };
    uiState.moveDidDrag = false;
    // v13 Phase 1: Check dragging point label first if not directly on the point dot
    const directPt = hitTest(x, y, (n) => engine.isDraggablePoint(n));
    if (!directPt) {
      const lblHit = hitTestPointLabel(x, y);
      if (lblHit) {
        engine.pushHistory();
        uiState.draggingLabelId = lblHit.node.id;
        uiState.labelDragGrab = { dx: lblHit.dx, dy: lblHit.dy };
        canvas.style.cursor = 'move';
        return;
      }
    }
    const hit = directPt;
    if (hit) {
      // Bulk Move: nếu điểm kéo nằm trong nhóm đang đa chọn (>= 2 đối tượng), dịch chuyển đồng loạt toàn bộ điểm tự do trong nhóm
      if (uiState.multiSelected.size >= 2 && uiState.multiSelected.has(hit.id)) {
        const origins = new Map();
        for (const mid of uiState.multiSelected) {
          const mn = engine.nodes.get(mid);
          if (mn && mn.type === 'free_point' && mn.result.defined) {
            origins.set(mid, { x: mn.params.x, y: mn.params.y });
          }
        }
        if (origins.size >= 1) {
          engine.pushHistory();
          uiState.bulkDrag = {
            startWorld: camera.screenToWorld(x, y, { x: 0, y: 0 }),
            origins,
          };
          canvas.style.cursor = 'grabbing';
          return;
        }
      }
      if (uiState.multiSelected.size > 0) {
        uiState.multiSelected.clear();
        updateBulkDeleteBtn();
      }
      engine.pushHistory();
      uiState.draggingId = hit.id;
      canvas.style.cursor = 'grabbing';
    } else {
      // Check dragging a freehand ink stroke first
      const inkIdx = hitTestInkStroke(x, y);
      if (inkIdx !== -1) {
        engine.pushHistory();
        const st = canvasAnnotations.inkStrokes[inkIdx];
        uiState.draggingInk = {
          idx: inkIdx,
          startWorld: camera.screenToWorld(x, y, { x: 0, y: 0 }),
          origPts: st.pts.map((p) => ({ x: p.x, y: p.y })),
        };
        canvas.style.cursor = 'move';
        return;
      }
      // Check dragging inside a filled polygon -> move that polygon's connected free vertices!
      const polyHit = hitTest(x, y, (n) => n.result.defined && n.result.value.kind === 'polygon');
      if (polyHit) {
        const compFree = collectConnectedFreePoints(polyHit.id);
        if (compFree.size > 0) {
          const origins = new Map();
          for (const fid of compFree) {
            const fn = engine.nodes.get(fid);
            if (fn && fn.type === 'free_point') origins.set(fid, { x: fn.params.x, y: fn.params.y });
          }
          engine.pushHistory();
          uiState.bulkDrag = { startWorld: camera.screenToWorld(x, y, { x: 0, y: 0 }), origins };
          canvas.style.cursor = 'grabbing';
          return;
        }
      }
      if (uiState.multiSelected.size > 0) {
        uiState.multiSelected.clear();
        updateBulkDeleteBtn();
      }
      uiState.isPanning = true;
      uiState.panStartScreen = { x, y };
      uiState.panStartCam = { cx: camera.cx, cy: camera.cy };
      canvas.style.cursor = 'grabbing';
    }
    return;
  }

  handleToolClick(x, y);
});

canvas.addEventListener('pointermove', (e) => {
  uiState.lastPointerType = e.pointerType || uiState.lastPointerType;
  const pos = getLocalXY(e);
  if (uiState.activePointers.has(e.pointerId)) uiState.activePointers.set(e.pointerId, pos);
  if (e.pointerType === 'touch') {
    if (multiTapState.startPos && Math.hypot(pos.x - multiTapState.startPos.x, pos.y - multiTapState.startPos.y) > 12) {
      multiTapState.moved = true;
      cancelLongPressTimer();
    }
    if (uiState.activePointers.size === 1 && uiState.tool !== 'smart_sketch' && !uiState.isPanning) {
      touchMagnifier.active = true;
      touchMagnifier.x = pos.x;
      touchMagnifier.y = pos.y;
      touchMagnifier.snapped = !!(uiState.draggingId || findSmartSnap(pos.x, pos.y));
    } else {
      touchMagnifier.active = false;
    }
  }

  if (uiState.activePointers.size === 2 && uiState.pinchState) {
    const pts = Array.from(uiState.activePointers.values());
    const newDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y) || 1;
    const newMid = { x: (pts[0].x + pts[1].x) * 0.5, y: (pts[0].y + pts[1].y) * 0.5 };
    const ratio = newDist / uiState.pinchState.dist;
    camera.scale = Math.min(4000, Math.max(2, uiState.pinchState.camScale * ratio));
    camera.cx = uiState.pinchState.camCx - (newMid.x - uiState.pinchState.mid.x) / camera.scale;
    camera.cy = uiState.pinchState.camCy + (newMid.y - uiState.pinchState.mid.y) / camera.scale;
    document.getElementById('zoomReadout').textContent = 'Zoom: ' + Math.round((camera.scale / 55) * 100) + '%';
    scheduler.requestRender();
    return;
  }

  const { x, y } = pos;
  uiState.cursorScreen = { x, y };
  uiState.cursorActive = true;
  const w = camera.screenToWorld(x, y, { x: 0, y: 0 });
  document.getElementById('coordReadout').textContent = `(${w.x.toFixed(2)}, ${w.y.toFixed(2)})`;

  if (uiState.moveDownPos && Math.hypot(x - uiState.moveDownPos.x, y - uiState.moveDownPos.y) >= 5) {
    uiState.moveDidDrag = true;
    if (uiState.popoverNodeId) closeStylePopover();
  }

  if (uiState.visDrag && uiState.visDrag.active) {
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
      finalizeVisDrag();
      return;
    }
    uiState.visDrag.x1 = pos.x;
    uiState.visDrag.y1 = pos.y;
    if (Math.hypot(pos.x - uiState.visDrag.x0, pos.y - uiState.visDrag.y0) >= 6) {
      uiState.visDrag.moved = true;
    }
    scheduler.requestRender();
    return;
  }
  if (uiState.cropMode && uiState.cropMode.dragging) {
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 1) === 0) {
      finalizeCropDrag();
      return;
    }
    uiState.cropMode.x1 = pos.x;
    uiState.cropMode.y1 = pos.y;
    scheduler.requestRender();
    return;
  }
  if (uiState.marquee && uiState.marquee.active) {
    if (e.pointerType === 'mouse' && typeof e.buttons === 'number' && (e.buttons & 2) === 0) {
      finalizeMarqueeSelection();
      return;
    }
    uiState.marquee.x1 = pos.x;
    uiState.marquee.y1 = pos.y;
    updateMarqueeSelectionSet();
    scheduler.requestRender();
    return;
  }
  if (uiState.isPanning) {
    camera.cx = uiState.panStartCam.cx - (x - uiState.panStartScreen.x) / camera.scale;
    camera.cy = uiState.panStartCam.cy + (y - uiState.panStartScreen.y) / camera.scale;
    scheduler.requestRender();
    return;
  }

  if (uiState.tool === 'free_ink' && inkState.eraser) {
    inkState.cursor = { x: pos.x, y: pos.y };
    if (inkState.erasing) inkState.erasing.erased += eraseInkAt(pos.x, pos.y);
    scheduler.requestRender();
    if (inkState.erasing) return;
  }
  if (activeInkStroke) {
    const wpt = camera.screenToWorld(pos.x, pos.y, { x: 0, y: 0 });
    const last = activeInkStroke.pts[activeInkStroke.pts.length - 1];
    if (!last || Math.hypot(wpt.x - last.x, wpt.y - last.y) * camera.scale >= 2) {
      activeInkStroke.pts.push({ x: wpt.x, y: wpt.y });
      scheduler.requestRender();
    }
    return;
  }
  if (uiState.draggingLabelId) {
    const ln = engine.nodes.get(uiState.draggingLabelId);
    if (ln && ln.result.defined && ln.result.value.kind === 'point') {
      const sp = camera.worldToScreen(ln.result.value.x, ln.result.value.y, { x: 0, y: 0 });
      const gx = uiState.labelDragGrab ? uiState.labelDragGrab.dx : 0;
      const gy = uiState.labelDragGrab ? uiState.labelDragGrab.dy : 0;
      ln.style.labelDx = Math.max(-70, Math.min(70, (x - gx) - sp.x));
      ln.style.labelDy = Math.max(-70, Math.min(70, (y - gy) - sp.y));
      scheduler.requestRender();
    }
    return;
  }
  if (uiState.draggingInk) {
    const di = uiState.draggingInk;
    const st = canvasAnnotations.inkStrokes[di.idx];
    if (st) {
      const dx = w.x - di.startWorld.x, dy = w.y - di.startWorld.y;
      st.pts = di.origPts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      scheduler.requestRender();
    }
    return;
  }
  if (uiState.bulkDrag) {
    const dx = w.x - uiState.bulkDrag.startWorld.x;
    const dy = w.y - uiState.bulkDrag.startWorld.y;
    for (const [bid, orig] of uiState.bulkDrag.origins.entries()) {
      const bn = engine.nodes.get(bid);
      if (bn && bn.type === 'free_point') {
        bn.params.x = orig.x + dx;
        bn.params.y = orig.y + dy;
      }
    }
    engine.evaluateAll();
    scheduler.requestRender();
    return;
  }
  if (uiState.draggingId) {
    engine.updateFreePoint(uiState.draggingId, w.x, w.y);
    scheduler.requestRender();
    return;
  }

  if (uiState.sketching) {
    const prev = uiState.sketchPts[uiState.sketchPts.length - 1];
    if (!prev || Math.hypot(x - prev.x, y - prev.y) >= 3) {
      uiState.sketchPts.push({ x, y });
      uiState.snapTarget = findSmartSnap(x, y);
      const touchedPt = hitTest(x, y, (n) => n.result.defined && n.result.value.kind === 'point');
      if (touchedPt) uiState.sketchTouchedIds.add(touchedPt.id);
      scheduler.requestRender();
    }
    return;
  }

  const hover = hitTest(x, y);
  const nextHover = hover ? hover.id : null;
  const snap = uiState.tool !== 'delete' ? findSmartSnap(x, y) : null;
  const prevSnap = uiState.snapTarget;
  const snapMoved = Boolean(snap && prevSnap && Math.hypot(snap.screenPt.x - prevSnap.screenPt.x, snap.screenPt.y - prevSnap.screenPt.y) > 1.5);
  const snapChanged = (snap?.kind !== prevSnap?.kind) || (Boolean(snap) !== Boolean(prevSnap)) || snapMoved;
  uiState.snapTarget = snap;

  if (nextHover !== uiState.hoverId || snapChanged || uiState.selection.length > 0) {
    uiState.hoverId = nextHover;
    if (uiState.tool === 'move') {
      canvas.style.cursor = hover && engine.isDraggablePoint(hover) ? 'pointer' : 'grab';
    } else {
      canvas.style.cursor = 'crosshair';
    }
    scheduler.requestRender();
  }
});

function endPointer(e) {
  cancelLongPressTimer();
  try { if (canvas.hasPointerCapture && canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  uiState.activePointers.delete(e.pointerId);
  if (inkState.erasing) {
    if (!inkState.erasing.erased) engine.undoStack.pop(); else markProjectDirty('scene');
    inkState.erasing = null;
    scheduler.requestRender();
    return;
  }
  if (activeInkStroke) {
    activeInkStroke = null;
    markProjectDirty('scene');
    scheduler.requestRender();
    return;
  }
  if (finalizeVisDrag()) return;
  if (finalizeCropDrag()) return;
  if (finalizeMarqueeSelection()) return;
  if (e.pointerType === 'touch') {
    touchMagnifier.active = false;
    if (uiState.activePointers.size === 0 && !multiTapState.moved) {
      const dt = performance.now() - multiTapState.startTime;
      if (multiTapState.maxFingers === 2 && dt < 260) {
        if (engine.undo()) { syncUI(); scheduler.requestRender(); showToast('↶ Hoàn tác (chạm 2 ngón)'); }
      } else if (multiTapState.maxFingers >= 3 && dt < 290) {
        if (engine.redo()) { syncUI(); scheduler.requestRender(); showToast('↷ Làm lại (chạm 3 ngón)'); }
      }
      multiTapState.maxFingers = 0;
    }
    scheduler.requestRender();
  }
  if (uiState.activePointers.size < 2) uiState.pinchState = null;

  if (uiState.sketching) {
    const pts = uiState.sketchPts;
    uiState.sketching = false;
    uiState.sketchPts = [];
    uiState.sketchTouchedIds.clear();
    recognizeAndApplySketch(pts);
    syncUI();
    scheduler.requestRender();
  }
  const wasMoveClick = uiState.tool === 'move' && uiState.moveDownPos && !uiState.moveDidDrag;
  const clickPos = uiState.moveDownPos;
  uiState.moveDownPos = null;
  uiState.moveDidDrag = false;
  if (uiState.draggingLabelId) { uiState.draggingLabelId = null; uiState.labelDragGrab = null; syncUI(); }
  if (uiState.draggingInk) { uiState.draggingInk = null; markProjectDirty('scene'); syncUI(); }
  if (uiState.bulkDrag) { uiState.bulkDrag = null; syncUI(); }
  if (uiState.draggingId) { uiState.draggingId = null; syncUI(); }
  if (uiState.isPanning) uiState.isPanning = false;

  if (wasMoveClick && clickPos) {
    const hit = hitTest(clickPos.x, clickPos.y);
    if (hit) openStylePopover(hit, clickPos.x, clickPos.y);
    else closeStylePopover();
  }
  canvas.style.cursor = uiState.tool === 'move' ? 'grab' : 'crosshair';
}

canvas.addEventListener('pointerup', endPointer);
canvas.addEventListener('pointercancel', endPointer);
canvas.addEventListener('pointerleave', () => {
  inkState.cursor = null;
  uiState.cursorActive = false;
  uiState.snapTarget = null;
  scheduler.requestRender();
});

canvas.addEventListener('wheel', (e) => {
  e.preventDefault();
  const { x, y } = getLocalXY(e);
  camera.zoomAt(x, y, e.deltaY < 0 ? 1.12 : 1 / 1.12);
  document.getElementById('zoomReadout').textContent = 'Zoom: ' + Math.round((camera.scale / 55) * 100) + '%';
  scheduler.requestRender();
}, { passive: false });

// =========================================================================
// 9. PRESETS (DEFAULT = BLANK)
// =========================================================================
function loadPreset(name) {
  engine.nodes.clear();
  engine.order = [];
  engine.nextId = 1;
  engine.labelCounters = { point: 0, line: 0, circle: 0 };
  engine.undoStack = [];
  engine.redoStack = [];
  uiState.selection = [];
  uiState.invSession = null;
  updateSessionBar();
  camera.cx = 0; camera.cy = 0; camera.scale = 55;

  const add = (cfg) => engine.addNode({ ...cfg, recordHistory: false });

  if (name === 'sym_inversion_demo') {
    const A = add({ type: 'free_point', params: { x: -0.5, y: 2.9 }, label: 'A' });
    const B = add({ type: 'free_point', params: { x: -3.4, y: -1.4 }, label: 'B' });
    const C = add({ type: 'free_point', params: { x: 2.8, y: -1.4 }, label: 'C' });
    add({ type: 'segment', deps: [A.id, B.id], style: { color: '#292524', width: 1.9 } });
    add({ type: 'segment', deps: [B.id, C.id], style: { color: '#292524', width: 1.9 } });
    add({ type: 'segment', deps: [C.id, A.id], style: { color: '#292524', width: 1.9 } });
    const cc = add({ type: 'circumcircle', deps: [A.id, B.id, C.id], label: '(ABC)', style: { color: '#0369a1' } });
    const inc = add({ type: 'incircle', deps: [A.id, B.id, C.id], label: '(I)', style: { color: '#b45309' } });
    const I = add({ type: 'incenter', deps: [A.id, B.id, C.id], label: 'I', style: { color: '#b45309' } });
    const bis = add({ type: 'angle_bisector', deps: [B.id, A.id, C.id], label: 'ℓA', style: { color: '#94a3b8', dashed: true } });

    const parsed = parsePowerExpression('AB.AC', engine.getPointLabelMap());
    if (parsed.ok) {
      add({
        type: 'sym_inversion_expr',
        deps: [cc.id, A.id, bis.id, ...parsed.depIds],
        params: { srcId: cc.id, centerId: A.id, axisId: bis.id, exprRaw: 'AB.AC', ast: parsed.ast },
        label: '',
        style: { color: '#9333ea', dashed: true, width: 2, hideLabel: true },
      });
      add({
        type: 'sym_inversion_expr',
        deps: [inc.id, A.id, bis.id, ...parsed.depIds],
        params: { srcId: inc.id, centerId: A.id, axisId: bis.id, exprRaw: 'AB.AC', ast: parsed.ast },
        label: '',
        style: { color: '#9333ea', width: 2, hideLabel: true },
      });
      add({
        type: 'sym_inversion_expr',
        deps: [I.id, A.id, bis.id, ...parsed.depIds],
        params: { srcId: I.id, centerId: A.id, axisId: bis.id, exprRaw: 'AB.AC', ast: parsed.ast },
        label: 'I*',
        style: { color: '#9333ea' },
      });
    }
    camera.cy = -0.3; camera.scale = 48;
    updateHint('Nghịch đảo đối xứng tâm A, phương tích AB.AC, trục phân giác ℓA: biến (ABC) thành BC và I thành I* (= Ia)');
  } else if (name === 'inversion_triangle') {
    const A = add({ type: 'free_point', params: { x: -3.2, y: 2.3 }, label: 'A' });
    const B = add({ type: 'free_point', params: { x: -4.1, y: -1.8 }, label: 'B' });
    const C = add({ type: 'free_point', params: { x: 1.8, y: -1.6 }, label: 'C' });
    add({ type: 'segment', deps: [A.id, B.id], style: { color: '#292524' } });
    const sBC = add({ type: 'segment', deps: [B.id, C.id], style: { color: '#292524' } });
    add({ type: 'segment', deps: [C.id, A.id], style: { color: '#292524' } });
    const circum = add({ type: 'circumcircle', deps: [A.id, B.id, C.id], label: '(ABC)', style: { color: '#0369a1' } });
    const O = add({ type: 'free_point', params: { x: 2.4, y: 1.5 }, label: 'O', style: { color: '#6d28d9' } });
    const parsed = parsePowerExpression('4', engine.getPointLabelMap());
    if (parsed.ok) {
      add({ type: 'inversion_expr', deps: [circum.id, O.id], params: { srcId: circum.id, centerId: O.id, exprRaw: '4', ast: parsed.ast }, label: '', style: { hideLabel: true } });
      add({ type: 'inversion_expr', deps: [sBC.id, O.id], params: { srcId: sBC.id, centerId: O.id, exprRaw: '4', ast: parsed.ast }, label: '', style: { color: '#15803d', hideLabel: true } });
      add({ type: 'inversion_expr', deps: [A.id, O.id], params: { srcId: A.id, centerId: O.id, exprRaw: '4', ast: parsed.ast }, label: 'A*' });
      add({ type: 'inversion_expr', deps: [B.id, O.id], params: { srcId: B.id, centerId: O.id, exprRaw: '4', ast: parsed.ast }, label: 'B*' });
      add({ type: 'inversion_expr', deps: [C.id, O.id], params: { srcId: C.id, centerId: O.id, exprRaw: '4', ast: parsed.ast }, label: 'C*' });
    }
    updateHint('Kéo O chạm vào (ABC) để thấy đường tròn nghịch đảo chuyển thành đường thẳng');
  } else if (name === 'euler_circle') {
    const A = add({ type: 'free_point', params: { x: -1.2, y: 3.1 }, label: 'A' });
    const B = add({ type: 'free_point', params: { x: -3.8, y: -2.0 }, label: 'B' });
    const C = add({ type: 'free_point', params: { x: 3.6, y: -2.0 }, label: 'C' });
    add({ type: 'segment', deps: [A.id, B.id], style: { color: '#292524' } });
    add({ type: 'segment', deps: [B.id, C.id], style: { color: '#292524' } });
    add({ type: 'segment', deps: [C.id, A.id], style: { color: '#292524' } });
    add({ type: 'circumcircle', deps: [A.id, B.id, C.id], label: '(O)', style: { color: '#0369a1' } });
    const O = add({ type: 'circumcenter', deps: [A.id, B.id, C.id], label: 'O' });
    const H = add({ type: 'orthocenter', deps: [A.id, B.id, C.id], label: 'H' });
    add({ type: 'centroid', deps: [A.id, B.id, C.id], label: 'G' });
    add({ type: 'line', deps: [O.id, H.id], label: '', style: { color: '#6b655b', dashed: true, hideLabel: true } });
    add({ type: 'euler_circle', deps: [A.id, B.id, C.id], label: 'Euler' });
    updateHint('Đường thẳng Euler đi qua O, G, H và Đường tròn 9 điểm');
  } else if (name === 'excircle_isogonal') {
    const A = add({ type: 'free_point', params: { x: -0.6, y: 2.8 }, label: 'A' });
    const B = add({ type: 'free_point', params: { x: -2.8, y: -0.6 }, label: 'B' });
    const C = add({ type: 'free_point', params: { x: 2.0, y: -0.6 }, label: 'C' });
    add({ type: 'segment', deps: [A.id, B.id], style: { color: '#292524', width: 2 } });
    add({ type: 'segment', deps: [B.id, C.id], style: { color: '#292524', width: 2 } });
    add({ type: 'segment', deps: [C.id, A.id], style: { color: '#292524', width: 2 } });
    add({ type: 'circumcircle', deps: [A.id, B.id, C.id], label: '(O)' });
    add({ type: 'incircle', deps: [A.id, B.id, C.id], label: '(I)' });
    add({ type: 'mixtilinear_in', deps: [A.id, B.id, C.id], label: 'A_{mix}' });
    add({ type: 'excircle', deps: [A.id, B.id, C.id], label: '(Ia)' });
    camera.cy = -0.5; camera.scale = 46;
    updateHint('Đường tròn nội tiếp (I), bàng tiếp (Ia) và Mixtilinear tiếp xúc trong (O)');
  } else if (name === 'radical_polar') {
    const O1 = add({ type: 'free_point', params: { x: -2.3, y: 0.2 }, label: 'O1' });
    const R1 = add({ type: 'free_point', params: { x: 0.1, y: 0.2 }, label: 'R1' });
    const c1 = add({ type: 'circle_cp', deps: [O1.id, R1.id], label: 'ω1', style: { color: '#0369a1' } });
    const O2 = add({ type: 'free_point', params: { x: 2.1, y: 0.0 }, label: 'O2' });
    const R2 = add({ type: 'free_point', params: { x: 4.1, y: 0.0 }, label: 'R2' });
    const c2 = add({ type: 'circle_cp', deps: [O2.id, R2.id], label: 'ω2', style: { color: '#15803d' } });
    add({ type: 'radical_axis', deps: [c1.id, c2.id], label: 'd', style: { color: '#be185d', dashed: true, width: 2 } });
    const P = add({ type: 'free_point', params: { x: -4.8, y: 2.4 }, label: 'P', style: { color: '#c2410c' } });
    add({ type: 'polar', deps: [P.id, c1.id], label: 'p(P)', style: { color: '#c2410c', dashed: true, width: 1.8 } });
    updateHint('Kéo P hoặc O1, O2 để quan sát Đường đối cực và Trục đẳng phương');
  } else {
    updateHint('Bảng trống — Chọn ✎ Vẽ tay để phác thảo hoặc ↖ Con trỏ để kéo điểm & khung');
  }

  syncUI();
  scheduler.requestRender();
}


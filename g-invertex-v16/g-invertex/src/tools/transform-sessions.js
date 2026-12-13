import { escapeHtml } from '../app/dom.js';
import { engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { asLine, isLineInvariantUnderSymInversion, isLineThroughPoint, isZero, undef } from '../core/math.js';
import { evalAngleAstDeg, evalPowerAst, parseAngleExpression, parsePowerExpression } from '../core/expr-parser.js';

import { hitTest } from '../render/hit-snap.js';
import { showToast, syncUI, updateHint } from './interaction.js';
import { closeModal, openModal } from '../export/exporters.js';

// =========================================================================
// 6. 3-STEP INVERSION & 4-STEP SYMMETRY-INVERSION SESSION WORKFLOW
// =========================================================================
export function updateSessionBar() {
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

export function clearInvSession() {
  uiState.invSession = null;
  updateSessionBar();
  updateHint();
  scheduler.requestRender();
}

export function openPowerPromptModal(mode, centerNode) {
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
     <input type="text" id="powerExprInput" class="expr-input" placeholder="Ví dụ: AB.AC, AB^2, -AB.AC, 4" value="${escapeHtml(chips[0])}" />
     <div class="expr-error" id="powerExprError"></div>
     <div class="chip-row" id="powerChips">${chips.map((c) => `<button type="button" class="chip-btn" data-chip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`,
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

export function submitPowerExpr(mode, centerNode) {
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

export function openHomothetyModal(centerNode) {
  const chips = ['1/2', '2', '-1/2', '-1', '-2', '1/3', '3'];
  openModal(
    `Nhập tỉ số k — Phép vị tự tâm ${centerNode.label}`,
    `<p>Nhập phân số, số thực hoặc tỉ số đoạn thẳng (vd: <code>1/2</code>, <code>2</code>, <code>-1/2</code>, <code>AB/AC</code>):</p>
     <input type="text" id="homoKInput" class="expr-input" placeholder="Ví dụ: 1/2, 2, -1/2, AB/AC" value="1/2" />
     <div class="expr-error" id="homoKError"></div>
     <div class="chip-row" id="homoKChips">${chips.map((c) => `<button type="button" class="chip-btn" data-chip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>`,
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

export function submitHomothetyParams(centerNode) {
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

export function openSpiralModal(centerNode) {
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
         <div class="chip-row" id="spKChips" style="margin-top:5px;">${kChips.map((c) => `<button type="button" class="chip-btn" data-kchip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
       </div>
       <div>
         <label style="font-weight:700; font-size:var(--fs-sm);">Bước 3: Góc quay θ (độ hoặc <code>goc(A,B,C)</code>)</label>
         <input type="text" id="spAngInput" class="expr-input" value="60" style="margin-top:4px;" />
         <div class="chip-row" id="spAngChips" style="margin-top:5px;">${angChips.map((c) => `<button type="button" class="chip-btn" data-achip="${escapeHtml(c)}">${escapeHtml(c)}</button>`).join('')}</div>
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

export function submitSpiralParams(centerNode, dir) {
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

export function handleInversionSessionClick(sx, sy) {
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


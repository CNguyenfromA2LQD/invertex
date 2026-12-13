import { camera, engine, scheduler } from '../app/context.js';
import { uiState } from '../app/ui-state.js';
import { parsePowerExpression } from '../core/expr-parser.js';

import { updateSessionBar } from './transform-sessions.js';
import { syncUI, updateHint } from './interaction.js';

// =========================================================================
// 9. PRESETS (DEFAULT = BLANK)
// =========================================================================
export function loadPreset(name) {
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


import { EPS, angleBisectorOf, apolloniusCircleOf, asLine, centroidOf, circleFromCenterPoint, circleFromDiameter, circumcircleOf, commonTangentsOf, dist, eulerCircleOf, evalPointOnShape, excircleOf, extAngleBisectorOf, feuerbachPointOf, footOfPerpendicular, harmonicConjugateOf, homothetyCentersOf, homothetyShape, incircleOf, intersectShapes, invertShapePower, isogonalConjugateOf, isotomicConjugateOf, lemoinePointOf, lineFromTwoPoints, miquelSpiralCenterOf, mixtilinearExcircleOf, mixtilinearIncircleOf, ok, orthocenterOf, parallelLine, perpBisectorOf, perpendicularLine, polarLineOf, poleOfLine, projectParamOnShape, radicalAxisOf, radicalCenterOf, reflectShapeAcrossLine, simsonLineOf, spiralShape, symInversionShapePower, symmedianOf, tangentLinesFromPoint, translateShape, undef } from './math.js';
import { evalAngleAstDeg, evalPowerAst } from './expr-parser.js';
import { emit } from '../app/events.js';

// Engine là lõi: không import gì từ tầng vẽ hay giao diện.
// Phần dữ liệu khác của bài (ghi chú trên hình, hệ Oxy…) tự đăng ký để được chụp vào Undo.
const documentParts = new Map();
/** Đăng ký một phần dữ liệu của bài để Undo/Redo chụp và khôi phục cùng hình. */
export function registerDocumentPart(name, { capture, restore }) {
  documentParts.set(name, { capture, restore });
}
let locusSolver = null;
/** Bộ tính quỹ tích được tools/locus.js đăng ký (tránh lõi phụ thuộc ngược). */
export function registerLocusSolver(fn) { locusSolver = fn; }

// =========================================================================
// 3. DAG ENGINE (Dirty-Subtree Evaluation + Continuity + Undo/Redo)
// =========================================================================
export class GeometryEngine {
  constructor() {
    this.nodes = new Map();
    this.order = [];
    this.nextId = 1;
    this.labelCounters = { point: 0, line: 0, circle: 0 };
    this.undoStack = [];
    this.redoStack = [];
    this.editKey = null;
  }

  getPointLabelMap() {
    const list = [];
    for (const id of this.order) {
      const n = this.nodes.get(id);
      if (n && n.label && n.result.defined && n.result.value.kind === 'point') {
        list.push({ label: n.label, id: n.id });
        const subMatch = n.label.match(/^([A-Za-z])_\{([0-9]+)\}$/);
        if (subMatch) {
          list.push({ label: subMatch[1] + subMatch[2], id: n.id });
        }
      }
    }
    // Ưu tiên tên dài hơn trước (vd: A_{1} / A1 trước A, B* trước B)
    list.sort((a, b) => b.label.length - a.label.length);
    return list;
  }

  resolveUniqueLabel(desired, excludeId = null) {
    const clean = (desired || '').trim();
    if (!clean) return '';
    const used = new Set();
    for (const n of this.nodes.values()) {
      if (n.id !== excludeId && n.label) used.add(n.label);
    }
    if (!used.has(clean)) return clean;
    const base = clean.replace(/_(\{[0-9]+\}|[0-9]+)$/, '');
    for (let k = 1; k < 10000; k++) {
      const cand = `${base}_{${k}}`;
      if (!used.has(cand)) return cand;
    }
    return `${base}_${Date.now()}`;
  }

  nextLabel(category, custom) {
    if (custom !== undefined) {
      return custom ? this.resolveUniqueLabel(custom) : '';
    }
    if (!this.labelCounters || typeof this.labelCounters !== 'object') {
      this.labelCounters = { point: 0, line: 0, circle: 0 };
    }
    if (category === 'point') {
      // Name Recycling: luôn lấy chữ cái nhỏ nhất còn trống (A, B, C... A_{1}...)
      const used = new Set();
      for (const n of this.nodes.values()) {
        if (n.label) used.add(n.label);
      }
      const letters = 'ABCDEFGHIKLMNOPQRSTUVXYZ'; // 24 chữ cái hình học chuẩn
      for (let idx = 0; idx < 10000; idx++) {
        const base = letters[idx % 24];
        const cycle = Math.floor(idx / 24);
        const cand = cycle === 0 ? base : `${base}_{${cycle}}`;
        if (!used.has(cand)) {
          this.labelCounters.point = Math.max(Number(this.labelCounters.point) || 0, idx + 1);
          return cand;
        }
      }
    }
    if (category === 'circle') {
      this.labelCounters.circle = (Number(this.labelCounters.circle) || 0) + 1;
      return 'c' + this.labelCounters.circle;
    }
    this.labelCounters.line = (Number(this.labelCounters.line) || 0) + 1;
    return 'd' + this.labelCounters.line;
  }

  deleteNodesBulk(ids) {
    const list = Array.from(ids || []).filter((id) => this.nodes.has(id));
    if (!list.length) return 0;
    this.pushHistory();
    const toDelete = new Set();
    const stack = [...list];
    while (stack.length) {
      const cur = stack.pop();
      if (toDelete.has(cur)) continue;
      toDelete.add(cur);
      const n = this.nodes.get(cur);
      if (n && n.children) {
        for (const ch of n.children) stack.push(ch);
      }
    }
    for (const id of toDelete) {
      const n = this.nodes.get(id);
      if (n) {
        for (const depId of n.deps) {
          const p = this.nodes.get(depId);
          if (p && p.children) p.children.delete(id);
        }
      }
      this.nodes.delete(id);
    }
    this.order = this.order.filter((id) => !toDelete.has(id));
    this.evaluateAll();
    return toDelete.size;
  }

  snapshot() {
    const data = [];
    for (const id of this.order) {
      const n = this.nodes.get(id);
      if (!n) continue;
      data.push({
        id: n.id,
        label: n.label,
        type: n.type,
        deps: [...n.deps],
        params: JSON.parse(JSON.stringify(n.params || {})),
        style: { ...n.style },
      });
    }
    const parts = {};
    for (const [name, part] of documentParts) {
      try { parts[name] = part.capture(); } catch (err) { console.error('[engine] capture ' + name, err); }
    }
    return { data, nextId: this.nextId, labelCounters: { ...this.labelCounters }, parts };
  }

  /** Lưu một bước Undo. Trả về mã bước để có thể huỷ bằng dropHistoryStep nếu thao tác bị bỏ. */
  pushHistory() {
    const snap = this.snapshot();
    this.undoStack.push(snap);
    if (this.undoStack.length > 300) this.undoStack.shift();
    this.redoStack.length = 0;
    this.editKey = null;
    return snap;
  }

  /** Huỷ bước Undo vừa lưu (vd. người dùng bấm Esc) — chỉ khi nó vẫn là bước mới nhất. */
  dropHistoryStep(step) {
    if (step && this.undoStack[this.undoStack.length - 1] === step) {
      this.undoStack.pop();
      return true;
    }
    return false;
  }

  /**
   * Cửa duy nhất để sửa dữ liệu một đối tượng (kiểu nét, tham số…).
   * Tự lưu một bước Undo; các lần sửa liên tiếp cùng `key` (vd. kéo thanh trượt) gộp thành một bước.
   */
  mutate(key, fn) {
    const coalesce = key && key === this.editKey;
    if (!coalesce) this.pushHistory();
    this.editKey = key || null;
    const result = fn();
    emit('doc:changed', { reason: key || 'mutate' });
    return result;
  }

  restore(snap) {
    this.nodes.clear();
    this.order = [];
    this.nextId = Number(snap.nextId) || 1;
    const lc = snap.labelCounters || {};
    this.labelCounters = {
      point: Number.isFinite(Number(lc.point)) ? Number(lc.point) : 0,
      line: Number.isFinite(Number(lc.line)) ? Number(lc.line) : 0,
      circle: Number.isFinite(Number(lc.circle)) ? Number(lc.circle) : 0,
    };
    for (const item of snap.data) {
      const node = {
        ...item,
        children: new Set(),
        result: undef('uninitialized'),
        prevPos: null,
      };
      this.nodes.set(node.id, node);
      this.order.push(node.id);
    }
    for (const node of this.nodes.values()) {
      for (const depId of node.deps) {
        const parent = this.nodes.get(depId);
        if (parent) parent.children.add(node.id);
      }
    }
    const parts = snap.parts || {};
    for (const [name, part] of documentParts) {
      if (!(name in parts)) continue;
      try { part.restore(parts[name]); } catch (err) { console.error('[engine] restore ' + name, err); }
    }
    this.editKey = null;
    this.evaluateAll();
    emit('doc:changed', { reason: 'restore' });
  }

  undo() {
    if (!this.undoStack.length) return false;
    this.redoStack.push(this.snapshot());
    this.restore(this.undoStack.pop());
    return true;
  }

  redo() {
    if (!this.redoStack.length) return false;
    this.undoStack.push(this.snapshot());
    this.restore(this.redoStack.pop());
    return true;
  }

  addNode({ type, deps = [], params = {}, label, style = {}, recordHistory = true }) {
    if (recordHistory) this.pushHistory();
    const id = 'n' + (this.nextId++);
    const pointTypes = new Set([
      'free_point', 'point_on_object', 'midpoint', 'foot_perp', 'orthocenter', 'centroid',
      'circumcenter', 'incenter', 'excenter', 'lemoine', 'euler_center',
      'intersection', 'isogonal_conj', 'isotomic_conj', 'harmonic_conj',
      'pole', 'feuerbach', 'radical_center', 'homothety_centers', 'miquel_spiral_center', 'find_center', 'reg_poly_vertex', 'rotate_point_expr', 'bound_point',
    ]);
    const circleTypes = new Set([
      'circle_cp', 'circle_diam', 'circle_2pt', 'circumcircle',
      'incircle', 'excircle', 'euler_circle', 'mixtilinear_in', 'mixtilinear_ex', 'apollonius', 'circle_radius_expr',
    ]);
    const cat = pointTypes.has(type) ? 'point' : circleTypes.has(type) ? 'circle' : 'line';

    const defaultColors = {
      free_point: '#1d4ed8',
      point_on_object: '#0284c7',
      homothety: '#15803d',
      homothety_expr: '#15803d',
      spiral_expr: '#0f766e',
      homothety_centers: '#15803d',
      miquel_spiral_center: '#0f766e',
      spiral_sim: '#0f766e',
      inversion: '#6d28d9',
      inversion_expr: '#6d28d9',
      sym_inversion_expr: '#9333ea',
      reflect_line: '#4338ca',
      reflect_point: '#4338ca',
      translate_vec: '#0d9488',
      find_center: '#0284c7',
      measure_dist: '#1e3a8a',
      measure_angle: '#b45309',
      reg_poly_vertex: '#0f766e',
      rotate_point_expr: '#6d28d9',
      circle_radius_expr: '#0284c7',
      polygon_fill: '#1d4ed8',
      rotate_shape_expr: '#6d28d9',
      bound_point: '#0284c7',
      circumcircle: '#0369a1',
      circumcenter: '#0369a1',
      incircle: '#b45309',
      incenter: '#b45309',
      excircle: '#c2410c',
      excenter: '#c2410c',
      mixtilinear_in: '#0284c7',
      mixtilinear_ex: '#c2410c',
      feuerbach: '#be185d',
      apollonius: '#7e22ce',
      euler_circle: '#15803d',
      euler_center: '#15803d',
      orthocenter: '#b91c1c',
      centroid: '#15803d',
      lemoine: '#9333ea',
      radical_axis: '#be185d',
      radical_center: '#be185d',
      polar: '#c2410c',
      pole: '#c2410c',
      harmonic_conj: '#b91c1c',
      symmedian: '#7e22ce',
      isogonal_conj: '#be123c',
      isotomic_conj: '#db2777',
      simson_line: '#0f766e',
      tangents: '#0f766e',
      common_tangents: '#0f766e',
      default: '#292524',
    };

    const uniqueDeps = Array.from(new Set(deps));
    const defaultHideShapeLabel = !pointTypes.has(type) && label === undefined;
    const node = {
      id,
      label: this.nextLabel(cat, label),
      type,
      deps: uniqueDeps,
      params,
      style: {
        color: style.color || defaultColors[type] || defaultColors.default,
        dashStyle: style.dashStyle !== undefined ? style.dashStyle : (style.dashed ? 2 : 0),
        dashed: Boolean(style.dashed || (style.dashStyle && style.dashStyle > 0)),
        visible: style.visible !== false,
        ...(Number.isFinite(style.opacity) ? { opacity: style.opacity } : {}),
        ...(Number.isFinite(style.alpha) ? { alpha: style.alpha } : {}),
        ...(Number.isFinite(style.size) ? { size: style.size } : {}),
        ...(Number.isFinite(style.labelDx) ? { labelDx: style.labelDx } : {}),
        ...(Number.isFinite(style.labelDy) ? { labelDy: style.labelDy } : {}),
        hideLabel: style.hideLabel !== undefined ? Boolean(style.hideLabel) : defaultHideShapeLabel,
        width: style.width || (type.includes('inversion') || type === 'homothety' || type === 'euler_circle' || type === 'mixtilinear_in' || type === 'mixtilinear_ex' || type === 'apollonius' ? 2.0 : 1.7),
      },
      children: new Set(),
      result: undef('uninitialized'),
      prevPos: null,
    };

    this.nodes.set(id, node);
    this.order.push(id);
    for (const depId of uniqueDeps) {
      const p = this.nodes.get(depId);
      if (p) p.children.add(id);
    }
    this.evaluateNode(node);
    if (recordHistory && node.type !== 'free_point' && node.type !== 'point_on_object') {
      emit('node:created', node);
    }
    return node;
  }

  deleteNode(id) {
    if (!this.nodes.has(id)) return false;
    this.pushHistory();
    const toRemove = new Set();
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      if (toRemove.has(cur)) continue;
      toRemove.add(cur);
      const n = this.nodes.get(cur);
      if (n) for (const ch of n.children) queue.push(ch);
    }
    for (const remId of toRemove) {
      const n = this.nodes.get(remId);
      if (n) {
        for (const depId of n.deps) {
          const parent = this.nodes.get(depId);
          if (parent) parent.children.delete(remId);
        }
      }
      this.nodes.delete(remId);
    }
    this.order = this.order.filter((oid) => !toRemove.has(oid));
    return true;
  }

  evaluateNode(node) {
    const getById = (id) => {
      const dep = this.nodes.get(id);
      return dep && dep.result.defined ? dep.result.value : null;
    };
    const getVal = (idx) => getById(node.deps[idx]);
    const getPointById = (id) => {
      const v = getById(id);
      return v && v.kind === 'point' ? v : null;
    };

    let res = undef('unknown');
    switch (node.type) {
      case 'free_point':
        res = ok({ kind: 'point', x: node.params.x, y: node.params.y });
        break;
      case 'point_on_object': {
        const host = getVal(0);
        if (host) res = evalPointOnShape(host, node.params.param);
        break;
      }
      case 'segment': {
        const p1 = getVal(0), p2 = getVal(1);
        if (p1 && p2) res = ok({ kind: 'segment', p1, p2 });
        break;
      }
      case 'ray': {
        const p1 = getVal(0), p2 = getVal(1);
        if (p1 && p2 && dist(p1, p2) >= EPS) res = ok({ kind: 'ray', origin: p1, through: p2 });
        break;
      }
      case 'line': {
        const p1 = getVal(0), p2 = getVal(1);
        if (p1 && p2) res = lineFromTwoPoints(p1, p2);
        break;
      }
      case 'circle_cp': {
        const c = getVal(0), e = getVal(1);
        if (c && e) res = circleFromCenterPoint(c, e);
        break;
      }
      case 'circle_diam': {
        const A = getVal(0), B = getVal(1);
        if (A && B) res = circleFromDiameter(A, B);
        break;
      }
      case 'circle_2pt': {
        const A = getVal(0), B = getVal(1);
        if (A && B) {
          const dx = B.x - A.x, dy = B.y - A.y;
          const len = Math.hypot(dx, dy);
          if (len >= EPS) {
            const mx = (A.x + B.x) * 0.5, my = (A.y + B.y) * 0.5;
            const nx = -dy / len, ny = dx / len;
            const t = node.params.t || 0;
            res = circleFromCenterPoint({ x: mx + t * nx, y: my + t * ny }, A);
          }
        }
        break;
      }
      case 'midpoint': {
        const v0 = getVal(0), v1 = getVal(1);
        if (v0 && v0.kind === 'segment') {
          res = ok({ kind: 'point', x: (v0.p1.x + v0.p2.x) * 0.5, y: (v0.p1.y + v0.p2.y) * 0.5 });
        } else if (v0 && v1 && v0.kind === 'point' && v1.kind === 'point') {
          res = ok({ kind: 'point', x: (v0.x + v1.x) * 0.5, y: (v0.y + v1.y) * 0.5 });
        }
        break;
      }
      case 'foot_perp': {
        const P = getVal(0), s = getVal(1);
        if (P && s) {
          const lRes = asLine(s);
          if (lRes.defined) res = footOfPerpendicular(P, lRes.value);
        }
        break;
      }
      case 'circumcircle': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = circumcircleOf(A, B, C);
        break;
      }
      case 'circumcenter': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) {
          const cc = circumcircleOf(A, B, C);
          if (cc.defined) res = ok({ kind: 'point', x: cc.value.center.x, y: cc.value.center.y });
        }
        break;
      }
      case 'incircle': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = incircleOf(A, B, C);
        break;
      }
      case 'incenter': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) {
          const ic = incircleOf(A, B, C);
          if (ic.defined) res = ok({ kind: 'point', x: ic.value.center.x, y: ic.value.center.y });
        }
        break;
      }
      case 'excircle': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = excircleOf(A, B, C);
        break;
      }
      case 'excenter': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) {
          const ec = excircleOf(A, B, C);
          if (ec.defined) res = ok({ kind: 'point', x: ec.value.center.x, y: ec.value.center.y });
        }
        break;
      }
      case 'mixtilinear_in': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = mixtilinearIncircleOf(A, B, C);
        break;
      }
      case 'mixtilinear_ex': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C && A.kind === 'point' && B.kind === 'point' && C.kind === 'point') res = mixtilinearExcircleOf(A, B, C);
        break;
      }
      case 'feuerbach': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C && A.kind === 'point' && B.kind === 'point' && C.kind === 'point') res = feuerbachPointOf(A, B, C);
        break;
      }
      case 'apollonius': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C && A.kind === 'point' && B.kind === 'point' && C.kind === 'point') res = apolloniusCircleOf(A, B, C);
        break;
      }
      case 'euler_circle': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = eulerCircleOf(A, B, C);
        break;
      }
      case 'euler_center': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) {
          const ec = eulerCircleOf(A, B, C);
          if (ec.defined) res = ok({ kind: 'point', x: ec.value.center.x, y: ec.value.center.y });
        }
        break;
      }
      case 'orthocenter': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = orthocenterOf(A, B, C);
        break;
      }
      case 'centroid': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = centroidOf(A, B, C);
        break;
      }
      case 'lemoine': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = lemoinePointOf(A, B, C);
        break;
      }
      case 'perp': {
        const P = getVal(0), s = getVal(1);
        if (P && s) {
          const lRes = asLine(s);
          if (lRes.defined) res = perpendicularLine(P, lRes.value);
        }
        break;
      }
      case 'parallel': {
        const P = getVal(0), s = getVal(1);
        if (P && s) {
          const lRes = asLine(s);
          if (lRes.defined) res = parallelLine(P, lRes.value);
        }
        break;
      }
      case 'perp_bisector': {
        const A = getVal(0), B = getVal(1);
        if (A && B) res = perpBisectorOf(A, B);
        break;
      }
      case 'angle_bisector': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = angleBisectorOf(A, B, C);
        break;
      }
      case 'ext_bisector': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = extAngleBisectorOf(A, B, C);
        break;
      }
      case 'symmedian': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = symmedianOf(A, B, C);
        break;
      }
      case 'isogonal_conj': {
        const P = getVal(0), A = getVal(1), B = getVal(2), C = getVal(3);
        if (P && A && B && C) res = isogonalConjugateOf(P, A, B, C);
        break;
      }
      case 'isotomic_conj': {
        const P = getVal(0), A = getVal(1), B = getVal(2), C = getVal(3);
        if (P && A && B && C) res = isotomicConjugateOf(P, A, B, C);
        break;
      }
      case 'harmonic_conj': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C) res = harmonicConjugateOf(A, B, C);
        break;
      }
      case 'simson_line': {
        const P = getVal(0), A = getVal(1), B = getVal(2), C = getVal(3);
        if (P && A && B && C) res = simsonLineOf(P, A, B, C);
        break;
      }
      case 'tangents': {
        const P = getVal(0), c = getVal(1);
        if (P && c && P.kind === 'point' && c.kind === 'circle') {
          const lines = tangentLinesFromPoint(P, c);
          const idx = node.params.index || 0;
          res = idx < lines.length ? ok(lines[idx]) : undef('inside_circle');
        }
        break;
      }
      case 'common_tangents': {
        const c1 = getVal(0), c2 = getVal(1);
        if (c1 && c2 && c1.kind === 'circle' && c2.kind === 'circle') {
          const lines = commonTangentsOf(c1, c2);
          const idx = node.params.index || 0;
          res = idx < lines.length ? ok(lines[idx]) : undef('no_common_tangent');
        }
        break;
      }
      case 'homothety_centers': {
        const c1 = getVal(0), c2 = getVal(1);
        if (c1 && c2 && c1.kind === 'circle' && c2.kind === 'circle') {
          const pts = homothetyCentersOf(c1, c2);
          const pt = pts[node.params.index || 0];
          res = pt ? ok(pt) : undef('equal_radii');
        }
        break;
      }
      case 'miquel_spiral_center': {
        const A = getVal(0), B = getVal(1), C = getVal(2), D = getVal(3);
        if (A && B && C && D) res = miquelSpiralCenterOf(A, B, C, D);
        break;
      }
      case 'radical_axis': {
        const c1 = getVal(0), c2 = getVal(1);
        if (c1 && c2 && c1.kind === 'circle' && c2.kind === 'circle') res = radicalAxisOf(c1, c2);
        break;
      }
      case 'radical_center': {
        const c1 = getVal(0), c2 = getVal(1), c3 = getVal(2);
        if (c1 && c2 && c3 && c1.kind === 'circle' && c2.kind === 'circle' && c3.kind === 'circle') {
          res = radicalCenterOf(c1, c2, c3);
        }
        break;
      }
      case 'polar': {
        const P = getVal(0), c = getVal(1);
        if (P && c && P.kind === 'point' && c.kind === 'circle') res = polarLineOf(P, c);
        break;
      }
      case 'pole': {
        const s = getVal(0), c = getVal(1);
        if (s && c && c.kind === 'circle') {
          const lRes = asLine(s);
          if (lRes.defined) res = poleOfLine(lRes.value, c);
        }
        break;
      }
      case 'homothety': {
        const src = getVal(0), O = getVal(1);
        if (src && O && O.kind === 'point') res = homothetyShape(src, O, node.params.k);
        break;
      }
      case 'spiral_sim': {
        const src = getVal(0), O = getVal(1);
        if (src && O && O.kind === 'point') {
          res = spiralShape(src, O, node.params.k, ((node.params.angleDeg || 0) * Math.PI) / 180);
        }
        break;
      }
      case 'homothety_expr': {
        const src = getById(node.params.srcId);
        const O = getPointById(node.params.centerId);
        if (src && O) {
          const k = evalPowerAst(node.params.kAst, getPointById);
          res = homothetyShape(src, O, k);
        }
        break;
      }
      case 'spiral_expr': {
        const src = getById(node.params.srcId);
        const O = getPointById(node.params.centerId);
        if (src && O) {
          const k = evalPowerAst(node.params.kAst, getPointById);
          const deg = evalAngleAstDeg(node.params.angAst, getPointById);
          const dir = node.params.dir === -1 ? -1 : 1;
          if (Number.isFinite(k) && Number.isFinite(deg)) {
            res = spiralShape(src, O, k, (dir * deg * Math.PI) / 180);
          }
        }
        break;
      }
      case 'reflect_line': {
        const src = getVal(0), axis = getVal(1);
        if (src && axis) {
          const lRes = asLine(axis);
          if (lRes.defined) res = reflectShapeAcrossLine(src, lRes.value);
        }
        break;
      }
      case 'reflect_point': {
        const src = getVal(0), O = getVal(1);
        if (src && O && O.kind === 'point') res = homothetyShape(src, O, -1);
        break;
      }
      case 'translate_vec': {
        const src = getVal(0), A = getVal(1), B = getVal(2);
        if (src && A && B && A.kind === 'point' && B.kind === 'point') {
          res = translateShape(src, B.x - A.x, B.y - A.y);
        }
        break;
      }
      case 'rotate_shape_expr': {
        const src = getById(node.params.srcId);
        const O = getPointById(node.params.centerId);
        if (src && O) {
          const deg = node.params.angAst
            ? evalAngleAstDeg(node.params.angAst, getPointById)
            : Number(node.params.deg);
          const dir = node.params.dir === -1 ? -1 : 1;
          if (Number.isFinite(deg)) {
            res = spiralShape(src, O, 1, (dir * deg * Math.PI) / 180);
          }
        }
        break;
      }
      case 'bound_point': {
        const target = getVal(0);
        if (target && target.kind === 'point') {
          res = ok({ kind: 'point', x: target.x, y: target.y });
        }
        break;
      }
      case 'reg_poly_vertex': {
        const A = getVal(0), B = getVal(1);
        const n = Math.max(3, Math.min(24, Math.round(Number(node.params.n) || 5)));
        const k = Math.max(2, Math.min(n - 1, Math.round(Number(node.params.k) || 2)));
        const dir = node.params.dir === -1 ? -1 : 1;
        if (A && B && A.kind === 'point' && B.kind === 'point') {
          const extAng = dir * (2 * Math.PI) / n;
          let cx = B.x, cy = B.y;
          let vx = B.x - A.x, vy = B.y - A.y;
          const ca = Math.cos(extAng), sa = Math.sin(extAng);
          for (let step = 2; step <= k; step++) {
            const nvx = vx * ca - vy * sa;
            const nvy = vx * sa + vy * ca;
            vx = nvx; vy = nvy;
            cx += vx; cy += vy;
          }
          res = ok({ kind: 'point', x: cx, y: cy });
        }
        break;
      }
      case 'rotate_point_expr': {
        const A = getById(node.params.ptId);
        const B = getById(node.params.centerId);
        if (A && B && A.kind === 'point' && B.kind === 'point') {
          const deg = node.params.angAst
            ? evalAngleAstDeg(node.params.angAst, getPointById)
            : Number(node.params.deg);
          const dir = node.params.dir === -1 ? -1 : 1;
          if (Number.isFinite(deg)) {
            const rad = (dir * deg * Math.PI) / 180;
            const dx = A.x - B.x, dy = A.y - B.y;
            const c = Math.cos(rad), s = Math.sin(rad);
            res = ok({ kind: 'point', x: B.x + dx * c - dy * s, y: B.y + dx * s + dy * c });
          }
        }
        break;
      }
      case 'circle_radius_expr': {
        const O = getPointById(node.params.centerId);
        if (O) {
          let r = NaN;
          if (node.params.segId) {
            const seg = getById(node.params.segId);
            if (seg && seg.kind === 'segment') r = Math.hypot(seg.p2.x - seg.p1.x, seg.p2.y - seg.p1.y);
          } else if (node.params.rAst) {
            r = evalPowerAst(node.params.rAst, getPointById);
          } else if (Number.isFinite(Number(node.params.rNum))) {
            r = Number(node.params.rNum);
          }
          if (Number.isFinite(r) && r > EPS) {
            res = ok({ kind: 'circle', center: O, radius: r });
          }
        }
        break;
      }
      case 'polygon_fill': {
        const pts = [];
        let valid = node.deps.length >= 3;
        for (let i = 0; i < node.deps.length; i++) {
          const p = getVal(i);
          if (!p || p.kind !== 'point') { valid = false; break; }
          pts.push(p);
        }
        if (valid) res = ok({ kind: 'polygon', points: pts });
        break;
      }
      case 'find_center': {
        const c = getVal(0);
        if (c && c.kind === 'circle' && c.center) {
          res = ok({ kind: 'point', x: c.center.x, y: c.center.y });
        }
        break;
      }
      case 'measure_dist': {
        const v0 = getVal(0), v1 = getVal(1);
        let p1 = null, p2 = null, name = '';
        if (v0 && v0.kind === 'segment') {
          p1 = v0.p1; p2 = v0.p2;
          const sNode = this.nodes.get(node.deps[0]);
          const d0 = sNode && sNode.deps && sNode.deps[0] ? this.nodes.get(sNode.deps[0]) : null;
          const d1 = sNode && sNode.deps && sNode.deps[1] ? this.nodes.get(sNode.deps[1]) : null;
          name = (d0 && d1 && d0.label && d1.label) ? `${d0.label}${d1.label}` : (sNode && sNode.label ? sNode.label : 'd');
        } else if (v0 && v1 && v0.kind === 'point' && v1.kind === 'point') {
          p1 = v0; p2 = v1;
          const n0 = this.nodes.get(node.deps[0]), n1 = this.nodes.get(node.deps[1]);
          name = (n0 && n1 && n0.label && n1.label) ? `${n0.label}${n1.label}` : 'd';
        }
        if (p1 && p2) {
          const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
          res = ok({ kind: 'measure_dist', p1, p2, dist, name });
        }
        break;
      }
      case 'measure_angle': {
        const A = getVal(0), B = getVal(1), C = getVal(2);
        if (A && B && C && A.kind === 'point' && B.kind === 'point' && C.kind === 'point') {
          const ux = A.x - B.x, uy = A.y - B.y;
          const vx = C.x - B.x, vy = C.y - B.y;
          const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy);
          if (lu > EPS && lv > EPS) {
            const dot = Math.max(-1, Math.min(1, (ux * vx + uy * vy) / (lu * lv)));
            const rad = Math.acos(dot);
            const deg = (rad * 180) / Math.PI;
            const nA = this.nodes.get(node.deps[0]), nB = this.nodes.get(node.deps[1]), nC = this.nodes.get(node.deps[2]);
            const name = (nA && nB && nC) ? `∠${nA.label || ''}${nB.label || ''}${nC.label || ''}` : '∠';
            res = ok({ kind: 'measure_angle', a: A, b: B, c: C, rad, deg, isRight: Math.abs(deg - 90) < 0.05, name });
          }
        }
        break;
      }
      case 'inversion_expr': {
        const src = getById(node.params.srcId);
        const O = getPointById(node.params.centerId);
        if (src && O) {
          const power = evalPowerAst(node.params.ast, getPointById);
          res = invertShapePower(src, O, power);
        }
        break;
      }
      case 'sym_inversion_expr': {
        const src = getById(node.params.srcId);
        const O = getPointById(node.params.centerId);
        const axisShape = getById(node.params.axisId);
        if (src && O && axisShape) {
          const lRes = asLine(axisShape);
          if (lRes.defined) {
            const power = evalPowerAst(node.params.ast, getPointById);
            res = symInversionShapePower(src, O, power, lRes.value);
          }
        }
        break;
      }
      case 'intersection': {
        const s1 = getVal(0), s2 = getVal(1);
        if (s1 && s2) {
          const pts = intersectShapes(s1, s2);
          const idx = node.params.index || 0;
          if (pts.length === 0) {
            res = undef('no_intersection');
          } else if (pts.length === 1) {
            res = idx === 0 ? ok(pts[0]) : undef('single_intersection');
          } else {
            // Chống dính 2 giao điểm vào cùng 1 nghiệm khi kéo gần tiếp xúc
            let takenRoot = -1;
            const d0id = node.deps[0], d1id = node.deps[1];
            for (const oid of this.order) {
              if (oid === node.id) break;
              const sib = this.nodes.get(oid);
              if (sib && sib.type === 'intersection' && sib.result.defined &&
                  ((sib.deps[0] === d0id && sib.deps[1] === d1id) || (sib.deps[0] === d1id && sib.deps[1] === d0id))) {
                const sv = sib.result.value;
                if (dist(pts[0], sv) <= dist(pts[1], sv)) takenRoot = 0;
                else takenRoot = 1;
                break;
              }
            }
            let chosen = pts[idx];
            if (takenRoot !== -1 && dist(pts[0], pts[1]) > EPS) {
              chosen = pts[1 - takenRoot];
            } else if (node.prevPos) {
              const d0 = dist(pts[0], node.prevPos);
              const d1 = dist(pts[1], node.prevPos);
              chosen = d0 <= d1 ? pts[0] : pts[1];
            }
            res = ok(chosen);
          }
        }
        break;
      }
      case 'locus': {
        const targetId = node.deps[0];
        const driverIds = node.deps.slice(1);
        if (targetId && driverIds.length > 0 && locusSolver) {
          const polylines = locusSolver(targetId, driverIds, this);
          if (polylines && polylines.length > 0) res = ok({ kind: 'locus', polylines });
        }
        break;
      }
    }
    node.result = res;
    if (res.defined && res.value.kind === 'point') {
      node.prevPos = { x: res.value.x, y: res.value.y };
    }
  }

  evaluateAll() {
    for (const id of this.order) {
      const n = this.nodes.get(id);
      if (n) this.evaluateNode(n);
    }
  }

  isDraggablePoint(node) {
    return Boolean(node && (node.type === 'free_point' || node.type === 'point_on_object'));
  }

  updateFreePoint(id, x, y) {
    const root = this.nodes.get(id);
    if (!root) return;
    if (root.type === 'free_point') {
      root.params.x = x;
      root.params.y = y;
    } else if (root.type === 'point_on_object') {
      const hostNode = this.nodes.get(root.deps[0]);
      if (!hostNode || !hostNode.result.defined) return;
      root.params.param = projectParamOnShape({ x, y }, hostNode.result.value);
    } else {
      return;
    }

    const dirty = new Set();
    const queue = [id];
    while (queue.length) {
      const cur = queue.shift();
      if (dirty.has(cur)) continue;
      dirty.add(cur);
      const n = this.nodes.get(cur);
      if (n) for (const ch of n.children) queue.push(ch);
    }

    for (let i = 0; i < this.order.length; i++) {
      const nid = this.order[i];
      if (dirty.has(nid)) this.evaluateNode(this.nodes.get(nid));
    }
  }
}


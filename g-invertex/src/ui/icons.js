// Icon của giao diện. Icon chung nằm trong <svg class="sprite"> ở index.html, gọi bằng icon('tên').
// Icon công cụ dựng hình khai báo theo mã công cụ (data-tool) ở TOOL_SVG_ICONS.

/** HTML của một icon chung, ví dụ icon('close'). Tên không có trong sprite sẽ ra ô trống. */
export function icon(name) {
  return `<svg class="ico" aria-hidden="true"><use href="#i-${name}"/></svg>`;
}

export const TOOL_SVG_ICONS = {
  move: '<svg viewBox="0 0 24 24"><path d="M5 3l14 9-6.5 1.5L10 20z"/></svg>',
  smart_sketch: '<svg viewBox="0 0 24 24"><path d="M3 21l3-1 12-12-2-2L4 18z"/><path d="M14 6l4 4"/></svg>',
  point: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="4" fill="currentColor"/></svg>',
  intersect: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4M4 4l16 16"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/></svg>',
  toggle_vis: '<svg viewBox="0 0 24 24"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7-10-7-10-7z"/><circle cx="12" cy="12" r="3"/></svg>',
  toggle_label: '<svg viewBox="0 0 24 24"><path d="M4 7h10l6 5-6 5H4z"/><circle cx="8.5" cy="12" r="1.2" fill="currentColor"/></svg>',
  rename_obj: '<svg viewBox="0 0 24 24"><path d="M4 18l4-12 4 12M5.5 14h5M15 12h5m-2.5-2.5v9"/></svg>',
  delete: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M7 7l1 13h8l1-13"/></svg>',
  segment: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><circle cx="5" cy="19" r="2" fill="currentColor"/><circle cx="19" cy="5" r="2" fill="currentColor"/></svg>',
  line: '<svg viewBox="0 0 24 24"><path d="M2 22L22 2"/><circle cx="8" cy="16" r="1.8" fill="currentColor"/><circle cx="16" cy="8" r="1.8" fill="currentColor"/></svg>',
  ray: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4m-5 0h5v5"/><circle cx="4" cy="20" r="2" fill="currentColor"/></svg>',
  midpoint: '<svg viewBox="0 0 24 24"><path d="M4 18L20 6"/><circle cx="4" cy="18" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="1.8" fill="currentColor"/><circle cx="12" cy="12" r="2.6" fill="var(--accent)"/></svg>',
  perp: '<svg viewBox="0 0 24 24"><path d="M3 18h18M12 4v14M12 13h5v5"/></svg>',
  parallel: '<svg viewBox="0 0 24 24"><path d="M4 17L17 4M7 20L20 7"/></svg>',
  foot_perp: '<svg viewBox="0 0 24 24"><path d="M3 18h18M12 5v13"/><circle cx="12" cy="18" r="2.5" fill="currentColor"/></svg>',
  perp_bisector: '<svg viewBox="0 0 24 24"><path d="M4 12h16M12 3v18"/><circle cx="6" cy="12" r="1.8" fill="currentColor"/><circle cx="18" cy="12" r="1.8" fill="currentColor"/></svg>',
  angle_bisector: '<svg viewBox="0 0 24 24"><path d="M4 19L20 19M4 19L16 4"/><path d="M4 19L20 11" stroke-dasharray="3 2"/></svg>',
  ext_bisector: '<svg viewBox="0 0 24 24"><path d="M12 15L21 15M12 15L18 5"/><path d="M4 8l16 11" stroke-dasharray="3 2"/></svg>',
  regular_polygon: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,9.5 17.5,20 6.5,20 3,9.5"/></svg>',
  polygon_fill: '<svg viewBox="0 0 24 24"><polygon points="12,4 21,19 3,19" fill="currentColor" fill-opacity="0.22"/></svg>',
  circle_cp: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>',
  circle_diam: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M4 12h16"/></svg>',
  circle_radius_expr: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 12l8 0"/><circle cx="12" cy="12" r="1.8" fill="currentColor"/></svg>',
  tangents: '<svg viewBox="0 0 24 24"><circle cx="14" cy="12" r="6"/><path d="M3 18L17 4M3 18h18"/></svg>',
  common_tangents: '<svg viewBox="0 0 24 24"><circle cx="7" cy="14" r="4"/><circle cx="17" cy="11" r="5"/><path d="M5 10L16 6"/></svg>',
  circumcircle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><polygon points="12,3 20,16 4,16"/></svg>',
  incircle: '<svg viewBox="0 0 24 24"><polygon points="12,3 21,19 3,19"/><circle cx="12" cy="14" r="4.5"/></svg>',
  excircle: '<svg viewBox="0 0 24 24"><path d="M3 19L12 5l9 14"/><circle cx="12" cy="16" r="4" stroke-dasharray="2 2"/></svg>',
  euler_circle: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8" stroke-dasharray="3 2"/><circle cx="12" cy="4" r="1.5" fill="currentColor"/><circle cx="19" cy="16" r="1.5" fill="currentColor"/><circle cx="5" cy="16" r="1.5" fill="currentColor"/></svg>',
  mixtilinear_in: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3L4 17M12 3l8 14"/><circle cx="12" cy="13" r="4"/></svg>',
  mixtilinear_ex: '<svg viewBox="0 0 24 24"><circle cx="8.5" cy="8.5" r="5.5" stroke-dasharray="2.5 2"/><path d="M4 4l5 17M4 4l17 5"/><circle cx="16.5" cy="16.5" r="5"/></svg>',
  feuerbach: '<svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="5"/><circle cx="14" cy="12" r="8" stroke-dasharray="3 2"/><circle cx="17.2" cy="12" r="2" fill="currentColor"/></svg>',
  apollonius: '<svg viewBox="0 0 24 24"><circle cx="14" cy="13" r="7"/><path d="M3 20h18"/><circle cx="12" cy="4" r="1.8" fill="currentColor"/><path d="M12 4L8 20M12 4l9 16" stroke-dasharray="2 2"/></svg>',
  inversion: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3" stroke-dasharray="2 2"/><circle cx="12" cy="12" r="1.2" fill="currentColor"/></svg>',
  sym_inversion: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M4 20L20 4" stroke-dasharray="3 2"/></svg>',
  homothety: '<svg viewBox="0 0 24 24"><path d="M4 20L20 4m-6 0h6v6M4 20l5-10 5 5z"/></svg>',
  spiral_sim: '<svg viewBox="0 0 24 24"><path d="M12 4a8 8 0 1 1-7 11.8"/><path d="M12 1v6l4-3z" fill="currentColor"/></svg>',
  angle_ray_expr: '<svg viewBox="0 0 24 24"><path d="M4 19h16M4 19L16 5"/><path d="M10 19a6 6 0 0 0-2.2-4.6"/></svg>',
  translate_vec: '<svg viewBox="0 0 24 24"><path d="M4 16L18 6m-5 0h5v5"/></svg>',
  reflect_line: '<svg viewBox="0 0 24 24"><path d="M12 3v18" stroke-dasharray="3 2"/><polygon points="4,15 9,9 9,15"/><polygon points="20,15 15,9 15,15"/></svg>',
  reflect_point: '<svg viewBox="0 0 24 24"><path d="M5 19L19 5"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/></svg>',
  measure_dist: '<svg viewBox="0 0 24 24"><path d="M4 16L16 4l4 4-12 12zM9 11l2 2M13 7l2 2"/></svg>',
  measure_angle: '<svg viewBox="0 0 24 24"><path d="M4 19h16M4 19L15 5"/><path d="M11 19a7 7 0 0 0-2.5-5.4"/></svg>',
  cmp_dist: '<svg viewBox="0 0 24 24"><path d="M4 8h16M4 16h16M8 5v6M16 13v6"/></svg>',
  cmp_angle: '<svg viewBox="0 0 24 24"><path d="M3 17h8M3 17l6-8M13 17h8M13 17l6-8"/></svg>',
  free_ink: '<svg viewBox="0 0 24 24"><path d="M4 17c3-9 6-11 7-8s-3 8 0 8 4-6 6-6 1 5 3 5"/></svg>',
  move_component: '<svg viewBox="0 0 24 24"><path d="M12 3v18M3 12h18M9.5 5.500L12 3l2.5 2.500M9.5 18.500L12 21l2.5-2.500M5.5 9.500L3 12l2.5 2.500M18.5 9.500L21 12l-2.5 2.5"/></svg>',
  bind_point: '<svg viewBox="0 0 24 24"><path d="M10 14a4 4 0 0 0 5.7 0l3-3A4 4 0 0 0 13 5.300l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1"/></svg>',
  radical_axis: '<svg viewBox="0 0 24 24"><circle cx="7.5" cy="12" r="4.8"/><circle cx="17.5" cy="12" r="3.8"/><path d="M13 3v18"/></svg>',
  radical_center: '<svg viewBox="0 0 24 24"><circle cx="7" cy="8" r="3.8"/><circle cx="17" cy="8" r="3.8"/><circle cx="12" cy="17" r="3.8"/><circle cx="12" cy="11" r="1.5" fill="currentColor"/></svg>',
  polar: '<svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="6"/><path d="M12 3v18"/><circle cx="20" cy="12" r="1.6" fill="currentColor"/></svg>',
  pole: '<svg viewBox="0 0 24 24"><circle cx="9" cy="12" r="6"/><path d="M12 3v18" stroke-dasharray="3 2"/><circle cx="20" cy="12" r="2.3" fill="currentColor"/></svg>',
  harmonic_conj: '<svg viewBox="0 0 24 24"><path d="M2 14h20"/><circle cx="4" cy="14" r="1.6" fill="currentColor"/><circle cx="10" cy="14" r="1.6"/><circle cx="14" cy="14" r="1.6" fill="currentColor"/><circle cx="20" cy="14" r="1.6"/><path d="M4 11c1-4 9-4 10 0"/></svg>',
  symmedian: '<svg viewBox="0 0 24 24"><path d="M11 3L3 20h18z"/><path d="M11 3l-2 17"/><path d="M11 3l3 17" stroke-dasharray="2.5 2"/></svg>',
  isogonal_conj: '<svg viewBox="0 0 24 24"><path d="M12 3L3 20h18z"/><path d="M12 3L9 14M12 3l3 11" stroke-dasharray="2.5 2"/><circle cx="9" cy="14.5" r="1.6" fill="currentColor"/><circle cx="15" cy="14.5" r="1.6"/></svg>',
  isotomic_conj: '<svg viewBox="0 0 24 24"><path d="M12 3L3 20h18z"/><circle cx="8" cy="20" r="1.7" fill="currentColor"/><circle cx="16" cy="20" r="1.7" fill="currentColor"/><path d="M12 17v6"/></svg>',
  simson_line: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/><path d="M12 3L5 17.500h14z"/><path d="M2 14.500l20-7" stroke-dasharray="3 2"/></svg>',
  rotate_shape: '<svg viewBox="0 0 24 24"><path d="M19.5 12a7.5 7.5 0 1 1-2.2-5.3"/><path d="M18 2.500V7h-4.5"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/></svg>',
  homothety_centers: '<svg viewBox="0 0 24 24"><circle cx="17" cy="12" r="4.8"/><circle cx="8.5" cy="12" r="2.2"/><path d="M2 12l14-5M2 12l14 5"/><circle cx="2.5" cy="12" r="1.4" fill="currentColor"/></svg>',
  miquel_spiral_center: '<svg viewBox="0 0 24 24"><circle cx="9" cy="10" r="6"/><circle cx="15" cy="14" r="6"/><circle cx="9.8" cy="15.9" r="1.7" fill="currentColor"/></svg>',
  locus: '<svg viewBox="0 0 24 24"><path d="M3 16c3-12 7-12 9-4s6 7 9-4" stroke-dasharray="3 2.5"/><circle cx="12" cy="12" r="2" fill="currentColor"/></svg>',
  canvas_text: '<svg viewBox="0 0 24 24"><path d="M5 7V4.500h14V7M12 4.500v15M9 19.500h6"/></svg>',
  btnInsertImageTool: '<svg viewBox="0 0 24 24"><path d="M3.5 5h17v14h-17z"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="M4 17l5-4 3.5 2.500L16 12l4.5 4"/></svg>',
  btnCreateMacro: '<svg viewBox="0 0 24 24"><path d="M4 4h7v7H4zM13 13h7v7h-7zM16.5 4v7M13 7.500h7"/></svg>',
  btnSidebarCustomize: '<svg viewBox="0 0 24 24"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>',
  // Các tâm tam giác dùng đúng chữ cái quen thuộc trên hình
  circumcenter: '<span class="glyph">O</span>',
  incenter: '<span class="glyph">I</span>',
  excenter: '<span class="glyph">I<sub>a</sub></span>',
  orthocenter: '<span class="glyph">H</span>',
  centroid: '<span class="glyph">G</span>',
  lemoine: '<span class="glyph">K</span>',
  euler_center: '<span class="glyph">N</span>',
};
export const MACRO_ICON = TOOL_SVG_ICONS.btnCreateMacro;

/** Điền icon cho các nút công cụ trong bảng công cụ. */
export function renderToolIcons() {
  document.querySelectorAll('#toolCats .tool-btn').forEach((btn) => {
    const html = TOOL_SVG_ICONS[btn.dataset.tool || btn.id];
    const box = btn.querySelector('.tool-icon');
    if (html && box) box.innerHTML = html;
  });
}

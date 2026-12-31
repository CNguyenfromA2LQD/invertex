// Điểm vào duy nhất. Module chỉ khai báo khi được nạp; mọi tác dụng phụ nằm trong __init()
// và được gọi ở đây theo đúng thứ tự, nên thứ tự import không còn quyết định hành vi.
import * as context from './app/context.js';
import * as uiStateModule from './app/ui-state.js';
import * as eventsModule from './app/events.js';
import * as keyboardModule from './app/keyboard.js';
import * as m0 from './core/config.js';
import * as m1 from './core/math.js';
import * as m2 from './core/expr-parser.js';
import * as m3 from './core/engine.js';
import * as m4 from './render/camera-scheduler.js';
import * as m5 from './render/renderer.js';
import * as m6 from './render/axes.js';
import * as m7 from './render/overlays.js';
import * as m8 from './render/hit-snap.js';
import * as m9 from './tools/transform-sessions.js';
import * as m10 from './ui/toolbox.js';
import * as m11 from './tools/interaction.js';
import * as m12 from './tools/presets.js';
import * as m13 from './export/exporters.js';
import * as m14 from './ui/controls.js';
import * as m15 from './ui/orientation.js';
import * as m16 from './studio/latex-studio.js';
import * as m17 from './storage/project-state.js';
import * as m18 from './storage/local-db.js';
import * as m19 from './storage/serialize.js';
import * as m20 from './storage/autosave.js';
import * as m21 from './storage/google-drive.js';
import * as m22 from './storage/conflict.js';
import * as m23 from './ui/action-modal.js';
import * as m24 from './storage/projects-ui.js';
import * as m25 from './ui/fps-touch.js';
import * as m26 from './tools/compare.js';
import * as m27 from './ui/studio-switch.js';
import * as m28 from './tools/expr-dialogs.js';
import * as m29 from './tools/macros.js';
import * as m30 from './ui/layout-custom.js';
import * as m31 from './ui/theme-mod.js';
import * as m32 from './tools/rotate-bind.js';
import * as m33 from './annotations/ink-images.js';
import * as m34 from './annotations/overlay-cards.js';
import * as m35 from './annotations/gsp-text.js';
import * as m36 from './account/roles.js';
import * as m37 from './ui/dark-mode.js';
import * as m38 from './tools/locus.js';
import * as m39 from './ui/perf-wiring.js';
import * as m40 from './ui/tool-panel.js';
import * as phoneBar from './ui/phone-bar.js';
import * as m41 from './ui/draggable.js';
import * as m42 from './ui/shortcuts.js';
import * as m43 from './account/backup.js';

const modules = [
  ['app/ui-state.js', uiStateModule],
  ['app/events.js', eventsModule],
  ['app/keyboard.js', keyboardModule],
  ['app/context.js', context],
  ['core/config.js', m0],
  ['core/math.js', m1],
  ['core/expr-parser.js', m2],
  ['core/engine.js', m3],
  ['render/camera-scheduler.js', m4],
  ['render/renderer.js', m5],
  ['render/axes.js', m6],
  ['render/overlays.js', m7],
  ['render/hit-snap.js', m8],
  ['tools/transform-sessions.js', m9],
  ['ui/toolbox.js', m10],
  ['tools/interaction.js', m11],
  ['tools/presets.js', m12],
  ['export/exporters.js', m13],
  ['ui/controls.js', m14],
  ['ui/orientation.js', m15],
  ['studio/latex-studio.js', m16],
  ['storage/project-state.js', m17],
  ['storage/local-db.js', m18],
  ['storage/serialize.js', m19],
  ['storage/autosave.js', m20],
  ['storage/google-drive.js', m21],
  ['storage/conflict.js', m22],
  ['ui/action-modal.js', m23],
  ['storage/projects-ui.js', m24],
  ['ui/fps-touch.js', m25],
  ['tools/compare.js', m26],
  ['ui/studio-switch.js', m27],
  ['tools/expr-dialogs.js', m28],
  ['tools/macros.js', m29],
  ['ui/layout-custom.js', m30],
  ['ui/theme-mod.js', m31],
  ['tools/rotate-bind.js', m32],
  ['annotations/ink-images.js', m33],
  ['annotations/overlay-cards.js', m34],
  ['annotations/gsp-text.js', m35],
  ['account/roles.js', m36],
  ['ui/dark-mode.js', m37],
  ['tools/locus.js', m38],
  ['ui/perf-wiring.js', m39],
  ['ui/tool-panel.js', m40],
  ['ui/phone-bar.js', phoneBar],
  ['ui/draggable.js', m41],
  ['ui/shortcuts.js', m42],
  ['account/backup.js', m43],
];

import { APP_VERSION } from './core/config.js';
document.documentElement.dataset.version = APP_VERSION;
const versionEl = document.getElementById('appVersion');
if (versionEl) versionEl.textContent = 'G-InverTeX v' + APP_VERSION;

for (const [name, mod] of modules) {
  if (typeof mod.__init !== 'function') continue;
  try {
    mod.__init();
  } catch (err) {
    console.error('[init] ' + name + ':', err);
  }
}

// Cửa gỡ lỗi / kiểm thử: window.__gx.<tên> tra cứu trực tiếp (live) trong các module.
// Chỉ đọc qua đây để kiểm tra; mã ứng dụng luôn dùng import.
import { state as __state } from './app/state.js';
window.__gx = new Proxy({}, {
  has: (_, k) => k === 'state' || (typeof k === 'string' && (k in __state || modules.some(([, m]) => k in m))),
  get: (_, k) => {
    if (k === 'state') return __state;
    if (k === Symbol.unscopables) return undefined;
    const hit = modules.find(([, m]) => typeof k === 'string' && k in m);
    if (hit) return hit[1][k];
    return typeof k === 'string' ? __state[k] : undefined;
  },
  set: () => false,
});

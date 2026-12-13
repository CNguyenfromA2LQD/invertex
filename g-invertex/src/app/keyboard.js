// Bàn phím: một bộ lắng nghe duy nhất cho mỗi pha (capture / bubble) ở cấp window.
// Các module đăng ký qua onKey() thay vì tự gọi window.addEventListener('keydown').
// Thứ tự gọi = thứ tự đăng ký (tức thứ tự __init trong main.js), nên dễ đoán và xem được ở một chỗ:
//   console: __gx.listKeyHandlers()
// Handler gọi e.stopImmediatePropagation() thì các handler sau trong cùng pha không chạy.
const handlers = { capture: [], bubble: [] };

function dispatch(list, e) {
  let stopped = false;
  const orig = e.stopImmediatePropagation;
  e.stopImmediatePropagation = function () { stopped = true; return orig.call(this); };
  try {
    for (const h of list) {
      if (stopped) break;
      try { h.fn(e); } catch (err) { console.error('[keyboard] ' + h.name, err); }
    }
  } finally {
    e.stopImmediatePropagation = orig;
  }
}

window.addEventListener('keydown', (e) => dispatch(handlers.capture, e), true); // eslint-disable-line no-restricted-syntax
window.addEventListener('keydown', (e) => dispatch(handlers.bubble, e)); // eslint-disable-line no-restricted-syntax

/** Đăng ký xử lý phím. name: để gỡ lỗi; capture: chạy trước khi phím tới ô nhập liệu. */
export function onKey(name, fn, { capture = false } = {}) {
  handlers[capture ? 'capture' : 'bubble'].push({ name, fn });
}

export function listKeyHandlers() {
  return { capture: handlers.capture.map((h) => h.name), bubble: handlers.bubble.map((h) => h.name) };
}

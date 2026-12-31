// Bus sự kiện nhỏ, dùng để các module báo cho nhau mà không phải bọc hàm của nhau.
// Sự kiện đang dùng:
//   'tool:changed'   (tool)        — sau khi setTool đổi công cụ
//   'project:dirty'  (source)      — dự án vừa có thay đổi cần lưu
//   'doc:changed'    ({reason})    — dữ liệu bài (hình, ghi chú, Oxy) vừa đổi qua engine
//   'frame:rendered' ()            — vừa vẽ xong một khung hình
//   'toolbox:changed' ()           — vừa đổi công cụ ẩn/hiện, ghim hoặc thứ tự nhóm
const listeners = new Map();

export function onEvent(name, fn) {
  if (!listeners.has(name)) listeners.set(name, new Set());
  listeners.get(name).add(fn);
  return () => listeners.get(name).delete(fn);
}

export function emit(name, payload) {
  const set = listeners.get(name);
  if (!set) return;
  for (const fn of [...set]) {
    try { fn(payload); } catch (err) { console.error(`[events] ${name}:`, err); }
  }
}

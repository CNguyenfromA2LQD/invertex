// Tiện ích DOM dùng chung.

/** Escape chuỗi trước khi ghép vào HTML (cả nội dung lẫn thuộc tính). */
export function escapeHtml(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Màu hợp lệ cho style của đối tượng; giá trị lạ (vd. từ file bị sửa) trả về màu dự phòng. */
export function safeColor(value, fallback = '#1c1917') {
  const s = String(value ?? '');
  return /^#[0-9a-f]{3,8}$/i.test(s) || /^var\(--[a-z0-9-]+\)$/i.test(s) ? s : fallback;
}

/** Nhãn đối tượng: bỏ ký tự có thể phá HTML, giới hạn độ dài. Giữ dấu ' (A', B'') và _ (A_1). */
export function sanitizeLabel(value) {
  return String(value ?? '').replace(/[<>"&`]/g, '').slice(0, 40);
}

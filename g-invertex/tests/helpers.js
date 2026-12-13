// Tiện ích cho kiểm thử: mở trang, gọi mã trong phạm vi các module qua window.__gx.
import { expect } from '@playwright/test';

/** Mở ứng dụng, đợi khởi động xong, ghi lại lỗi JS của trang vào page.__errors. */
export async function openApp(page) {
  page.__errors = [];
  page.on('pageerror', (e) => page.__errors.push(String(e)));
  await page.goto('/index.html');
  await page.waitForFunction(() => window.__gx && window.__gx.engine && window.__gx.scheduler);
  await page.waitForTimeout(150);
}

/** Chạy biểu thức JS trong phạm vi các module (engine, uiState, state, các hàm export…). */
export async function gx(page, code) {
  return page.evaluate(`(() => { with (window.__gx) { return (${code}); } })()`);
}

/** Tạo nhanh các điểm tự do, trả về mảng id. */
export async function addPoints(page, pts) {
  return gx(page, `(${JSON.stringify(pts)}).map(([x, y]) => engine.addNode({ type: 'free_point', params: { x, y } }).id)`);
}

export async function pressCtrl(page, key, { shift = false } = {}) {
  await page.keyboard.down('Control');
  if (shift) await page.keyboard.down('Shift');
  await page.keyboard.press(key);
  if (shift) await page.keyboard.up('Shift');
  await page.keyboard.up('Control');
  await page.waitForTimeout(80);
}

export function expectNoPageErrors(page) {
  expect(page.__errors, page.__errors.join('\n')).toEqual([]);
}

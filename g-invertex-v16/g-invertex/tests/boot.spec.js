import { test, expect } from '@playwright/test';
import { openApp, gx, expectNoPageErrors } from './helpers.js';

test('khởi động không lỗi, hiện phiên bản', async ({ page }) => {
  await openApp(page);
  const v = await page.evaluate(() => document.documentElement.dataset.version);
  expect(v).toMatch(/^\d+\.\d+\.\d+$/);
  await expect(page.locator('#appVersion')).toHaveText(`G-InverTeX v${v}`);
  expectNoPageErrors(page);
});

test('bàn phím: mọi xử lý phím đi qua một bộ điều phối', async ({ page }) => {
  await openApp(page);
  const h = await gx(page, 'listKeyHandlers()');
  expect(h.capture.length + h.bubble.length).toBeGreaterThanOrEqual(7);
});

test('giao diện di động khởi động không lỗi', async ({ browser }) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  await openApp(page);
  expectNoPageErrors(page);
  await ctx.close();
});

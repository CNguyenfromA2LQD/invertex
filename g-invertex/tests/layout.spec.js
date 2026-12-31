// Khung giao diện: điều hướng, bảng công cụ, thanh nhanh, cài đặt, bố cục điện thoại.
import { test, expect } from '@playwright/test';
import { openApp, gx, expectNoPageErrors } from './helpers.js';

test('mọi công cụ có icon và tên', async ({ page }) => {
  await openApp(page);
  const bad = await page.evaluate(() => [...document.querySelectorAll('#toolCats .tool-btn')]
    .filter((b) => !b.querySelector('.tool-icon').innerHTML || !b.querySelector('.tool-name').textContent.trim())
    .map((b) => b.dataset.tool || b.id));
  expect(bad).toEqual([]);
});

test('tìm công cụ không dấu, Enter để chọn', async ({ page }) => {
  await openApp(page);
  await page.fill('#toolSearch', 'doi cuc');
  await expect(page.locator('#toolCats .tool-btn:visible')).toHaveCount(1);
  await page.press('#toolSearch', 'Enter');
  expect(await gx(page, 'uiState.tool')).toBe('polar');
  await expect(page.locator('#toolSearch')).toHaveValue('');
});

test('thanh nhanh: chọn công cụ, công cụ chưa ghim hiện tạm ở cuối', async ({ page }) => {
  await openApp(page);
  await page.click('#pinnedSlot [data-pinned-tool="segment"]');
  expect(await gx(page, 'uiState.tool')).toBe('segment');
  await gx(page, "setTool('simson_line')");
  await expect(page.locator('#pinnedSlot .extra.active')).toHaveAttribute('data-pinned-tool', 'simson_line');
  await gx(page, "setTool('move')");
  await expect(page.locator('#pinnedSlot .extra')).toHaveCount(0);
});

test('ghim công cụ và thu gọn nhóm được nhớ sau khi tải lại', async ({ page }) => {
  await openApp(page);
  await page.click('#btnToolbarQuickCust');
  await page.click('[data-pin-tool="ray"]');
  await gx(page, 'closeModal()');
  await page.click('[data-cat="point"] .tool-cat-head');
  await page.reload();
  await expect(page.locator('#pinnedSlot [data-pinned-tool="ray"]')).toBeVisible();
  await expect(page.locator('[data-cat="point"]')).toHaveClass(/collapsed/);
});

test('đóng bảng công cụ thì vùng vẽ rộng ra và được nhớ', async ({ page }) => {
  await openApp(page);
  const w0 = (await page.locator('#geoCanvas').boundingBox()).width;
  await page.click('#btnClosePanel');
  expect((await page.locator('#geoCanvas').boundingBox()).width).toBeGreaterThan(w0 + 200);
  await expect(page.locator('#btnToggleTools')).toHaveAttribute('aria-pressed', 'false');
  await page.reload();
  await expect(page.locator('#sidebar')).toBeHidden();
});

test('Cài đặt mở, công tắc hoạt động, bấm ra ngoài thì đóng', async ({ page }) => {
  await openApp(page);
  await page.click('#btnSettingsMenu');
  await page.click('#btnGrid');
  expect(await gx(page, 'uiState.showGrid')).toBe(false);
  await expect(page.locator('#settingsPopover')).toBeVisible();
  await page.mouse.click(900, 500);
  await expect(page.locator('#settingsPopover')).toBeHidden();
});

test('nút trăng đổi Sáng/Tối và được nhớ', async ({ page }) => {
  await openApp(page);
  await page.click('#btnThemeToggle');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');
  await page.reload();
  await page.waitForFunction(() => document.documentElement.dataset.theme === 'dark');
  await page.click('#btnThemeToggle');
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
});

for (const width of [340, 390, 768, 1024]) {
  test(`bố cục ${width}px: không tràn ngang, thanh trên không đè nhau`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openApp(page);
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, title: box('.proj-bar').right, actions: box('.topbar-actions').left,
        right: box('.topbar-actions').right, quick: box('#quickbar').right, act: box('.canvas-actions').left };
    });
    expect(r.sw).toBeLessThanOrEqual(width);
    expect(r.title).toBeLessThanOrEqual(r.actions + 1);
    expect(r.right).toBeLessThanOrEqual(width);
    expect(r.quick).toBeLessThanOrEqual(r.act);
    expectNoPageErrors(page);
  });
}

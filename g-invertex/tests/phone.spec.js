// Giao diện điện thoại: thanh ngang, khay công cụ, menu, các bảng trượt từ đáy.
import { test, expect } from '@playwright/test';
import { openApp, gx, expectNoPageErrors } from './helpers.js';

test.use({ viewport: { width: 390, height: 760 }, isMobile: true, hasTouch: true });
test.beforeEach(async ({ page }) => { await openApp(page); });
test.afterEach(async ({ page }) => { expectNoPageErrors(page); });

const cat = (key) => `[data-phone-cat="${key}"]`;

test('chỉ có một thanh ngang; vùng vẽ chiếm phần còn lại', async ({ page }) => {
  await expect(page.locator('#phonebar')).toBeVisible();
  for (const id of ['#topbar', '#rail', '#quickbar', '#sidebar']) await expect(page.locator(id)).toBeHidden();
  expect((await page.locator('#geoCanvas').boundingBox()).height).toBeGreaterThanOrEqual(760 - 57);
});

test('chạm nhóm → khay chỉ có công cụ của nhóm → chọn xong khay đóng', async ({ page }) => {
  await page.tap(cat('line'));
  await expect(page.locator('#sidebar')).toBeVisible();
  await expect(page.locator('#toolCats .tool-btn:visible')).toHaveCount(8);
  await page.tap('#toolCats .solo-open [data-tool="perp"]');
  await expect(page.locator('#sidebar')).toBeHidden();
  expect(await gx(page, 'uiState.tool')).toBe('perp');
  await expect(page.locator(cat('line'))).toHaveClass(/active/);
  // nhóm nhớ công cụ vừa dùng
  await gx(page, "setTool('move')");
  await page.tap(cat('line'));
  expect(await gx(page, 'uiState.tool')).toBe('perp');
});

test('chạm lại nhóm thì khay đóng; nhóm Quản lý không tự chọn công cụ', async ({ page }) => {
  await page.tap(cat('point'));
  await page.tap(cat('point'));
  await expect(page.locator('#sidebar')).toBeHidden();
  await gx(page, "setTool('delete')");
  await gx(page, "setTool('move')");
  await page.tap(cat('manage'));
  await expect(page.locator('#sidebar')).toBeVisible();
  expect(await gx(page, 'uiState.tool')).toBe('move');
});

test('khay đang mở, chạm vùng vẽ là vẽ được ngay', async ({ page }) => {
  await page.tap(cat('point'));
  await page.touchscreen.tap(200, 560);
  await expect(page.locator('#sidebar')).toBeHidden();
  expect(await gx(page, 'engine.nodes.size')).toBe(1);
});

test('dựng đoạn thẳng bằng chạm rồi hoàn tác', async ({ page }) => {
  await page.tap(cat('line'));
  await page.touchscreen.tap(90, 450);
  await page.waitForTimeout(400);
  await page.touchscreen.tap(280, 600);
  await page.waitForTimeout(100);
  expect(await gx(page, "[...engine.nodes.values()].some((n) => n.type === 'segment')")).toBe(true);
  await page.tap('#btnUndo');
  expect(await gx(page, "[...engine.nodes.values()].some((n) => n.type === 'segment')")).toBe(false);
});

test('Tìm: gõ không dấu rồi chạm để chọn', async ({ page }) => {
  await page.tap('#btnPhoneSearch');
  await page.fill('#toolSearch', 'doi cuc');
  await page.tap('#toolCats .tool-btn:visible');
  expect(await gx(page, 'uiState.tool')).toBe('polar');
  await expect(page.locator('#sidebar')).toBeHidden();
  await page.tap('#btnPhoneSearch');
  await expect(page.locator('#toolSearch')).toHaveValue('');
});

test('Menu mở được mọi mục, mục nào mở thì menu đóng', async ({ page }) => {
  for (const [btn, panel] of [['#btnObjects', '#drawer'], ['#btnSettingsMenu', '#settingsPopover'], ['#btnMyProjects', '#projectsModal'], ['#btnLatexStudio', '#studioBackdrop, .studio-backdrop']]) {
    await page.tap('#btnPhoneMenu');
    await expect(page.locator('#rail')).toBeVisible();
    await page.tap(btn);
    await expect(page.locator(panel).first()).toBeVisible();
    await expect(page.locator('#rail')).toBeHidden();
    await page.reload();
    await page.waitForFunction(() => window.__gx && window.__gx.engine);
  }
});

test('bảng tùy chỉnh nằm sát đáy, trong màn hình', async ({ page }) => {
  await gx(page, "openStylePopover(engine.addNode({ type: 'free_point', params: { x: 0, y: 0 } }), 200, 300)");
  const b = await page.locator('#stylePopover').boundingBox();
  expect(b.x).toBe(0);
  expect(Math.round(b.width)).toBe(390);
  expect(Math.round(b.y + b.height)).toBe(760);
});

test('nút đủ to để chạm (từ 44px)', async ({ page }) => {
  await page.tap(cat('line'));
  const small = await page.evaluate(() => [...document.querySelectorAll('.phone-btn, #sidebar .solo-open .tool-btn, .canvas-actions .icon-btn')]
    .filter((b) => { const r = b.getBoundingClientRect(); return r.width < 44 || r.height < 42; }).map((b) => b.title || b.id));
  expect(small).toEqual([]);
});

test('xoay sang màn rộng rồi về lại: hai giao diện không lẫn nhau', async ({ page }) => {
  await page.tap(cat('line'));
  await page.setViewportSize({ width: 1100, height: 760 });
  await expect(page.locator('#phonebar')).toBeHidden();
  await expect(page.locator('#rail')).toBeVisible();
  await expect(page.locator('#sidebar .tool-cat-head').first()).toBeVisible();
  await page.setViewportSize({ width: 390, height: 760 });
  await expect(page.locator('#phonebar')).toBeVisible();
  await expect(page.locator('#sidebar')).toBeHidden();
});

for (const [w, h] of [[320, 568], [360, 640], [430, 932], [844, 390]]) {
  test(`${w}×${h}: không tràn, không đè nhau`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    await page.waitForTimeout(100);
    await expect(page.locator('#phonebar')).toBeVisible();
    await page.tap('#btnPhoneMenu');
    const r = await page.evaluate(() => {
      const box = (s) => document.querySelector(s).getBoundingClientRect();
      return { sw: document.documentElement.scrollWidth, title: box('.proj-bar').right, actions: box('.topbar-actions').left, right: box('.topbar-actions').right, rail: box('#rail').right, gap: box('#rail').top - box('#topbar').bottom };
    });
    expect(r.sw).toBeLessThanOrEqual(w);
    expect(r.title).toBeLessThanOrEqual(r.actions + 1);
    expect(r.right).toBeLessThanOrEqual(w);
    expect(r.rail).toBeLessThanOrEqual(w);
    expect(Math.abs(r.gap)).toBeLessThanOrEqual(5);
  });
}

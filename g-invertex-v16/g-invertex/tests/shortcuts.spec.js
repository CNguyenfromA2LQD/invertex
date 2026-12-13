import { test, expect } from '@playwright/test';
import { openApp, gx, addPoints, pressCtrl } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

const select = (page, ids) => gx(page, `(uiState.multiSelected.clear(), ${JSON.stringify(ids)}.forEach((i) => uiState.multiSelected.add(i)), 0)`);

test('Ctrl+M trung điểm, Ctrl+L nối, Ctrl+H ẩn, Ctrl+K đổi tên', async ({ page }) => {
  const [a, b, c] = await addPoints(page, [[0, 0], [4, 0], [1, 3]]);
  let n = await gx(page, 'engine.nodes.size');
  await select(page, [a, b]); await pressCtrl(page, 'm');
  expect(await gx(page, 'engine.nodes.size')).toBe(n + 1);
  n = await gx(page, 'engine.nodes.size');
  await select(page, [a, c]); await pressCtrl(page, 'l');
  expect(await gx(page, 'engine.nodes.size')).toBe(n + 1);
  await select(page, [c]); await pressCtrl(page, 'h');
  expect(await gx(page, `engine.nodes.get('${c}').style.visible`)).toBe(false);
  await select(page, [a]); await pressCtrl(page, 'k');
  await expect(page.locator('#modalBackdrop')).toHaveClass(/open/);
});

test('Ctrl+Shift+I giao hai đường thẳng', async ({ page }) => {
  const [a, b, c, d] = await addPoints(page, [[0, 0], [4, 4], [0, 4], [4, 0]]);
  const l1 = await gx(page, `engine.addNode({ type: 'line', deps: ['${a}', '${b}'] }).id`);
  const l2 = await gx(page, `engine.addNode({ type: 'line', deps: ['${c}', '${d}'] }).id`);
  const n = await gx(page, 'engine.nodes.size');
  await select(page, [l1, l2]); await pressCtrl(page, 'I', { shift: true });
  expect(await gx(page, 'engine.nodes.size')).toBe(n + 1);
});

test('gán lại phím: Ctrl+Q thay Ctrl+M; phím cũ hết tác dụng', async ({ page }) => {
  const [a, b] = await addPoints(page, [[0, 0], [4, 0]]);
  await gx(page, "applyShortcutConfig({ midpoint: 'Ctrl+Q' })");
  let n = await gx(page, 'engine.nodes.size');
  await select(page, [a, b]); await pressCtrl(page, 'q');
  expect(await gx(page, 'engine.nodes.size')).toBe(n + 1);
  n = await gx(page, 'engine.nodes.size');
  await select(page, [a, b]); await pressCtrl(page, 'm');
  expect(await gx(page, 'engine.nodes.size')).toBe(n);
});

test('đang gõ trong ô nhập thì phím tắt không chạy', async ({ page }) => {
  const [a, b] = await addPoints(page, [[0, 0], [4, 0]]);
  await select(page, [a, b]);
  await gx(page, 'openAddCanvasTextModal(100, 100)');
  await page.waitForTimeout(60);
  const n = await gx(page, 'engine.nodes.size');
  await pressCtrl(page, 'm');
  expect(await gx(page, 'engine.nodes.size')).toBe(n);
});

test('thanh gợi ý phím tắt chỉ hiện khi giữ Ctrl', async ({ page }) => {
  const [a] = await addPoints(page, [[0, 0]]);
  await select(page, [a]);
  const chip = page.locator('#shortcutChip');
  await page.keyboard.down('Control');
  await expect(chip).toBeVisible();
  await page.keyboard.up('Control');
  await expect(chip).toBeHidden();
});

test('chọn điểm rồi bấm Ẩn/Hiện hình: ẩn ngay, ở lại chế độ, Esc để thoát', async ({ page }) => {
  const [a, b] = await addPoints(page, [[0, 0], [4, 0]]);
  await select(page, [a, b]);
  await page.evaluate(() => document.querySelector('.tool-btn[data-tool=toggle_vis]').click());
  expect(await gx(page, `[uiState.tool, engine.nodes.get('${a}').style.visible, engine.nodes.get('${b}').style.visible]`)).toEqual(['toggle_vis', false, false]);
  await page.keyboard.press('Escape');
  expect(await gx(page, 'uiState.tool')).toBe('move');
});

// Undo/Redo: mọi loại thay đổi đều phải hoàn tác được và không kéo theo thay đổi khác.
import { test, expect } from '@playwright/test';
import { openApp, gx, addPoints } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

async function segment(page) {
  const [a, b] = await addPoints(page, [[0, 0], [3, 1]]);
  return gx(page, `engine.addNode({ type: 'segment', deps: ['${a}', '${b}'] }).id`);
}

test('đổi màu trong bảng tuỳ chỉnh rồi Ctrl+Z: chỉ màu được hoàn tác', async ({ page }) => {
  const s = await segment(page);
  const before = await gx(page, `engine.nodes.get('${s}').style.color`);
  await gx(page, `openStylePopover(engine.nodes.get('${s}'), 600, 300)`);
  await page.click('#popSwatches .swatch-btn:nth-child(3)');
  const after = await gx(page, `engine.nodes.get('${s}').style.color`);
  expect(after).not.toBe(before);
  await gx(page, 'closeStylePopover()');
  await page.keyboard.press('Control+z');
  expect(await gx(page, `engine.nodes.has('${s}')`)).toBe(true);
  expect(await gx(page, `engine.nodes.get('${s}').style.color`)).toBe(before);
});

test('kéo thanh trượt độ dày nhiều lần chỉ tạo một bước Undo', async ({ page }) => {
  const s = await segment(page);
  await gx(page, `openStylePopover(engine.nodes.get('${s}'), 600, 300)`);
  const h0 = await gx(page, 'engine.undoStack.length');
  for (const v of [2, 3, 4, 5]) {
    await page.locator('#popWidthSlider').evaluate((el, val) => { el.value = val; el.dispatchEvent(new Event('input', { bubbles: true })); }, String(v));
  }
  expect(await gx(page, 'engine.undoStack.length')).toBe(h0 + 1);
  await gx(page, 'engine.undo()');
  expect(await gx(page, `engine.nodes.get('${s}').style.width`)).not.toBe(5);
});

test('xoá ảnh rồi Undo: ảnh quay lại; kéo đổi cỡ ảnh là một bước', async ({ page }) => {
  await gx(page, `(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200;
    engine.mutate(null, () => { canvasAnnotations.images.push({ id: 'i1', src: c.toDataURL(), x: 300, y: 200, w: 300, ar: 2, opacity: 1 }); });
    renderCanvasOverlayCards(); })()`);
  const handle = page.locator('#canvasOverlayLayer [data-img-rs^="se"]');
  const bb = await handle.boundingBox();
  const h0 = await gx(page, 'engine.undoStack.length');
  await page.mouse.move(bb.x + 6, bb.y + 6); await page.mouse.down();
  await page.mouse.move(bb.x + 200, bb.y + 6, { steps: 6 }); await page.mouse.up();
  expect(await gx(page, 'engine.undoStack.length')).toBe(h0 + 1);
  expect(await gx(page, 'canvasAnnotations.images[0].w')).toBeGreaterThan(400);
  await page.locator('#canvasOverlayLayer [data-del-card="img:i1"]').dispatchEvent('pointerdown');
  expect(await gx(page, 'canvasAnnotations.images.length')).toBe(0);
  await gx(page, 'engine.undo()');
  expect(await gx(page, 'canvasAnnotations.images.length')).toBe(1);
});

test('khung LaTeX: thêm rồi Undo thì mất; Esc không để lại bước Undo', async ({ page }) => {
  const h0 = await gx(page, 'engine.undoStack.length');
  await gx(page, 'openAddCanvasTextModal(200, 200)');
  await page.waitForTimeout(60);
  await page.keyboard.type('abc');
  await page.keyboard.press('Escape');
  expect(await gx(page, 'engine.undoStack.length')).toBe(h0);
  await gx(page, 'openAddCanvasTextModal(200, 200)');
  await page.waitForTimeout(60);
  await page.keyboard.type('x^2');
  await page.keyboard.press('Control+Enter');
  expect(await gx(page, 'canvasAnnotations.texts.length')).toBe(1);
  await gx(page, 'engine.undo()');
  expect(await gx(page, 'canvasAnnotations.texts.length')).toBe(0);
});

test('đổi tên qua hộp thoại có Undo', async ({ page }) => {
  const [a] = await addPoints(page, [[1, 1]]);
  await gx(page, `openRenameModal(engine.nodes.get('${a}'))`);
  await page.fill('#renameInput', 'P_1');
  await page.keyboard.press('Enter');
  expect(await gx(page, `engine.nodes.get('${a}').label`)).toBe('P_1');
  await gx(page, 'engine.undo()');
  expect(await gx(page, `engine.nodes.get('${a}').label`)).not.toBe('P_1');
});

test('hệ Oxy được Undo cùng hình', async ({ page }) => {
  const [o, p] = await addPoints(page, [[0, 0], [2, 1]]);
  await gx(page, `engine.mutate(null, () => { uiState.oxy = { originId: '${o}', dirId: '${p}', dirKind: 'point', unitMode: 'dir' }; })`);
  await gx(page, 'engine.undo()');
  expect(await gx(page, 'uiState.oxy')).toBe(null);
  await gx(page, 'engine.redo()');
  expect(await gx(page, 'uiState.oxy && uiState.oxy.originId')).toBe(o);
});

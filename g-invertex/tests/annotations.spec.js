import { test, expect } from '@playwright/test';
import { openApp, gx } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

test('tẩy nét: xoá đúng nét, một bước Undo, Undo/Redo, tẩy chỗ trống không tạo bước', async ({ page }) => {
  await gx(page, `(setTool('free_ink'), canvasAnnotations.inkStrokes = [
    { color: '#ef4444', width: 3, alpha: 0.9, pts: [{ x: -1, y: -1 }, { x: -0.5, y: -1 }, { x: 0, y: -1 }] },
    { color: '#2563eb', width: 3, alpha: 0.9, pts: [{ x: 3, y: 3 }, { x: 3.5, y: 3.2 }] }], 0)`);
  await page.click('#btnInkEraser');
  const box = await page.locator('#geoCanvas').boundingBox();
  const sp = await gx(page, '(() => { const p = camera.worldToScreen(-0.5, -1, { x: 0, y: 0 }); return [p.x, p.y]; })()');
  const h0 = await gx(page, 'engine.undoStack.length');
  await page.mouse.move(box.x + sp[0] + 30, box.y + sp[1]); await page.mouse.down();
  await page.mouse.move(box.x + sp[0], box.y + sp[1], { steps: 4 }); await page.mouse.up();
  expect(await gx(page, 'canvasAnnotations.inkStrokes.length')).toBe(1);
  expect(await gx(page, 'engine.undoStack.length')).toBe(h0 + 1);
  await page.click('#btnInkUndo');
  expect(await gx(page, 'canvasAnnotations.inkStrokes.length')).toBe(2);
  await page.click('#btnInkRedo');
  expect(await gx(page, 'canvasAnnotations.inkStrokes.length')).toBe(1);
  const h1 = await gx(page, 'engine.undoStack.length');
  await page.mouse.move(box.x + 700, box.y + 500); await page.mouse.down(); await page.mouse.up();
  expect(await gx(page, 'engine.undoStack.length')).toBe(h1);
});

test('khung LaTeX nổi: xem trước trực tiếp, không mở hộp thoại, bấm đúp để sửa', async ({ page }) => {
  await gx(page, 'openAddCanvasTextModal(200, 200)');
  await page.waitForTimeout(60);
  await page.keyboard.type('Cho tam giac ABC');
  await expect(page.locator('#canvasOverlayLayer [data-txt-id]')).toContainText('ABC');
  await expect(page.locator('#modalBackdrop')).not.toHaveClass(/open/);
  await page.keyboard.press('Control+Enter');
  await page.dblclick('#canvasOverlayLayer [data-txt-id] .canvas-card-body');
  await expect(page.locator('.gsp-editor')).toBeVisible();
});

test('ảnh: kéo góc NW thu nhỏ và dời vị trí, giữ tỉ lệ', async ({ page }) => {
  await gx(page, `(() => { const c = document.createElement('canvas'); c.width = 400; c.height = 200;
    canvasAnnotations.images = [{ id: 'i1', src: c.toDataURL(), x: 300, y: 200, w: 300, ar: 2, opacity: 1 }]; renderCanvasOverlayCards(); })()`);
  const bb = await page.locator('#canvasOverlayLayer [data-img-rs^="nw"]').boundingBox();
  await page.mouse.move(bb.x + 6, bb.y + 6); await page.mouse.down();
  await page.mouse.move(bb.x + 106, bb.y + 6, { steps: 4 }); await page.mouse.up();
  const im = await gx(page, 'canvasAnnotations.images[0]');
  expect(im.w).toBeLessThan(300);
  expect(im.x).toBeGreaterThan(300);
  expect(im.y).toBeGreaterThan(200);
});

// Lưu / mở bài, đánh dấu "cần lưu", hệ Oxy, chống chèn mã từ file.
import { test, expect } from '@playwright/test';
import { openApp, gx, addPoints } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

test('chỉ bấm chọn không đánh dấu dự án cần lưu; thêm điểm thì có', async ({ page }) => {
  await addPoints(page, [[0, 0]]);
  await gx(page, '(syncUI(), projectState.dirtyLocal = false, syncUI(), 0)');
  expect(await gx(page, 'projectState.dirtyLocal')).toBe(false);
  await addPoints(page, [[1, 1]]);
  await gx(page, 'syncUI()');
  expect(await gx(page, 'projectState.dirtyLocal')).toBe(true);
});

test('lưu rồi mở lại giữ hệ Oxy, ghi chú và phiên bản', async ({ page }) => {
  const [o, p] = await addPoints(page, [[0, 0], [2, 1]]);
  await gx(page, `(uiState.oxy = { originId: '${o}', dirId: '${p}', dirKind: 'point', unitMode: 'dir' }, uiState.showAxes = true,
    canvasAnnotations.texts.push({ id: 't1', x: 10, y: 10, mode: 'plain', text: 'ghi chú' }), 0)`);
  const payload = await gx(page, 'JSON.parse(JSON.stringify(buildCurrentProjectPayload()))');
  expect(payload.appVersion).toMatch(/^\d+\./);
  await gx(page, '(uiState.oxy = null, canvasAnnotations.texts = [], 0)');
  await page.evaluate((p) => window.__gx.hydrateWorkspaceFromProject(p), payload);
  expect(await gx(page, 'uiState.oxy.originId')).toBe(o);
  expect(await gx(page, 'canvasAnnotations.texts[0].text')).toBe('ghi chú');
});

test('toạ độ theo hệ Oxy tự chọn (O = A, Ox hướng B)', async ({ page }) => {
  const [a, b, c] = await addPoints(page, [[-2, -1], [1, -5], [-3, 2]]);
  await gx(page, `(uiState.oxy = { originId: '${a}', dirId: '${b}', dirKind: 'point', unitMode: 'dir' }, uiState.showAxes = true, 0)`);
  const show = async (id) => {
    await gx(page, `(closeStylePopover(), openStylePopover(engine.nodes.get('${id}'), 700, 300))`);
    await page.waitForTimeout(60);
    return page.locator('#popCoords').innerText();
  };
  expect(await show(b)).toContain('(1; 0)');
  expect(await show(c)).toContain('(−0.6; 0.2)');
});

test('file dự án chứa mã HTML trong nhãn/màu không chạy được mã', async ({ page }) => {
  const payload = await gx(page, 'JSON.parse(JSON.stringify(buildCurrentProjectPayload()))');
  payload.scene = { nextId: 3, labelCounters: { point: 1 }, data: [
    { id: 'n1', label: '<img src=x onerror="window.__pwned=1">', type: 'free_point', deps: [], params: { x: 0, y: 0 }, style: { color: '"><script>window.__pwned=2</script>', visible: true } },
    { id: 'n2', label: 'B', type: 'inversion_expr', deps: [], params: { centerId: 'n1', exprRaw: '<b onmouseover=x>' }, style: { visible: true } },
  ] };
  await page.evaluate((p) => window.__gx.hydrateWorkspaceFromProject(p), payload);
  await page.evaluate(() => document.getElementById('drawer').classList.remove('hidden'));
  await gx(page, 'syncUI()');
  await page.waitForTimeout(100);
  expect(await page.evaluate(() => window.__pwned)).toBeUndefined();
  expect(await gx(page, "engine.nodes.get('n1').label")).not.toContain('<');
  expect(await page.locator('#objList img, #objList script, #objList b').count()).toBe(0);
});

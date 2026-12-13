import { test, expect } from '@playwright/test';
import { openApp, gx, addPoints, expectNoPageErrors } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

for (const [type, kind] of [['mixtilinear_ex', 'circle'], ['apollonius', 'circle'], ['feuerbach', 'point']]) {
  test(`công cụ ${type} dựng được và cập nhật khi kéo điểm`, async ({ page }) => {
    const [a, b, c] = await addPoints(page, [[0, 0], [4, 0], [1, 3]]);
    const id = await gx(page, `engine.addNode({ type: '${type}', deps: ['${a}', '${b}', '${c}'] }).id`);
    expect(await gx(page, `engine.nodes.get('${id}').result.value.kind`)).toBe(kind);
    await gx(page, `(engine.updateFreePoint('${c}', 1.2, 3.4), 0)`);
    expect(await gx(page, `engine.nodes.get('${id}').result.defined`)).toBe(true);
  });
}

test('Feuerbach của tam giác đều: không xác định, không NaN', async ({ page }) => {
  const [a, b, c] = await addPoints(page, [[0, 0], [2, 0], [1, Math.sqrt(3)]]);
  const r = await gx(page, `JSON.stringify(engine.addNode({ type: 'feuerbach', deps: ['${a}', '${b}', '${c}'] }).result)`);
  expect(r).not.toContain('NaN');
  expect(JSON.parse(r).defined).toBe(false);
});

test('Apollonius khi AB = AC suy biến thành trung trực BC', async ({ page }) => {
  const [a, b, c] = await addPoints(page, [[0, 3], [-2, 0], [2, 0]]);
  const kind = await gx(page, `engine.addNode({ type: 'apollonius', deps: ['${a}', '${b}', '${c}'] }).result.value.kind`);
  expect(kind).toBe('line');
});

test('xuất TikZ và Asymptote có nội dung, không NaN', async ({ page }) => {
  const [a, b, c] = await addPoints(page, [[0, 0], [4, 0], [1, 3]]);
  await gx(page, `(['mixtilinear_ex','apollonius','feuerbach','circumcircle'].forEach((t) => engine.addNode({ type: t, deps: ['${a}', '${b}', '${c}'] })), 0)`);
  await page.evaluate(() => document.getElementById('btnExportTikz').click());
  const tikz = await page.locator('#tikzCodeArea').inputValue();
  expect(tikz.length).toBeGreaterThan(100);
  expect(tikz).not.toContain('NaN');
  await gx(page, 'closeModal()');
  await page.evaluate(() => document.getElementById('btnExportAsy').click());
  const asy = await page.evaluate(() => [...document.querySelectorAll('#modalBackdrop textarea')].map((t) => t.value).join(''));
  expect(asy.length).toBeGreaterThan(100);
  expect(asy).not.toContain('NaN');
  expectNoPageErrors(page);
});

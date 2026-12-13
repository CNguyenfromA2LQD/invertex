// Độ tương phản chữ trong Cài đặt và các hộp thoại, ở cả chế độ Sáng và Tối.
import { test, expect } from '@playwright/test';
import { openApp } from './helpers.js';

const audit = (root) => {
  const parse = (c) => { const m = c.match(/rgba?\(([^)]+)\)/); if (!m) return [0, 0, 0, 0]; const a = m[1].split(',').map(parseFloat); return [a[0], a[1], a[2], a.length > 3 ? a[3] : 1]; };
  const over = (f, b) => { const a = f[3]; return [f[0] * a + b[0] * (1 - a), f[1] * a + b[1] * (1 - a), f[2] * a + b[2] * (1 - a), 1]; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  const bgOf = (el) => { const chain = []; for (let e = el; e; e = e.parentElement) chain.push(parse(getComputedStyle(e).backgroundColor)); let base = [255, 255, 255, 1]; for (let i = chain.length - 1; i >= 0; i--) if (chain[i][3] > 0) base = over(chain[i], base); return base; };
  const bad = [];
  const r = document.querySelector(root);
  if (!r) return bad;
  for (const el of [r, ...r.querySelectorAll('*')]) {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;
    const rect = el.getBoundingClientRect(); if (rect.width < 2 || rect.height < 2) continue;
    let txt = ''; for (const n of el.childNodes) if (n.nodeType === 3) txt += n.textContent.trim();
    if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) && !['checkbox', 'radio', 'range', 'color'].includes(el.type)) txt = el.value || el.placeholder || 'x';
    if (!txt) continue;
    const bg = bgOf(el); const fg = over(parse(cs.color), bg);
    const L1 = lum(fg), L2 = lum(bg); const cr = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    if (cr < 3) bad.push(`${el.tagName}#${el.id}.${el.className} "${txt.slice(0, 20)}" ${cr.toFixed(2)}`);
  }
  return bad;
};

for (const theme of ['light', 'dark']) {
  test(`tương phản chữ đủ đọc — ${theme}`, async ({ page }) => {
    await openApp(page);
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; }, theme);
    await page.click('#btnSettingsMenu');
    expect(await page.evaluate(audit, '#settingsPopover')).toEqual([]);
    for (const id of ['btnCustomizeTools', 'btnThemeMod', 'btnShortcutSettings', 'btnBackupSettings']) {
      await page.evaluate((i) => { document.getElementById('settingsPopover').classList.remove('open'); document.getElementById(i).click(); }, id);
      await page.waitForTimeout(150);
      expect(await page.evaluate(audit, '#modalBackdrop'), id).toEqual([]);
      await page.evaluate(() => document.getElementById('btnCloseModal')?.click());
    }
  });
}

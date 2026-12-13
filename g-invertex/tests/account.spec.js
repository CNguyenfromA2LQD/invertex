import { test, expect } from '@playwright/test';
import { openApp, gx } from './helpers.js';

test.beforeEach(async ({ page }) => { await openApp(page); });

const badge = (page) => page.evaluate(() => { const b = document.getElementById('userRoleBadge'); return b.style.display === 'none' ? '' : b.textContent; });
const login = (page, email, verified = true) => gx(page, `(authState.accessToken = 't', authState.user = { email: '${email}' }, authState.emailVerified = ${verified}, updateRoleBadgeUI(), 0)`);

test('ADMIN chỉ hiện cho Owner đã xác minh email', async ({ page }) => {
  expect(await badge(page)).toBe('');
  await login(page, 'someone@gmail.com');
  expect(await badge(page)).toBe('');
  await page.evaluate(() => localStorage.setItem('ginvertex_role_badge', 'admin'));
  await gx(page, 'updateRoleBadgeUI()');
  expect(await badge(page)).toBe('');
  const owner = await gx(page, 'OWNER_EMAIL');
  await login(page, owner, false);
  expect(await badge(page)).toBe('');
  await login(page, owner, true);
  expect(await badge(page)).toBe('ADMIN');
});

test('PRO bật/tắt hiển thị huy hiệu của mình', async ({ page }) => {
  await gx(page, "rolesRegistry.pro.add('pro@x.com')");
  await login(page, 'pro@x.com');
  expect(await badge(page)).toBe('PRO');
  await gx(page, '(setShowProBadgePref(false), updateRoleBadgeUI(), 0)');
  expect(await badge(page)).toBe('');
});

test('gói sao lưu tạo và kiểm tra được', async ({ page }) => {
  const r = await page.evaluate(async () => { const g = window.__gx; const b = await g.buildBackupBundle(); return [g.validateBackupBundle(b), g.validateBackupBundle({ format: 'x' })]; });
  expect(r).toEqual([true, false]);
});

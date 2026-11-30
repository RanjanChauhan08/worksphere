import { test, expect } from '@playwright/test';
import { login, loginAndWait, USERS } from './helpers';

test('anonymous users are redirected to login', async ({ page }) => {
  await page.goto('/manager');
  await expect(page).toHaveURL(/\/login$/);
});

const ROLES = [
  { email: USERS.admin, home: '/admin', heading: 'Organizations' },
  { email: USERS.owner, home: '/owner', heading: 'Organization overview' },
  { email: USERS.pm, home: '/manager', heading: 'Project overview' },
  { email: USERS.member, home: '/member', heading: 'My work' },
  { email: USERS.auditor, home: '/auditor', heading: 'Audit log' },
];

for (const { email, home, heading } of ROLES) {
  test(`${email} lands on ${home} with its own layout`, async ({ page }) => {
    await login(page, email);
    await expect(page).toHaveURL(new RegExp(`${home}$`));
    await expect(page.getByRole('heading', { level: 1, name: heading })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Main' })).toBeVisible();
  });
}

test('a member cannot open the admin area', async ({ page }) => {
  await loginAndWait(page, USERS.member, /\/member$/);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/forbidden$/);
  await expect(page.getByRole('heading', { name: 'Access denied' })).toBeVisible();
});

test('wrong credentials show a safe error', async ({ page }) => {
  await login(page, USERS.pm, 'wrong-password');
  await expect(page.getByRole('alert').filter({ hasText: 'Email or password is incorrect.' })).toBeVisible();
});

test('sign out ends the session', async ({ page }) => {
  await loginAndWait(page, USERS.pm, /\/manager$/);
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto('/manager');
  await expect(page).toHaveURL(/\/login$/);
});

test('skip link is the first keyboard stop', async ({ page }) => {
  await loginAndWait(page, USERS.member, /\/member$/);
  await page.goto('/member'); // a fresh page load, so focus starts at the top of the document
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to main content' })).toBeFocused();
});

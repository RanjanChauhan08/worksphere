import { expect, type Page } from '@playwright/test';

export const PASSWORD = 'Password123!';
export const USERS = {
  admin: 'admin@worksphere.test',
  owner: 'owner@acme.test',
  pm: 'pm@acme.test',
  member: 'member@acme.test',
  auditor: 'auditor@acme.test',
};

export async function login(page: Page, email: string, password = PASSWORD) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(password);
  await page.getByRole('button', { name: /sign in/i }).click();
}

export async function loginAndWait(page: Page, email: string, home: RegExp) {
  await login(page, email);
  await expect(page).toHaveURL(home);
}

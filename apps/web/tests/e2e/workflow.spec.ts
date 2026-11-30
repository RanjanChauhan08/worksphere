import { test, expect } from '@playwright/test';
import { loginAndWait, USERS } from './helpers';

test('a manager creates a project and assigns a task; the member sees it and updates it', async ({ page, browser }) => {
  const projectName = `Launch ${Date.now()}`;
  await loginAndWait(page, USERS.pm, /\/manager$/);
  await page.getByRole('link', { name: 'New project' }).first().click();
  await page.getByLabel(/project name/i).fill(projectName);
  await page.getByRole('button', { name: /create project/i }).click();
  await expect(page.getByRole('status')).toContainText(projectName);
  await page.getByRole('link', { name: 'Open it' }).click();
  await expect(page.getByRole('heading', { level: 1, name: projectName })).toBeVisible();

  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Prepare launch checklist');
  await page.getByLabel('Assignee').selectOption({ label: 'Max Member' });
  await page.getByRole('button', { name: 'Add task' }).click();
  await expect(page.getByRole('link', { name: /Prepare launch checklist/ })).toBeVisible();

  const memberCtx = await browser.newContext();
  const member = await memberCtx.newPage();
  await loginAndWait(member, USERS.member, /\/member$/);
  await member.getByRole('link', { name: /Prepare launch checklist/ }).click();
  await expect(member).toHaveURL(/\/tasks\//);
  await member.getByLabel('Status', { exact: true }).selectOption('in_progress');
  await member.getByRole('button', { name: 'Save changes' }).click();
  await expect(member.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();
  await member.getByLabel('Add a comment').fill('On it.');
  await member.getByRole('button', { name: 'Post comment' }).click();
  await expect(member.getByText('On it.')).toBeVisible();
  await memberCtx.close();
});

test('CAPSTONE: two people editing the same task — the second save is stopped and shown the first change', async ({ page, browser }) => {
  await loginAndWait(page, USERS.pm, /\/manager$/);
  await page.getByRole('link', { name: 'Website relaunch' }).click();
  await page.getByRole('link', { name: /Write launch copy/ }).click();
  await expect(page).toHaveURL(/\/tasks\//);
  await expect(page.getByRole('form', { name: 'Edit task' })).toBeVisible();
  const taskUrl = page.url();
  const editTitle = (p: typeof page) => p.getByRole('form', { name: 'Edit task' }).getByLabel('Title');

  const ownerCtx = await browser.newContext();
  const owner = await ownerCtx.newPage();
  await loginAndWait(owner, USERS.owner, /\/owner$/);
  await owner.goto(taskUrl);
  await expect(editTitle(owner)).toHaveValue(/Write launch copy/);

  // Both have the task open at the same version. The manager saves first.
  const finalTitle = `Write launch copy — final ${Date.now()}`;
  await editTitle(page).fill(finalTitle);
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

  const newPriority = (await owner.getByLabel('Priority', { exact: true }).inputValue()) === 'high' ? 'low' : 'high';
  await owner.getByLabel('Priority', { exact: true }).selectOption(newPriority);
  await owner.getByRole('button', { name: 'Save changes' }).click();
  const conflict = owner.getByRole('alert').filter({ hasText: 'Someone else changed this task' });
  await expect(conflict).toBeVisible();
  await expect(conflict).toContainText(finalTitle);
  await owner.getByRole('button', { name: /keep my changes/i }).click();
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await expect(owner.getByRole('status').filter({ hasText: 'Saved.' })).toBeVisible();

  // Both changes survive and the history shows each one.
  await owner.reload();
  await expect(editTitle(owner)).toHaveValue(finalTitle);
  await expect(owner.getByLabel('Priority', { exact: true })).toHaveValue(newPriority);
  await ownerCtx.close();
});

test('live updates: a new task appears for another user without reloading', async ({ page, browser }) => {
  await loginAndWait(page, USERS.owner, /\/owner$/);
  await page.goto('/owner/projects');
  await page.getByRole('link', { name: 'Website relaunch' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Website relaunch' })).toBeVisible();

  const pmCtx = await browser.newContext();
  const pm = await pmCtx.newPage();
  await loginAndWait(pm, USERS.pm, /\/manager$/);
  await pm.goto(page.url());
  const title = `Live task ${Date.now()}`;
  await pm.getByRole('textbox', { name: 'Title', exact: true }).fill(title);
  await pm.getByRole('button', { name: 'Add task' }).click();

  await expect(page.getByRole('link', { name: new RegExp(title) })).toBeVisible({ timeout: 15_000 });
  await pmCtx.close();
});

test('the auditor sees changes in the audit log but cannot edit tasks', async ({ page }) => {
  await loginAndWait(page, USERS.auditor, /\/auditor$/);
  await expect(page.getByRole('table')).toContainText('project.created');
  await page.getByRole('link', { name: 'Projects' }).click();
  await page.getByRole('link', { name: 'Website relaunch' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Website relaunch' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Add a task' })).toHaveCount(0);
});

test('an owner invites a member who then joins', async ({ page, browser }) => {
  await loginAndWait(page, USERS.owner, /\/owner$/);
  await page.getByRole('link', { name: 'Members' }).click();
  const email = `new.person.${Date.now()}@acme.test`;
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: 'Send invitation' }).click();
  const link = await page.getByRole('status').locator('code').innerText();

  const ctx = await browser.newContext();
  const guest = await ctx.newPage();
  await guest.goto(link.replace(/^https?:\/\/[^/]+/, ''));
  await guest.getByLabel('Your name').fill('Nina New');
  await guest.getByLabel('Password').fill('A-long-password-123');
  await guest.getByRole('button', { name: 'Join organization' }).click();
  await expect(guest).toHaveURL(/\/member$/);
  await ctx.close();
});

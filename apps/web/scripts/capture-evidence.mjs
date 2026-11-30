/**
 * Captures screenshots of every role's main screens and a narrated demo video, for the submission.
 * Needs the full stack running (see README). Usage:
 *   WEB_URL=http://localhost:3000 API_URL=http://localhost:4000 node scripts/capture-evidence.mjs
 * Set BROWSER_CHANNEL=chrome to use an installed Chrome instead of Playwright's Chromium.
 * Set ONLY=screenshots or ONLY=video to run one part.
 */
import { chromium, devices } from '@playwright/test';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';

const WEB = process.env.WEB_URL ?? 'http://localhost:3000';
const API = process.env.API_URL ?? 'http://localhost:4000';
const OUT = path.resolve(process.env.OUT_DIR ?? '../../evidence');
const PASSWORD = 'Password123!';
const shots = path.join(OUT, 'screenshots');
await mkdir(shots, { recursive: true });
await mkdir(path.join(OUT, 'demo'), { recursive: true });

const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL || undefined });
const desktop = { viewport: { width: 1440, height: 900 }, baseURL: WEB };

async function login(page, email) {
  await page.goto('/login');
  await page.getByLabel(/email/i).fill(email);
  await page.getByLabel(/password/i).fill(PASSWORD);
  await page.getByRole('button', { name: /sign in/i }).click();
  await page.waitForURL((u) => !u.pathname.startsWith('/login'));
  await page.getByRole('heading', { level: 1 }).waitFor();
}
const shot = async (page, name) => {
  await page.waitForLoadState('networkidle').catch(() => undefined);
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(shots, `${name}.png`), fullPage: true });
  console.log('screenshot', name);
};

// ---------- screenshots ----------
const ONLY = process.env.ONLY; // 'screenshots' or 'video' to run one part
if (ONLY !== 'video') {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await page.goto('/login');
  await shot(page, '01-login');
  await login(page, 'admin@worksphere.test');
  await shot(page, '02-admin-organizations');
  await page.getByRole('link', { name: 'Failed jobs' }).click();
  await page.getByRole('heading', { level: 1, name: 'Failed jobs' }).waitFor();
  await shot(page, '03-admin-failed-jobs');
  await ctx.close();
}
if (ONLY !== 'video') {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await login(page, 'owner@acme.test');
  await page
    .getByText(/open ·/)
    .first()
    .waitFor({ timeout: 10_000 })
    .catch(() => undefined);
  await shot(page, '04-owner-overview-workload-and-activity');
  await page.getByRole('link', { name: 'Members' }).click();
  await page.getByRole('heading', { level: 1, name: 'Members' }).waitFor();
  await shot(page, '05-owner-members-and-invitations');
  await page.getByRole('link', { name: 'Teams' }).click();
  await page.getByRole('heading', { level: 1, name: 'Teams' }).waitFor();
  await shot(page, '06-owner-teams');
  await ctx.close();
}
let taskUrl = '';
if (ONLY !== 'video') {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await login(page, 'pm@acme.test');
  await shot(page, '07-manager-overview');
  await page.getByRole('link', { name: 'New project' }).first().click();
  await page.getByLabel(/project name/i).fill('x');
  await page.getByRole('button', { name: /create project/i }).click();
  await shot(page, '08-manager-new-project-validation');
  await page.getByLabel(/project name/i).fill('Customer portal');
  await page.getByLabel('Description').fill('Self-service portal for Acme customers.');
  await page.getByLabel('Priority').selectOption('high');
  await page.getByRole('button', { name: /create project/i }).click();
  await page.getByRole('status').waitFor();
  await shot(page, '09-manager-project-created');
  await page.goto('/manager');
  await page.getByRole('link', { name: 'Website relaunch' }).click();
  await page.getByRole('heading', { level: 1, name: 'Website relaunch' }).waitFor();
  await page
    .getByText(/% complete/)
    .waitFor({ timeout: 10_000 })
    .catch(() => undefined);
  await shot(page, '10-project-detail-with-health-from-analytics');
  await page.getByRole('link', { name: /Accessibility review/ }).click();
  await page.getByRole('form', { name: 'Edit task' }).waitFor();
  taskUrl = page.url();
  await page.getByLabel('Add a comment').fill('Checked keyboard navigation and contrast. Two small issues left.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await page.getByText('Checked keyboard navigation').waitFor();
  await shot(page, '11-task-detail-comments-files-history');

  // Capstone: a second person edits the same task at the same time.
  const other = await browser.newContext(desktop);
  const owner = await other.newPage();
  await login(owner, 'owner@acme.test');
  await owner.goto(taskUrl);
  await owner.getByRole('form', { name: 'Edit task' }).waitFor();
  await page.getByRole('form', { name: 'Edit task' }).getByLabel('Title').fill('Accessibility review (WCAG 2.2 AA)');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
  await owner.getByLabel('Priority', { exact: true }).selectOption('low');
  await owner.getByRole('button', { name: 'Save changes' }).click();
  await owner.getByRole('alert').filter({ hasText: 'Someone else changed this task' }).waitFor();
  await shot(owner, '12-capstone-version-conflict-shown-to-second-editor');
  await other.close();
  await ctx.close();
}
if (ONLY !== 'video') {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await login(page, 'member@acme.test');
  await shot(page, '13-member-my-tasks');
  await page.goto('/notifications');
  await page.getByRole('heading', { level: 1, name: 'Notifications' }).waitFor();
  await shot(page, '14-member-notifications');
  await page.goto('/admin');
  await page.getByRole('heading', { name: 'Access denied' }).waitFor();
  await shot(page, '15-member-blocked-from-admin');
  await ctx.close();
}
if (ONLY !== 'video') {
  const ctx = await browser.newContext(desktop);
  const page = await ctx.newPage();
  await login(page, 'auditor@acme.test');
  await shot(page, '16-auditor-audit-log');
  await ctx.close();
}
if (ONLY !== 'video') {
  const ctx = await browser.newContext({ ...devices['Pixel 7'], baseURL: WEB });
  const page = await ctx.newPage();
  await login(page, 'member@acme.test');
  await shot(page, '17-mobile-member-my-tasks');
  await ctx.close();
}
if (ONLY !== 'video') {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(`${API}/api/docs/`);
  await page.locator('.swagger-ui .opblock').first().waitFor();
  await shot(page, '18-api-swagger-ui');
  await ctx.close();
}

// ---------- demo video ----------
if (ONLY !== 'screenshots') {
  const ctx = await browser.newContext({ ...desktop, recordVideo: { dir: path.join(OUT, 'demo'), size: { width: 1440, height: 900 } } });
  const page = await ctx.newPage();
  const pause = (ms = 900) => page.waitForTimeout(ms);
  const caption = async (text) => {
    await page.evaluate((t) => {
      let el = document.getElementById('demo-caption');
      if (!el) {
        el = document.createElement('div');
        el.id = 'demo-caption';
        el.style.cssText =
          'position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:9999;background:#111827;color:#fff;padding:10px 18px;border-radius:8px;font:600 18px system-ui;box-shadow:0 4px 16px rgba(0,0,0,.3)';
        document.body.appendChild(el);
      }
      el.textContent = t;
    }, text);
    await pause(1600);
  };
  const signIn = async (email, label) => {
    await page.goto('/login');
    await caption(`Sign in as ${label}`);
    await page.getByLabel(/email/i).fill(email);
    await page.getByLabel(/password/i).fill(PASSWORD);
    await page.getByRole('button', { name: /sign in/i }).click();
    await page.waitForURL((u) => !u.pathname.startsWith('/login'));
    await page.getByRole('heading', { level: 1 }).waitFor();
    await caption(`${label}: own layout and navigation`);
  };
  const signOut = async () => {
    await page.getByRole('button', { name: 'Sign out' }).click();
    await page.waitForURL(/\/login/);
  };

  await signIn('admin@worksphere.test', 'Platform administrator');
  await signOut();
  await signIn('owner@acme.test', 'Organization owner');
  await caption('Workload is computed by the FastAPI analytics service');
  await signOut();

  await signIn('pm@acme.test', 'Project manager');
  await page.getByRole('link', { name: 'New project' }).first().click();
  await caption('Create a project: validated in the browser and again by the API');
  await page.getByLabel(/project name/i).fill('Partner onboarding');
  await page.getByLabel('Priority').selectOption('high');
  await pause(500);
  await page.getByRole('button', { name: /create project/i }).click();
  await page.getByRole('status').waitFor();
  await pause();
  await page.getByRole('link', { name: 'Open it' }).click();
  await page.getByRole('heading', { level: 1, name: 'Partner onboarding' }).waitFor();
  await caption('Add a task and assign it to a team member');
  await page.getByRole('textbox', { name: 'Title', exact: true }).fill('Prepare welcome pack');
  await page.getByLabel('Assignee').selectOption({ label: 'Max Member' });
  await page.getByRole('button', { name: 'Add task' }).click();
  await page.getByRole('link', { name: /Prepare welcome pack/ }).waitFor();
  await pause();
  await signOut();

  await signIn('member@acme.test', 'Team member');
  await caption('The assignment arrived as a notification (background job)');
  await page
    .getByRole('link', { name: /Prepare welcome pack/ })
    .first()
    .click();
  await page.getByRole('form', { name: 'Edit task' }).waitFor();
  await caption('Move the task forward; the server enforces the state machine');
  await page.getByLabel('Status', { exact: true }).selectOption('in_progress');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByRole('status').filter({ hasText: 'Saved.' }).waitFor();
  await page.getByLabel('Add a comment').fill('Started on this today.');
  await page.getByRole('button', { name: 'Post comment' }).click();
  await page.getByText('Started on this today.').waitFor();
  await pause();
  await caption('A member tries to open the admin area…');
  await page.goto('/admin');
  await page.getByRole('heading', { name: 'Access denied' }).waitFor();
  await caption('…and is blocked on the server');
  await page.goto('/member');
  await page.getByRole('heading', { level: 1 }).waitFor();
  await signOut();

  await signIn('auditor@acme.test', 'Auditor');
  await caption('Every change is in the append-only audit log');
  await pause(1500);
  await signOut();
  await caption('Signed out: the session is revoked in the API');
  await page.goto('/manager');
  await page.waitForURL(/\/login/);
  await caption('Protected pages now redirect to sign-in');
  const video = page.video();
  await ctx.close();
  console.log('video', await video.path());
}

await browser.close();

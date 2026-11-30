import { defineConfig, devices } from '@playwright/test';

const WEB_PORT = 3100;
const API_PORT = 4100;
const SECRET = process.env.E2E_JWT_SECRET ?? 'e2e-access-secret-that-is-at-least-32-characters';

/**
 * End-to-end tests run the real stack: Next.js → Express API + worker → PostgreSQL + Redis.
 * Postgres and Redis must be running (docker compose up -d db redis). The database named in
 * E2E_DATABASE_URL is wiped and re-seeded at the start of every run.
 */
export default defineConfig({
  testDir: './tests/e2e',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 2 : 0,
  reporter: [['list'], ['html', { open: 'never' }]],
  use: { baseURL: `http://localhost:${WEB_PORT}`, trace: 'retain-on-failure', screenshot: 'only-on-failure' },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'mobile', use: { ...devices['Pixel 7'] }, testMatch: /smoke\.spec\.ts/ },
  ],
  webServer: [
    {
      command: 'npm --prefix ../api run build && node ../api/scripts/e2e-stack.mjs',
      url: `http://localhost:${API_PORT}/ready`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        NODE_ENV: 'test',
        PORT: String(API_PORT),
        DATABASE_URL: process.env.E2E_DATABASE_URL ?? 'postgres://worksphere:worksphere@localhost:5432/worksphere_e2e',
        REDIS_URL: process.env.E2E_REDIS_URL ?? 'redis://localhost:6379/14',
        JWT_ACCESS_SECRET: SECRET,
        SERVICE_TOKEN_SECRET: 'e2e-service-secret-that-is-at-least-32-characters',
        GITHUB_WEBHOOK_SECRET: 'e2e-github-webhook-secret',
        ANALYTICS_URL: process.env.E2E_ANALYTICS_URL ?? 'http://localhost:8000',
        LOGIN_RATE_LIMIT: '1000',
        LOG_LEVEL: 'warn',
      },
    },
    {
      command: `npm run build && npm run start -- -p ${WEB_PORT}`,
      url: `http://localhost:${WEB_PORT}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 240_000,
      env: { API_URL: `http://localhost:${API_PORT}`, JWT_ACCESS_SECRET: SECRET },
    },
  ],
});

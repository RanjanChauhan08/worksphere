// Test configuration. Uses a separate database and Redis DB so tests never touch development data.
export const TEST_ENV = {
  NODE_ENV: 'test',
  DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://postgres@localhost:5432/worksphere_test',
  REDIS_URL: process.env.TEST_REDIS_URL ?? 'redis://localhost:6379/15',
  JWT_ACCESS_SECRET: 'test-access-secret-that-is-at-least-32-characters',
  SERVICE_TOKEN_SECRET: 'test-service-secret-that-is-at-least-32-characters',
  GITHUB_WEBHOOK_SECRET: 'test-github-webhook-secret',
  ANALYTICS_URL: 'http://127.0.0.1:59999',
  ATTACHMENTS_DIR: './storage/test-attachments',
  LOG_LEVEL: 'silent',
};

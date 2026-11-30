import { TEST_ENV } from './env.js';

/** Rebuilds the test database from the migrations once per run, then loads the demo seed. */
export default async function globalSetup() {
  Object.assign(process.env, TEST_ENV);
  const { pool } = await import('../src/db/pool.js');
  const { migrate } = await import('../src/db/migrate.js');
  const { seed } = await import('../src/db/seed.js');
  const client = await pool.connect();
  try {
    await client.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await migrate(client);
  } finally {
    client.release();
  }
  await seed();
  await pool.end();
}

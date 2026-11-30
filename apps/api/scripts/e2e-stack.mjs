/**
 * Starts a fresh API + worker for end-to-end tests (works on Windows, macOS and Linux).
 * Resets the database first so every run starts from the same demo data.
 */
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const run = (file) => spawn(process.execPath, [path.join(root, 'dist', file)], { cwd: root, stdio: 'inherit', env: process.env });

const reset = spawnSync(process.execPath, [path.join(root, 'dist', 'db', 'reset-cli.js')], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});
if (reset.status !== 0) process.exit(reset.status ?? 1);

const children = [run('worker.js'), run('server.js')];
const stop = () => children.forEach((c) => c.kill('SIGTERM'));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
for (const c of children)
  c.on('exit', (code) => {
    if (code) {
      stop();
      process.exit(code);
    }
  });

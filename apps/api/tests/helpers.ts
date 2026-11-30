import request from 'supertest';
import { createApp } from '../src/app.js';
import { pool } from '../src/db/pool.js';

export const app = createApp();
export const api = () => request(app);
export const PASSWORD = 'Password123!';

const tokens = new Map<string, string>();

/** Logs in once per email per test file and reuses the access token. */
export async function tokenFor(email: string): Promise<string> {
  const cached = tokens.get(email);
  if (cached) return cached;
  const res = await api().post('/api/v1/auth/login').send({ email, password: PASSWORD });
  if (res.status !== 200) throw new Error(`login failed for ${email}: ${res.status} ${JSON.stringify(res.body)}`);
  tokens.set(email, res.body.data.accessToken);
  return res.body.data.accessToken;
}

export const bearer = async (email: string) => ({ Authorization: `Bearer ${await tokenFor(email)}` });

export async function orgId(slug: 'acme' | 'globex') {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM organizations WHERE slug = $1', [slug]);
  return rows[0]!.id;
}

export async function userId(email: string) {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM users WHERE email = $1', [email]);
  return rows[0]!.id;
}

export async function projectId(org: string, name = 'Website relaunch') {
  const { rows } = await pool.query<{ id: string }>('SELECT id FROM projects WHERE org_id = $1 AND name = $2', [org, name]);
  return rows[0]!.id;
}

export const unique = (prefix: string) => `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export const OWNER = 'owner@acme.test';
export const PM = 'pm@acme.test';
export const MEMBER = 'member@acme.test';
export const AUDITOR = 'auditor@acme.test';
export const ADMIN = 'admin@worksphere.test';
export const GLOBEX_OWNER = 'owner@globex.test';

import { jwtVerify } from 'jose';
import { isRole, type Role } from './roles';

/** Edge-safe: used by middleware, route handlers and server components. */
export const ACCESS_COOKIE = 'ws_at';
export const REFRESH_COOKIE = 'ws_rt';
export const REFRESH_MAX_AGE = 60 * 60 * 24 * 7;

export interface Membership {
  orgId: string;
  orgName: string;
  role: string;
}

export interface Session {
  userId: string;
  sessionId: string;
  name: string;
  email: string;
  isPlatformAdmin: boolean;
  memberships: Membership[];
  /** The role and organization the UI is showing. */
  role: Role;
  orgId: string | null;
  orgName: string | null;
  expiresAt: number;
}

function getSecret(): Uint8Array {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret || secret.length < 32) throw new Error('JWT_ACCESS_SECRET must be set and at least 32 characters long');
  return new TextEncoder().encode(secret);
}

/**
 * Verifies the API's access token with the shared secret. The web app uses the result only to choose
 * layouts and hide links; the API re-checks the role in the database for every request.
 */
export async function verifyAccessToken(token: string | undefined): Promise<Session | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, getSecret(), { algorithms: ['HS256'], issuer: 'worksphere-api', audience: 'worksphere' });
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || typeof payload.email !== 'string') return null;
    const memberships = Array.isArray(payload.orgs) ? (payload.orgs as Membership[]) : [];
    const isPlatformAdmin = payload.pa === true;
    const active = memberships[0];
    const role: Role | null = isPlatformAdmin ? 'platform_admin' : isRole(active?.role) ? active.role : null;
    if (!role) return null; // signed in but not a member of any organization yet
    return {
      userId: payload.sub,
      sessionId: payload.sid,
      name: String(payload.name ?? ''),
      email: payload.email,
      isPlatformAdmin,
      memberships,
      role,
      orgId: isPlatformAdmin ? null : (active?.orgId ?? null),
      orgName: isPlatformAdmin ? null : (active?.orgName ?? null),
      expiresAt: (payload.exp ?? 0) * 1000,
    };
  } catch {
    return null;
  }
}

export const cookieOptions = (maxAge: number) => ({
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
  maxAge,
});

/** Only same-site relative paths are accepted as a post-login or post-refresh destination. */
export function safeNext(next: string | null | undefined, fallback = '/'): string {
  if (!next || !next.startsWith('/') || next.startsWith('//') || next.includes('\\')) return fallback;
  return next;
}

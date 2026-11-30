import type { RequestHandler } from 'express';
import { pool } from '../db/pool.js';
import { forbidden, notFound, unauthenticated } from '../lib/errors.js';
import { can, type OrgRole, type Permission } from '../lib/permissions.js';
import { verifyAccessToken } from '../modules/auth/tokens.js';

/** Verifies the Bearer access token and that its session has not been revoked. */
export const authenticate: RequestHandler = async (req, _res, next) => {
  const header = req.header('authorization');
  const token = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
  if (!token) return next(unauthenticated());
  const claims = await verifyAccessToken(token);
  if (!claims) return next(unauthenticated('Your session has expired. Please sign in again.', 'TOKEN_INVALID'));

  // One indexed lookup per request makes logout and revocation take effect immediately.
  const { rows } = await pool.query<{ revoked_at: Date | null; disabled_at: Date | null }>(
    `SELECT s.revoked_at, u.disabled_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.id = $1 AND s.user_id = $2`,
    [claims.sessionId, claims.userId],
  );
  const row = rows[0];
  if (!row || row.revoked_at || row.disabled_at)
    return next(unauthenticated('Your session has ended. Please sign in again.', 'SESSION_REVOKED'));

  req.auth = {
    userId: claims.userId,
    sessionId: claims.sessionId,
    email: claims.email,
    name: claims.name,
    isPlatformAdmin: claims.isPlatformAdmin,
  };
  next();
};

export const requirePlatformAdmin: RequestHandler = (req, _res, next) => {
  if (!req.auth?.isPlatformAdmin) return next(forbidden());
  next();
};

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Tenant check: the caller must be a member of :orgId. The role is read from the database on every
 * request, so a removed or demoted member loses access at once. Non-members get 404, not 403, so
 * the API does not reveal which organizations exist.
 */
export function requireOrg(permission: Permission = 'org:read'): RequestHandler {
  return async (req, _res, next) => {
    const orgId = String(req.params.orgId ?? '');
    if (!req.auth) return next(unauthenticated());
    if (!orgId || !UUID.test(orgId)) return next(notFound('Organization'));
    const { rows } = await pool.query<{ role: OrgRole }>('SELECT role FROM memberships WHERE org_id = $1 AND user_id = $2', [
      orgId,
      req.auth.userId,
    ]);
    const role = rows[0]?.role;
    if (!role) return next(notFound('Organization'));
    if (!can(role, permission)) return next(forbidden());
    req.org = { id: orgId, role };
    next();
  };
}

export function requirePermission(permission: Permission): RequestHandler {
  return (req, _res, next) => {
    if (!req.org || !can(req.org.role, permission)) return next(forbidden());
    next();
  };
}

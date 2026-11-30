import type { Request } from 'express';
import type { OrgRole } from './permissions.js';
import type { AuditContext } from './audit.js';

/** Who is acting, in which tenant. Services receive this instead of the raw request. */
export interface OrgContext extends AuditContext {
  actorId: string;
  orgId: string;
  role: OrgRole;
}

export function orgContext(req: Request): OrgContext {
  return { actorId: req.auth!.userId, orgId: req.org!.id, role: req.org!.role, requestId: req.requestId, ip: req.ip ?? undefined };
}

export function auditContext(req: Request): AuditContext {
  return { actorId: req.auth?.userId ?? null, requestId: req.requestId, ip: req.ip ?? undefined };
}

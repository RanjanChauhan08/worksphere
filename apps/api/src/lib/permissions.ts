export const ORG_ROLES = ['org_owner', 'project_manager', 'member', 'auditor'] as const;
export type OrgRole = (typeof ORG_ROLES)[number];

/**
 * Role-based permissions inside one organization. Record-level rules (for example, a member may only
 * edit tasks assigned to them or created by them) are applied in the services on top of these.
 */
export const PERMISSIONS = {
  'org:read': ['org_owner', 'project_manager', 'member', 'auditor'],
  'members:manage': ['org_owner'],
  'teams:manage': ['org_owner'],
  'projects:write': ['org_owner', 'project_manager'],
  'milestones:write': ['org_owner', 'project_manager'],
  'tasks:write': ['org_owner', 'project_manager', 'member'],
  'tasks:write_any': ['org_owner', 'project_manager'],
  'comments:write': ['org_owner', 'project_manager', 'member'],
  'workflows:manage': ['org_owner', 'project_manager'],
  'webhooks:manage': ['org_owner'],
  'audit:read': ['org_owner', 'auditor'],
  'analytics:read': ['org_owner', 'project_manager', 'auditor'],
} as const satisfies Record<string, readonly OrgRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export function can(role: OrgRole, permission: Permission): boolean {
  return (PERMISSIONS[permission] as readonly OrgRole[]).includes(role);
}

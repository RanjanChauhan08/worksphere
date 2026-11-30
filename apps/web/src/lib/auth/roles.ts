export const ROLES = ['platform_admin', 'org_owner', 'project_manager', 'member', 'auditor'] as const;
export type Role = (typeof ROLES)[number];

export function isRole(value: unknown): value is Role {
  return typeof value === 'string' && (ROLES as readonly string[]).includes(value);
}

export const ROLE_LABELS: Record<Role, string> = {
  platform_admin: 'Platform administrator',
  org_owner: 'Organization owner',
  project_manager: 'Project manager',
  member: 'Team member',
  auditor: 'Auditor',
};

/** Home page of each role. Each prefix is a protected section owned by exactly one role. */
export const ROLE_HOME: Record<Role, string> = {
  platform_admin: '/admin',
  org_owner: '/owner',
  project_manager: '/manager',
  member: '/member',
  auditor: '/auditor',
};

/** Pages every signed-in organization member may open. The API still checks each action. */
export const SHARED_PREFIXES = ['/projects', '/tasks', '/notifications'] as const;

const SECTIONS = (Object.entries(ROLE_HOME) as [Role, string][]).map(([role, prefix]) => ({ role, prefix }));

function matchesPrefix(pathname: string, prefix: string): boolean {
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/** Returns the role that owns a path, or null if the path is not in a role section. */
export function sectionRoleFor(pathname: string): Role | null {
  return SECTIONS.find((s) => matchesPrefix(pathname, s.prefix))?.role ?? null;
}

export function isSharedPath(pathname: string): boolean {
  return SHARED_PREFIXES.some((p) => matchesPrefix(pathname, p));
}

export function isProtectedPath(pathname: string): boolean {
  return sectionRoleFor(pathname) !== null || isSharedPath(pathname);
}

export function canAccess(role: Role, pathname: string): boolean {
  if (isSharedPath(pathname)) return role !== 'platform_admin'; // admins do not see tenant work data
  const owner = sectionRoleFor(pathname);
  return owner === null || owner === role;
}

export const PROJECT_CREATOR_ROLES: readonly Role[] = ['org_owner', 'project_manager'];
export const TASK_MANAGER_ROLES: readonly Role[] = ['org_owner', 'project_manager'];

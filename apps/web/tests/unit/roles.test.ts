import { describe, it, expect } from 'vitest';
import { canAccess, isProtectedPath, sectionRoleFor, type Role } from '@/lib/auth/roles';

describe('role-based route access', () => {
  it.each<[Role, string, boolean]>([
    ['platform_admin', '/admin', true],
    ['platform_admin', '/admin/jobs', true],
    ['platform_admin', '/member', false],
    ['platform_admin', '/projects/x', false], // admins never see tenant work data
    ['org_owner', '/owner/teams', true],
    ['org_owner', '/admin', false],
    ['project_manager', '/manager/projects/new', true],
    ['project_manager', '/owner', false],
    ['member', '/member/projects', true],
    ['member', '/manager', false],
    ['member', '/tasks/abc', true],
    ['auditor', '/auditor', true],
    ['auditor', '/owner/members', false],
    ['auditor', '/notifications', true],
  ])('%s → %s allowed=%s', (role, path, expected) => {
    expect(canAccess(role, path)).toBe(expected);
  });

  it('does not treat look-alike paths as part of a section', () => {
    expect(sectionRoleFor('/administrator')).toBeNull();
    expect(isProtectedPath('/members-only')).toBe(false);
    expect(isProtectedPath('/projectsX')).toBe(false);
  });

  it('leaves public pages unprotected', () => {
    for (const p of ['/login', '/forbidden', '/invite']) expect(isProtectedPath(p)).toBe(false);
  });
});

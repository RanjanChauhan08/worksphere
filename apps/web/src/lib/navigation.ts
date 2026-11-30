import type { Role } from './auth/roles';

export interface NavItem {
  href: string;
  label: string;
}

export const NAV_ITEMS: Record<Role, NavItem[]> = {
  platform_admin: [
    { href: '/admin', label: 'Organizations' },
    { href: '/admin/jobs', label: 'Failed jobs' },
  ],
  org_owner: [
    { href: '/owner', label: 'Overview' },
    { href: '/owner/projects', label: 'Projects' },
    { href: '/owner/members', label: 'Members' },
    { href: '/owner/teams', label: 'Teams' },
    { href: '/notifications', label: 'Notifications' },
  ],
  project_manager: [
    { href: '/manager', label: 'Overview' },
    { href: '/manager/projects/new', label: 'New project' },
    { href: '/notifications', label: 'Notifications' },
  ],
  member: [
    { href: '/member', label: 'My tasks' },
    { href: '/member/projects', label: 'Projects' },
    { href: '/notifications', label: 'Notifications' },
  ],
  auditor: [
    { href: '/auditor', label: 'Audit log' },
    { href: '/auditor/projects', label: 'Projects' },
    { href: '/notifications', label: 'Notifications' },
  ],
};

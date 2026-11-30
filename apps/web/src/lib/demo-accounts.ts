import type { Role } from './auth/roles';

/** Synthetic accounts created by the API seed script. Shown on the login page for review only. */
export const DEMO_PASSWORD = 'Password123!';
export const DEMO_ACCOUNTS: { email: string; role: Role }[] = [
  { email: 'admin@worksphere.test', role: 'platform_admin' },
  { email: 'owner@acme.test', role: 'org_owner' },
  { email: 'pm@acme.test', role: 'project_manager' },
  { email: 'member@acme.test', role: 'member' },
  { email: 'auditor@acme.test', role: 'auditor' },
];

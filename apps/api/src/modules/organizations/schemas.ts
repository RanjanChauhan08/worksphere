import { z } from 'zod';
import { uuid, withOrg } from '../../lib/schemas.js';
import { ORG_ROLES } from '../../lib/permissions.js';

export const createOrganizationSchema = z.object({
  name: z.string().trim().min(2).max(120),
  slug: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/, 'Use lowercase letters, digits and single hyphens.')
    .max(60),
  taskKey: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2,6}$/, 'Use 2–6 capital letters.'),
  ownerEmail: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
});

export const memberParams = withOrg({ userId: uuid });
export const updateMemberSchema = z.object({ role: z.enum(ORG_ROLES) });

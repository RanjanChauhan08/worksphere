import { z } from 'zod';
import { ORG_ROLES } from '../../lib/permissions.js';
import { uuid, withOrg } from '../../lib/schemas.js';

export const createInvitationSchema = z.object({
  email: z.string().trim().toLowerCase().email('Enter a valid email address.').max(254),
  role: z.enum(ORG_ROLES),
});
export const invitationParams = withOrg({ invitationId: uuid });
export const acceptInvitationSchema = z.object({
  token: z.string().min(20).max(200),
  name: z.string().trim().min(1).max(120).optional(),
  password: z.string().min(10, 'Use at least 10 characters.').max(128),
});

import { z } from 'zod';
import { uuid, withOrg } from '../../lib/schemas.js';

export const createTeamSchema = z.object({ name: z.string().trim().min(2, 'Name must be at least 2 characters.').max(80) });
export const teamParams = withOrg({ teamId: uuid });
export const teamMemberParams = withOrg({ teamId: uuid, userId: uuid });
export const addTeamMemberSchema = z.object({ userId: uuid });

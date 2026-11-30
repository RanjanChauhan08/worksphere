import { z } from 'zod';
import { isoDate, priority, uuid, withOrg } from '../../lib/schemas.js';
import { pageQuerySchema } from '../../lib/pagination.js';

export const PROJECT_STATUSES = ['active', 'on_hold', 'completed', 'archived'] as const;

export const createProjectSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters.').max(100, 'Name must be 100 characters or fewer.'),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer.').default(''),
  priority: priority.default('medium'),
  dueDate: z
    .union([isoDate, z.literal('')])
    .optional()
    .transform((v) => (v ? v : null)),
  teamId: uuid.nullable().optional(),
});

export const updateProjectSchema = z
  .object({
    version: z.number().int().positive(),
    name: z.string().trim().min(3).max(100).optional(),
    description: z.string().trim().max(500).optional(),
    priority: priority.optional(),
    status: z.enum(PROJECT_STATUSES).optional(),
    dueDate: isoDate.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 1, 'Change at least one field.');

export const listProjectsQuery = pageQuerySchema.extend({
  status: z.enum(PROJECT_STATUSES).optional(),
  q: z.string().trim().max(100).optional(),
});

export const projectParams = withOrg({ projectId: uuid });

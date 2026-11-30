import { z } from 'zod';
import { isoDate, priority, uuid, withOrg } from '../../lib/schemas.js';
import { pageQuerySchema } from '../../lib/pagination.js';

export const TASK_STATUSES = ['todo', 'in_progress', 'in_review', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

/** Explicit state machine. Anything not listed here is rejected with INVALID_TRANSITION. */
export const ALLOWED_TRANSITIONS: Record<TaskStatus, readonly TaskStatus[]> = {
  todo: ['in_progress', 'done'],
  in_progress: ['todo', 'in_review', 'done'],
  in_review: ['in_progress', 'done'],
  done: ['in_progress'],
};

export const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(200),
  description: z.string().trim().max(5000).default(''),
  priority: priority.default('medium'),
  assigneeId: uuid.nullable().optional(),
  dueDate: isoDate.nullable().optional(),
  milestoneId: uuid.nullable().optional(),
  parentTaskId: uuid.nullable().optional(),
});

export const updateTaskSchema = z
  .object({
    version: z.number().int().positive('Send the version you last saw.'),
    title: z.string().trim().min(2).max(200).optional(),
    description: z.string().trim().max(5000).optional(),
    status: z.enum(TASK_STATUSES).optional(),
    priority: priority.optional(),
    assigneeId: uuid.nullable().optional(),
    dueDate: isoDate.nullable().optional(),
    milestoneId: uuid.nullable().optional(),
  })
  .refine((v) => Object.keys(v).length > 1, 'Change at least one field.');

export const listTasksQuery = pageQuerySchema.extend({
  projectId: uuid.optional(),
  assigneeId: z.union([uuid, z.literal('me')]).optional(),
  status: z.enum(TASK_STATUSES).optional(),
  parentTaskId: uuid.optional(),
  overdue: z
    .enum(['true', 'false'])
    .optional()
    .transform((v) => v === 'true'),
  q: z.string().trim().max(100).optional(),
});

export const taskParams = withOrg({ taskId: uuid });
export const projectTaskParams = withOrg({ projectId: uuid });

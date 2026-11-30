import { z } from 'zod';
import { priority, uuid, withOrg } from '../../lib/schemas.js';
import { TASK_STATUSES } from '../tasks/schemas.js';

export const ruleConditions = z
  .object({
    fromStatus: z.enum(TASK_STATUSES).optional(),
    toStatus: z.enum(TASK_STATUSES).optional(),
    priority: priority.optional(),
    projectId: uuid.optional(),
  })
  .strict();

export const ruleAction = z.discriminatedUnion('type', [
  z.object({ type: z.literal('assign'), userId: uuid }),
  z.object({ type: z.literal('set_priority'), priority }),
  z.object({ type: z.literal('set_status'), status: z.enum(TASK_STATUSES) }),
  z.object({ type: z.literal('notify'), userId: uuid }),
  z.object({ type: z.literal('add_comment'), body: z.string().trim().min(1).max(1000) }),
]);

export const createRuleSchema = z.object({
  name: z.string().trim().min(2).max(100),
  trigger: z.enum(['task.created', 'task.status_changed']),
  conditions: ruleConditions.default({}),
  actions: z.array(ruleAction).min(1, 'Add at least one action.').max(5),
  enabled: z.boolean().default(true),
});

export const updateRuleSchema = z.object({ enabled: z.boolean() });
export const ruleParams = withOrg({ ruleId: uuid });

export type RuleConditions = z.infer<typeof ruleConditions>;
export type RuleAction = z.infer<typeof ruleAction>;

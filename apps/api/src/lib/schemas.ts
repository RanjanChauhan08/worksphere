import { z } from 'zod';

export const uuid = z.string().uuid('Must be a valid id.');
export const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, 'Use the format YYYY-MM-DD.')
  .refine((v) => {
    const d = new Date(`${v}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v);
  }, 'Enter a real calendar date.');
export const priority = z.enum(['low', 'medium', 'high']);
export const orgParams = z.object({ orgId: uuid });
export const withOrg = <T extends z.ZodRawShape>(shape: T) => z.object({ orgId: uuid, ...shape });

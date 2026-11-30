import { z } from 'zod';

export const PRIORITIES = ['low', 'medium', 'high'] as const;

function isValidIsoDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** Shared by the form (client) and the API route (server) so rules cannot drift apart. */
export const createProjectSchema = z.object({
  name: z.string().trim().min(3, 'Name must be at least 3 characters.').max(100, 'Name must be 100 characters or fewer.'),
  description: z.string().trim().max(500, 'Description must be 500 characters or fewer.'),
  priority: z.enum(PRIORITIES, { errorMap: () => ({ message: 'Choose a priority.' }) }),
  dueDate: z.string().refine((v) => v === '' || isValidIsoDate(v), 'Enter a valid date.'),
});

export type CreateProjectInput = z.infer<typeof createProjectSchema>;

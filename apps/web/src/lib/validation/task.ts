import { z } from 'zod';

/** Same rules as the API's task schema, for instant feedback. The API remains the real check. */
export const createTaskSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters.').max(200, 'Title must be 200 characters or fewer.'),
  description: z.string().trim().max(5000, 'Description is too long.'),
  priority: z.enum(['low', 'medium', 'high']),
  assigneeId: z.string(),
  dueDate: z.string(),
});
export type CreateTaskInput = z.infer<typeof createTaskSchema>;

export const commentSchema = z.object({ body: z.string().trim().min(1, 'Write a comment first.').max(5000, 'Comment is too long.') });
export type CommentInput = z.infer<typeof commentSchema>;

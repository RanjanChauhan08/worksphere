import { Router } from 'express';
import { requireOrg } from '../../middleware/auth.js';
import { idempotent } from '../../middleware/idempotency.js';
import { validate } from '../../middleware/validate.js';
import { orgParams } from '../../lib/schemas.js';
import { tasksController as c } from './controller.js';
import { createTaskSchema, listTasksQuery, projectTaskParams, taskParams, updateTaskSchema } from './schemas.js';

export const taskRoutes = Router({ mergeParams: true });
taskRoutes.get('/tasks', validate({ params: orgParams, query: listTasksQuery }), requireOrg(), c.list);
taskRoutes.post(
  '/projects/:projectId/tasks',
  validate({ params: projectTaskParams, body: createTaskSchema }),
  requireOrg('tasks:write'),
  idempotent,
  c.create,
);
taskRoutes.get('/tasks/:taskId', validate({ params: taskParams }), requireOrg(), c.get);
taskRoutes.patch('/tasks/:taskId', validate({ params: taskParams, body: updateTaskSchema }), requireOrg('tasks:write'), c.update);
taskRoutes.delete('/tasks/:taskId', validate({ params: taskParams }), requireOrg('tasks:write_any'), c.remove);

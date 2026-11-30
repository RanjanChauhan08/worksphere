import { Router } from 'express';
import { requireOrg } from '../../middleware/auth.js';
import { idempotent } from '../../middleware/idempotency.js';
import { validate } from '../../middleware/validate.js';
import { orgParams } from '../../lib/schemas.js';
import { projectsController as c } from './controller.js';
import { createProjectSchema, listProjectsQuery, projectParams, updateProjectSchema } from './schemas.js';

export const projectRoutes = Router({ mergeParams: true });
projectRoutes.get('/', validate({ params: orgParams, query: listProjectsQuery }), requireOrg(), c.list);
projectRoutes.post('/', validate({ params: orgParams, body: createProjectSchema }), requireOrg('projects:write'), idempotent, c.create);
projectRoutes.get('/:projectId', validate({ params: projectParams }), requireOrg(), c.get);
projectRoutes.patch('/:projectId', validate({ params: projectParams, body: updateProjectSchema }), requireOrg('projects:write'), c.update);

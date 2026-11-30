import { Router } from 'express';
import { requireOrg } from '../../middleware/auth.js';
import { validate } from '../../middleware/validate.js';
import { orgParams } from '../../lib/schemas.js';
import { teamsController as c } from './controller.js';
import { addTeamMemberSchema, createTeamSchema, teamMemberParams, teamParams } from './schemas.js';

export const teamRoutes = Router({ mergeParams: true });
teamRoutes.get('/', validate({ params: orgParams }), requireOrg(), c.list);
teamRoutes.post('/', validate({ params: orgParams, body: createTeamSchema }), requireOrg('teams:manage'), c.create);
teamRoutes.post('/:teamId/members', validate({ params: teamParams, body: addTeamMemberSchema }), requireOrg('teams:manage'), c.addMember);
teamRoutes.delete('/:teamId/members/:userId', validate({ params: teamMemberParams }), requireOrg('teams:manage'), c.removeMember);

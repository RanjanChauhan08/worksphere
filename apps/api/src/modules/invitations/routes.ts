import { Router } from 'express';
import { requireOrg } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { orgParams } from '../../lib/schemas.js';
import { invitationsController as c } from './controller.js';
import { acceptInvitationSchema, createInvitationSchema, invitationParams } from './schemas.js';

export const invitationRoutes = Router({ mergeParams: true });
invitationRoutes.get('/', validate({ params: orgParams }), requireOrg('members:manage'), c.list);
invitationRoutes.post('/', validate({ params: orgParams, body: createInvitationSchema }), requireOrg('members:manage'), c.create);
invitationRoutes.delete('/:invitationId', validate({ params: invitationParams }), requireOrg('members:manage'), c.revoke);

export const acceptInvitationRoutes = Router();
acceptInvitationRoutes.post(
  '/accept',
  rateLimit({ name: 'invite', max: 20, windowSeconds: 900, key: (req) => req.ip ?? 'unknown' }),
  validate({ body: acceptInvitationSchema }),
  c.accept,
);

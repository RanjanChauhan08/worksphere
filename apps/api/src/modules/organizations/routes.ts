import { Router } from 'express';
import { authenticate, requireOrg, requirePlatformAdmin } from '../../middleware/auth.js';
import { idempotent } from '../../middleware/idempotency.js';
import { validate } from '../../middleware/validate.js';
import { pageQuerySchema } from '../../lib/pagination.js';
import { orgParams } from '../../lib/schemas.js';
import { organizationsController as c } from './controller.js';
import { createOrganizationSchema, memberParams, updateMemberSchema } from './schemas.js';

/** Platform administration: tenants themselves. Platform admins cannot read tenant work data. */
export const adminOrganizationRoutes = Router();
adminOrganizationRoutes.use(authenticate, requirePlatformAdmin);
adminOrganizationRoutes.get('/', validate({ query: pageQuerySchema }), c.list);
adminOrganizationRoutes.post('/', idempotent, validate({ body: createOrganizationSchema }), c.create);

export const organizationRoutes = Router({ mergeParams: true });
organizationRoutes.get('/', validate({ params: orgParams }), requireOrg(), c.get);
organizationRoutes.get('/members', validate({ params: orgParams }), requireOrg(), c.members);
organizationRoutes.patch(
  '/members/:userId',
  validate({ params: memberParams, body: updateMemberSchema }),
  requireOrg('members:manage'),
  c.changeRole,
);
organizationRoutes.delete('/members/:userId', validate({ params: memberParams }), requireOrg('members:manage'), c.removeMember);

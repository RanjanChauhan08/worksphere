import express from 'express';
import helmet from 'helmet';
import { pinoHttp } from 'pino-http';
import { logger } from './lib/logger.js';
import { authenticate } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/error-handler.js';
import { requestContext } from './middleware/request-context.js';
import { activityRoutes } from './modules/activity/index.js';
import { adminRoutes } from './modules/admin/routes.js';
import { analyticsRoutes } from './modules/analytics/routes.js';
import { attachmentRoutes } from './modules/attachments/index.js';
import { auditRoutes } from './modules/audit/index.js';
import { authRoutes } from './modules/auth/routes.js';
import { commentRoutes } from './modules/comments/index.js';
import { eventStreamRoutes } from './modules/events/stream.js';
import { healthRoutes } from './modules/health/routes.js';
import { docsRoutes } from './modules/health/docs.js';
import { githubWebhookRoutes } from './modules/integrations/github.js';
import { acceptInvitationRoutes, invitationRoutes } from './modules/invitations/routes.js';
import { milestoneRoutes } from './modules/milestones/index.js';
import { notificationRoutes } from './modules/notifications/index.js';
import { adminOrganizationRoutes, organizationRoutes } from './modules/organizations/routes.js';
import { projectRoutes } from './modules/projects/routes.js';
import { taskRoutes } from './modules/tasks/routes.js';
import { teamRoutes } from './modules/teams/routes.js';
import { webhookRoutes } from './modules/webhooks/routes.js';
import { workflowRoutes } from './modules/workflows/routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1); // behind one reverse proxy (nginx): use its X-Forwarded-For for client IPs
  app.use(requestContext);
  app.use(
    pinoHttp({
      logger,
      genReqId: (req) => (req as express.Request).requestId,
      autoLogging: { ignore: (req) => req.url === '/health' || req.url === '/metrics' },
    }),
  );
  app.use(helmet());
  app.use(healthRoutes);
  app.use(docsRoutes);

  const v1 = express.Router();
  // Needs the raw body for signature checks, so it is mounted before the JSON parser.
  v1.use('/integrations/github', githubWebhookRoutes);
  v1.use(express.json({ limit: '100kb' }));
  v1.use('/auth', authRoutes);
  v1.use('/invitations', acceptInvitationRoutes);
  v1.use('/admin/organizations', adminOrganizationRoutes);
  v1.use('/admin', adminRoutes);

  // Everything under /orgs/:orgId is authenticated and tenant-scoped (requireOrg in each route).
  const org = express.Router({ mergeParams: true });
  org.use(authenticate);
  org.use('/', organizationRoutes);
  org.use('/invitations', invitationRoutes);
  org.use('/teams', teamRoutes);
  org.use('/projects', projectRoutes);
  for (const r of [
    milestoneRoutes,
    taskRoutes,
    commentRoutes,
    attachmentRoutes,
    activityRoutes,
    auditRoutes,
    notificationRoutes,
    workflowRoutes,
    webhookRoutes,
    analyticsRoutes,
    eventStreamRoutes,
  ]) {
    org.use('/', r);
  }
  v1.use('/orgs/:orgId', org);

  app.use('/api/v1', v1);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

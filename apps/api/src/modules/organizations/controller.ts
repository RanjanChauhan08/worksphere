import type { Request, Response } from 'express';
import { auditContext, orgContext } from '../../lib/context.js';
import { sendData, sendPage } from '../../lib/http.js';
import type { OrgRole } from '../../lib/permissions.js';
import { organizationsService as svc } from './service.js';

export const organizationsController = {
  async list(req: Request, res: Response) {
    const { limit, cursor } = req.valid.query as { limit: number; cursor?: string };
    const { items, nextCursor } = await svc.list(limit, cursor);
    sendPage(res, items, nextCursor);
  },
  async create(req: Request, res: Response) {
    sendData(res, await svc.create(auditContext(req), req.valid.body as Parameters<typeof svc.create>[1]), 201);
  },
  async get(req: Request, res: Response) {
    sendData(res, { ...(await svc.get(req.org!.id)), myRole: req.org!.role });
  },
  async members(req: Request, res: Response) {
    sendData(res, await svc.members(req.org!.id));
  },
  async changeRole(req: Request, res: Response) {
    const { userId } = req.valid.params as { userId: string };
    const { role } = req.valid.body as { role: OrgRole };
    sendData(res, await svc.changeRole(orgContext(req), userId, role));
  },
  async removeMember(req: Request, res: Response) {
    const { userId } = req.valid.params as { userId: string };
    await svc.removeMember(orgContext(req), userId);
    res.status(204).end();
  },
};

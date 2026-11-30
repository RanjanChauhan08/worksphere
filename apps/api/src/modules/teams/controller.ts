import type { Request, Response } from 'express';
import { orgContext } from '../../lib/context.js';
import { sendData } from '../../lib/http.js';
import { teamsService as svc } from './service.js';

export const teamsController = {
  async list(req: Request, res: Response) {
    sendData(res, await svc.list(req.org!.id));
  },
  async create(req: Request, res: Response) {
    sendData(res, await svc.create(orgContext(req), (req.valid.body as { name: string }).name), 201);
  },
  async addMember(req: Request, res: Response) {
    const { teamId } = req.valid.params as { teamId: string };
    await svc.addMember(orgContext(req), teamId, (req.valid.body as { userId: string }).userId);
    res.status(204).end();
  },
  async removeMember(req: Request, res: Response) {
    const { teamId, userId } = req.valid.params as { teamId: string; userId: string };
    await svc.removeMember(orgContext(req), teamId, userId);
    res.status(204).end();
  },
};

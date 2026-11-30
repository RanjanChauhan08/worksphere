import type { Request, Response } from 'express';
import { orgContext } from '../../lib/context.js';
import { sendData, sendPage } from '../../lib/http.js';
import { projectsService as svc } from './service.js';

type ListQuery = { status?: string; q?: string; limit: number; cursor?: string };

export const projectsController = {
  async list(req: Request, res: Response) {
    const { items, nextCursor } = await svc.list(req.org!.id, req.valid.query as ListQuery);
    sendPage(res, items, nextCursor);
  },
  async get(req: Request, res: Response) {
    sendData(res, await svc.get(req.org!.id, (req.valid.params as { projectId: string }).projectId));
  },
  async create(req: Request, res: Response) {
    sendData(res, await svc.create(orgContext(req), req.valid.body as Parameters<typeof svc.create>[1]), 201);
  },
  async update(req: Request, res: Response) {
    const { projectId } = req.valid.params as { projectId: string };
    sendData(res, await svc.update(orgContext(req), projectId, req.valid.body as { version: number }));
  },
};

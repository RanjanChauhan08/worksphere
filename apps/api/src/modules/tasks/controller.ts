import type { Request, Response } from 'express';
import { orgContext } from '../../lib/context.js';
import { badRequest } from '../../lib/errors.js';
import { sendData, sendPage } from '../../lib/http.js';
import { tasksService as svc } from './service.js';

export const tasksController = {
  async list(req: Request, res: Response) {
    const { items, nextCursor } = await svc.list(orgContext(req), req.valid.query as Parameters<typeof svc.list>[1]);
    sendPage(res, items, nextCursor);
  },
  async get(req: Request, res: Response) {
    sendData(res, await svc.get(req.org!.id, (req.valid.params as { taskId: string }).taskId));
  },
  async create(req: Request, res: Response) {
    const { projectId } = req.valid.params as { projectId: string };
    sendData(res, await svc.create(orgContext(req), projectId, req.valid.body as Parameters<typeof svc.create>[2]), 201);
  },
  async update(req: Request, res: Response) {
    const body = req.valid.body as { version: number };
    // If-Match, when sent, must agree with the version in the body.
    const ifMatch = req.header('if-match');
    if (ifMatch && ifMatch.replace(/"/g, '') !== String(body.version)) throw badRequest('If-Match does not match the version in the body.');
    const task = await svc.update(orgContext(req), (req.valid.params as { taskId: string }).taskId, body);
    res.setHeader('ETag', `"${task.version}"`);
    sendData(res, task);
  },
  async remove(req: Request, res: Response) {
    await svc.remove(orgContext(req), (req.valid.params as { taskId: string }).taskId);
    res.status(204).end();
  },
};

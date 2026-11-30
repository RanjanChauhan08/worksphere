import type { Request, Response } from 'express';
import { orgContext } from '../../lib/context.js';
import { sendData } from '../../lib/http.js';
import { invitationsService as svc } from './service.js';

export const invitationsController = {
  async create(req: Request, res: Response) {
    sendData(res, await svc.create(orgContext(req), req.valid.body as { email: string; role: string }), 201);
  },
  async list(req: Request, res: Response) {
    sendData(res, await svc.listOpen(req.org!.id));
  },
  async revoke(req: Request, res: Response) {
    await svc.revoke(orgContext(req), (req.valid.params as { invitationId: string }).invitationId);
    res.status(204).end();
  },
  async accept(req: Request, res: Response) {
    const body = req.valid.body as { token: string; name?: string; password: string };
    sendData(
      res,
      await svc.accept(body, { userAgent: req.header('user-agent') ?? null, ip: req.ip ?? null, requestId: req.requestId }),
      201,
    );
  },
};

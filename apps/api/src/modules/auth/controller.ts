import type { Request, Response } from 'express';
import { sendData } from '../../lib/http.js';
import { authService, type ClientInfo } from './service.js';

const clientInfo = (req: Request): ClientInfo => ({
  userAgent: req.header('user-agent') ?? null,
  ip: req.ip ?? null,
  requestId: req.requestId,
});

export const authController = {
  async login(req: Request, res: Response) {
    const { email, password } = req.valid.body as { email: string; password: string };
    sendData(res, await authService.login(email, password, clientInfo(req)));
  },
  async refresh(req: Request, res: Response) {
    const { refreshToken } = req.valid.body as { refreshToken: string };
    sendData(res, await authService.refresh(refreshToken, clientInfo(req)));
  },
  async logout(req: Request, res: Response) {
    const { refreshToken } = req.valid.body as { refreshToken?: string };
    await authService.logout({ sessionId: req.auth?.sessionId, userId: req.auth?.userId, refreshToken }, clientInfo(req));
    sendData(res, { loggedOut: true });
  },
  async logoutAll(req: Request, res: Response) {
    sendData(res, { revokedSessions: await authService.logoutAll(req.auth!.userId, clientInfo(req)) });
  },
  async me(req: Request, res: Response) {
    sendData(res, await authService.me(req.auth!.userId));
  },
};

import { Router, type RequestHandler } from 'express';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/auth.js';
import { rateLimit } from '../../middleware/rate-limit.js';
import { validate } from '../../middleware/validate.js';
import { authController as c } from './controller.js';
import { loginSchema, logoutSchema, refreshSchema } from './schemas.js';
import { verifyAccessToken } from './tokens.js';

/** Logout works with either a valid access token or just the refresh token. */
const optionalAuth: RequestHandler = async (req, _res, next) => {
  const header = req.header('authorization');
  if (header?.startsWith('Bearer ')) {
    const claims = await verifyAccessToken(header.slice(7));
    if (claims)
      req.auth = {
        userId: claims.userId,
        sessionId: claims.sessionId,
        email: claims.email,
        name: claims.name,
        isPlatformAdmin: claims.isPlatformAdmin,
      };
  }
  next();
};

export const authRoutes = Router();

authRoutes.post(
  '/login',
  rateLimit({
    name: 'login',
    max: env.LOGIN_RATE_LIMIT,
    windowSeconds: 900,
    key: (req) => `${req.ip}:${String(req.body?.email ?? '').toLowerCase()}`,
  }),
  validate({ body: loginSchema }),
  c.login,
);
authRoutes.post(
  '/refresh',
  rateLimit({ name: 'refresh', max: 60, windowSeconds: 60, key: (req) => req.ip ?? 'unknown' }),
  validate({ body: refreshSchema }),
  c.refresh,
);
authRoutes.post('/logout', optionalAuth, validate({ body: logoutSchema }), c.logout);
authRoutes.post('/logout-all', authenticate, c.logoutAll);
authRoutes.get('/me', authenticate, c.me);

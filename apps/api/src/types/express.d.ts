import type { OrgRole } from '../lib/permissions.js';

declare global {
  namespace Express {
    interface Request {
      requestId: string;
      auth?: {
        userId: string;
        sessionId: string;
        email: string;
        name: string;
        isPlatformAdmin: boolean;
      };
      org?: { id: string; role: OrgRole };
      valid: { body?: unknown; query?: unknown; params?: unknown };
    }
  }
}

export {};

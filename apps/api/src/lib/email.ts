import { logger } from './logger.js';

/**
 * MOCK email provider. It records what would be sent instead of contacting a real email service, and
 * never logs the invitation token itself. To go live, replace send() with a real provider client
 * (for example an SMTP or HTTP API sandbox) behind the same interface.
 */
export interface SentEmail {
  to: string;
  subject: string;
  kind: string;
  at: string;
}

export const mockOutbox: SentEmail[] = [];

export async function sendEmail(to: string, subject: string, kind: string) {
  const email = { to, subject, kind, at: new Date().toISOString() };
  mockOutbox.push(email);
  if (mockOutbox.length > 500) mockOutbox.shift();
  logger.info({ provider: 'mock-email', to, kind }, 'email recorded by mock provider');
}

export async function sendInvitationEmail(orgId: string, to: string, _token: string) {
  try {
    await sendEmail(to, 'You have been invited to WorkSphere', `invitation:${orgId}`);
  } catch (err) {
    // The invitation is saved; the owner can copy the link from the response if the email fails.
    logger.warn({ err: (err as Error).message }, 'invitation email failed');
  }
}

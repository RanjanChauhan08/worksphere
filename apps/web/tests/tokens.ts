import { SignJWT } from 'jose';

/** Signs a token shaped exactly like the API's access tokens. */
export function accessToken(opts: { role?: string; pa?: boolean; expSeconds?: number; secret?: string; orgs?: unknown } = {}) {
  const orgs = opts.orgs ?? (opts.role ? [{ orgId: '11111111-1111-4111-8111-111111111111', orgName: 'Acme Corp', role: opts.role }] : []);
  return new SignJWT({ sid: 'session-1', email: 'pm@acme.test', name: 'Priya Manager', pa: opts.pa ?? false, orgs })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject('user-1')
    .setIssuer('worksphere-api')
    .setAudience('worksphere')
    .setIssuedAt()
    .setExpirationTime(Math.floor(Date.now() / 1000) + (opts.expSeconds ?? 900))
    .sign(new TextEncoder().encode(opts.secret ?? process.env.JWT_ACCESS_SECRET));
}

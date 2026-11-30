import { SignJWT, jwtVerify } from 'jose';
import { env } from '../../config/env.js';

const ISSUER = 'worksphere-api';
const AUDIENCE = 'worksphere';
const key = new TextEncoder().encode(env.JWT_ACCESS_SECRET);

export interface MembershipClaim {
  orgId: string;
  orgName: string;
  role: string;
}

export interface AccessClaims {
  userId: string;
  sessionId: string;
  email: string;
  name: string;
  isPlatformAdmin: boolean;
  /** For UI routing only. The API always re-reads the role from the database before authorizing. */
  memberships: MembershipClaim[];
}

export async function signAccessToken(c: AccessClaims): Promise<string> {
  return new SignJWT({ sid: c.sessionId, email: c.email, name: c.name, pa: c.isPlatformAdmin, orgs: c.memberships })
    .setProtectedHeader({ alg: 'HS256' })
    .setSubject(c.userId)
    .setIssuer(ISSUER)
    .setAudience(AUDIENCE)
    .setIssuedAt()
    .setExpirationTime(`${env.ACCESS_TOKEN_TTL_SECONDS}s`)
    .sign(key);
}

export async function verifyAccessToken(token: string): Promise<AccessClaims | null> {
  try {
    const { payload } = await jwtVerify(token, key, { algorithms: ['HS256'], issuer: ISSUER, audience: AUDIENCE });
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string' || typeof payload.email !== 'string') return null;
    return {
      userId: payload.sub,
      sessionId: payload.sid,
      email: payload.email,
      name: String(payload.name ?? ''),
      isPlatformAdmin: payload.pa === true,
      memberships: Array.isArray(payload.orgs) ? (payload.orgs as MembershipClaim[]) : [],
    };
  } catch {
    return null;
  }
}

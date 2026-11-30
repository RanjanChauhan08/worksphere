import { NextResponse, type NextRequest } from 'next/server';
import { verifyAccessToken } from '@/lib/auth/session';
import { ROLE_HOME } from '@/lib/auth/roles';
import { apiError, readJson } from '@/lib/http';
import { callApi, setTokenCookies, unavailable, type TokenPair } from '@/lib/upstream';

export async function POST(req: NextRequest) {
  const parsed = await readJson(req);
  if (!parsed.ok) return apiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  let upstream: Response;
  try {
    upstream = await callApi('/invitations/accept', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(parsed.body),
    });
  } catch {
    return unavailable();
  }
  const body = await upstream.json().catch(() => null);
  if (!upstream.ok) return NextResponse.json(body, { status: upstream.status });
  const tokens = body.data as TokenPair;
  const session = await verifyAccessToken(tokens.accessToken);
  const res = NextResponse.json({ data: { redirectTo: session ? ROLE_HOME[session.role] : '/login' } });
  setTokenCookies(res, tokens);
  return res;
}

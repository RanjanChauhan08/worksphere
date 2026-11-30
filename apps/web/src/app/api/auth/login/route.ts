import { NextResponse, type NextRequest } from 'next/server';
import { loginSchema } from '@/lib/validation/auth';
import { verifyAccessToken } from '@/lib/auth/session';
import { ROLE_HOME } from '@/lib/auth/roles';
import { apiError, readJson } from '@/lib/http';
import { callApi, setTokenCookies, unavailable, type TokenPair } from '@/lib/upstream';

/** Signs in through the API and keeps both tokens in httpOnly cookies that page scripts cannot read. */
export async function POST(req: NextRequest) {
  const parsedBody = await readJson(req);
  if (!parsedBody.ok) return apiError(400, 'INVALID_JSON', 'Request body must be valid JSON.');
  const parsed = loginSchema.safeParse(parsedBody.body);
  if (!parsed.success) return apiError(400, 'VALIDATION_ERROR', 'Please check the highlighted fields.', parsed.error.flatten().fieldErrors);

  let upstream: Response;
  try {
    upstream = await callApi('/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': req.headers.get('x-forwarded-for') ?? '' },
      body: JSON.stringify(parsed.data),
    });
  } catch {
    return unavailable();
  }
  const body = await upstream.json().catch(() => null);
  if (!upstream.ok) {
    return NextResponse.json(body ?? { error: { code: 'UNKNOWN_ERROR', message: 'Something went wrong. Please try again.' } }, {
      status: upstream.status,
    });
  }

  const tokens = body.data as TokenPair;
  const session = await verifyAccessToken(tokens.accessToken);
  if (!session) return apiError(403, 'NO_ORGANIZATION', 'Your account is not a member of any organization yet.');
  const res = NextResponse.json({ data: { role: session.role, redirectTo: ROLE_HOME[session.role] } });
  setTokenCookies(res, tokens);
  return res;
}

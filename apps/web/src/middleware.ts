import { NextResponse, type NextRequest } from 'next/server';
import { ACCESS_COOKIE, REFRESH_COOKIE, verifyAccessToken } from '@/lib/auth/session';
import { ROLE_HOME, canAccess, isProtectedPath } from '@/lib/auth/roles';

export async function middleware(req: NextRequest) {
  const { pathname, search } = req.nextUrl;
  const session = await verifyAccessToken(req.cookies.get(ACCESS_COOKIE)?.value);
  const hasRefresh = Boolean(req.cookies.get(REFRESH_COOKIE)?.value);

  if (pathname === '/login') {
    return session ? NextResponse.redirect(new URL(ROLE_HOME[session.role], req.url)) : NextResponse.next();
  }
  if (!isProtectedPath(pathname)) return NextResponse.next();

  if (!session) {
    // Access token expired but the session may still be alive: rotate, then come back here.
    if (hasRefresh) {
      const url = new URL('/api/auth/refresh', req.url);
      url.searchParams.set('next', `${pathname}${search}`);
      return NextResponse.redirect(url);
    }
    return NextResponse.redirect(new URL('/login', req.url));
  }

  if (!canAccess(session.role, pathname)) return NextResponse.redirect(new URL('/forbidden', req.url));
  return NextResponse.next();
}

export const config = {
  // API routes do their own checks and return JSON errors instead of redirects.
  matcher: ['/((?!_next/static|_next/image|favicon.ico|api/).*)'],
};

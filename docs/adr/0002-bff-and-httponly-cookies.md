# ADR 2: A backend-for-frontend keeps tokens out of the browser

**Status:** accepted

**Context.** The API issues JWT access tokens and refresh tokens. Storing them in `localStorage` makes
them readable by any script injected through an XSS bug.

**Decision.** The Next.js server is the only client of the API. It keeps both tokens in `httpOnly`,
`SameSite=Lax` cookies (`Secure` in production). Browser code calls `/api/bff/<path>` on the same origin;
the route handler adds `Authorization: Bearer`, refreshes the access token when it is near expiry, and
streams the response back. Middleware and server components verify the access token (shared secret)
only to choose layouts; the API re-checks everything.

**Consequences.**
- Page scripts can never read a token. CSRF is handled by `SameSite=Lax` plus an Origin check on non-GET calls.
- One extra hop per request (small, same machine or network).
- Parallel requests can both try to refresh. The API allows a 30-second grace window
  (`409 REFRESH_ALREADY_ROTATED` instead of revoking), and the cookies from whichever refresh won are used next.

# Security

This is an educational project. It uses synthetic data and sandbox integrations only.

Implemented controls (details in [docs/architecture.md](docs/architecture.md#security)):

- Passwords hashed with bcrypt; constant-time comparison; same response for unknown email and wrong password.
- Access tokens expire after 15 minutes. Refresh tokens rotate on every use; reuse after the 30-second grace window revokes the session.
- Tokens live in `httpOnly`, `SameSite=Lax` cookies (`Secure` in production) and are never exposed to page scripts. The web proxy also rejects cross-site state-changing requests.
- Authorization on the server for every request: role from the database, record-level tenant checks, composite foreign keys that make cross-tenant references impossible.
- Input validation with Zod (API) and Pydantic (analytics); uniform error responses without stack traces.
- Rate limiting on sign-in (Redis) and at nginx; webhook HMAC signatures; SSRF protection for outgoing webhooks; upload type and size limits; HTTP security headers.
- Append-only audit log enforced by a database trigger. Logs redact credentials and tokens.

Report a vulnerability privately to the repository owner rather than opening a public issue.

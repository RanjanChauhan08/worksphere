# API guide

- **Interactive docs:** http://localhost:4000/api/docs (Swagger UI). Raw spec: `/api/v1/openapi.json`; source: [`apps/api/openapi.yaml`](../apps/api/openapi.yaml).
- **Postman:** import [`api/worksphere.postman_collection.json`](api/worksphere.postman_collection.json), run **Sign in (run first)**, then any request. Regenerate after changing the spec: `python scripts/openapi_to_postman.py`.
- **Analytics service docs:** http://localhost:8000/docs (FastAPI's built-in OpenAPI). It is internal and called only by the API.

## Versioning

All routes are under `/api/v1`. Additive changes (new fields or endpoints) stay in v1. A breaking change
gets `/api/v2` alongside v1 for a deprecation period.

## Authentication

```http
POST /api/v1/auth/login            {"email":"pm@acme.test","password":"Password123!"}
→ 200 {"data":{"accessToken":"…","refreshToken":"…","expiresIn":900,"user":{…,"memberships":[…]}}}

GET /api/v1/orgs/{orgId}/projects
Authorization: Bearer <accessToken>
```

Refresh before the access token expires with `POST /auth/refresh {"refreshToken":"…"}`. You get a new
pair, and the old refresh token stops working.

## Response shapes

```json
{ "data": { … } }
{ "data": [ … ], "page": { "nextCursor": "eyJjcmVhdGVkQXQiOi…" } }
{ "error": { "code": "VALIDATION_ERROR", "message": "Please check the highlighted fields.",
             "requestId": "5f0c…", "fields": { "name": ["Name must be at least 3 characters."] } } }
```

| Status | Typical codes |
|---|---|
| 400 | `VALIDATION_ERROR`, `INVALID_JSON` |
| 401 | `UNAUTHENTICATED`, `TOKEN_INVALID`, `SESSION_REVOKED`, `TOKEN_REUSED`, `INVALID_CREDENTIALS` |
| 403 | `FORBIDDEN` |
| 404 | `NOT_FOUND` (also for other tenants' records), `ROUTE_NOT_FOUND` |
| 409 | `VERSION_CONFLICT`, `ALREADY_EXISTS`, `LAST_OWNER`, `INVITATION_USED`, `REFRESH_ALREADY_ROTATED` |
| 413 / 415 | `FILE_TOO_LARGE`, `UNSUPPORTED_FILE_TYPE` |
| 422 | `INVALID_TRANSITION`, `INVALID_ASSIGNEE`, `IDEMPOTENCY_KEY_REUSED`, `INVALID_REFERENCE` |
| 429 | `RATE_LIMITED` (see `Retry-After`) |
| 503 | `ANALYTICS_UNAVAILABLE` |

Quote the `requestId` when reporting a problem; it appears in every log line for that request, in the
API and in the analytics service.

## Pagination and filters

`limit` (1–100) and `cursor` from the previous `page.nextCursor`. Timelines (`/activity`, `/audit`) use
`before=<id>`. Tasks filter by `projectId`, `assigneeId` (`me` works), `status`, `parentTaskId`, `overdue=true`, `q`.

## Safe retries

- `Idempotency-Key: <8–100 chars>` on create endpoints. Replays return the first response with `Idempotent-Replayed: true`. Reusing a key with a different body returns 422.
- Updates need `version`. On `409 VERSION_CONFLICT`, read `error.details.current`, decide, and retry with its version.

## Webhooks

Outgoing deliveries carry `X-WorkSphere-Event`, `X-WorkSphere-Delivery` (unique; use it to ignore
duplicates), `X-WorkSphere-Timestamp` and `X-WorkSphere-Signature: sha256=<hex>`, where the HMAC is computed over
`"<timestamp>.<raw body>"` with your endpoint secret. Reject timestamps older than 5 minutes.

```js
const expected = 'sha256=' + crypto.createHmac('sha256', secret).update(`${ts}.${rawBody}`).digest('hex');
const valid = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signatureHeader));
```

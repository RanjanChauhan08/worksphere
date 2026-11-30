# Evidence

Captured from real runs of this repository (synthetic data only).

| File | What it shows |
|---|---|
| `test-results/api-tests-and-coverage.txt` | 97 API tests (unit + integration on PostgreSQL and Redis), coverage table |
| `test-results/api-static-checks.txt`, `web-static-checks.txt` | ESLint, TypeScript and Prettier pass |
| `test-results/web-tests-and-coverage.txt` | 52 web unit, component and route-handler tests |
| `test-results/e2e-playwright.txt` | 25 end-to-end tests over the full stack, desktop and mobile |
| `test-results/taskstats-tests.txt`, `analytics-tests.txt` | Python tests with ruff, pytest and coverage |
| `taskstats-benchmark.txt` | 900,000 events processed with a 0.18 MB memory peak |
| `backup-restore-check.txt` | A real `pg_dump` backup verified by checksum and restored into a separate database |
| `screenshots/` | 18 screens: every role's layout, validation, the capstone conflict, the audit log, mobile, Swagger UI |
| `demo/worksphere-demo.mp4` | 45-second captioned walkthrough: each role signs in, a project and task are created, the member updates it, is blocked from admin, the auditor views the log, sign-out ends the session |

Regenerate the screenshots and video with the stack running:
`cd apps/web && WEB_URL=http://localhost:3000 API_URL=http://localhost:4000 node scripts/capture-evidence.mjs`.

Still to add yourself: CI run screenshots (`ci/`) after pushing to GitHub, and the live URL with HTTPS
proof (`deployment/`) after deploying.

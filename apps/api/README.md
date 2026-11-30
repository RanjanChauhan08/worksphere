# WorkSphere API and worker

Express 5 + TypeScript. PostgreSQL via `pg` with SQL migrations; Redis + BullMQ for jobs.

```bash
cp .env.example .env          # set secrets; DATABASE_URL and REDIS_URL
npm install
npm run migrate && npm run seed
npm run dev                   # API  http://localhost:4000   (Swagger UI: /api/docs)
npm run dev:worker            # jobs: outbox dispatch, notifications, webhooks, rules, overdue scan
```

| Script | Purpose |
|---|---|
| `npm test` / `npm run test:coverage` | Unit + API integration tests (needs Postgres and Redis; database from `TEST_DATABASE_URL`, default `postgres://postgres@localhost:5432/worksphere_test`) |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | Static checks |
| `npm run build` then `npm start` / `npm run start:worker` | Production build and run |
| `npm run migrate:prod`, `npm run seed:prod`, `npm run db:reset` | Database tasks (`db:reset` refuses to run in production) |

Layout: `src/modules/<name>` (routes, controller, service, repository, schemas), `src/middleware`,
`src/lib`, `src/jobs`, `src/db`. See [../../docs/architecture.md](../../docs/architecture.md).

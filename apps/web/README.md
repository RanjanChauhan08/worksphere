# WorkSphere web app (Assessment 01: Frontend architecture)

Next.js 15 App Router, React 19, TypeScript, Tailwind CSS, TanStack Query, React Hook Form + Zod.

```bash
cp .env.example .env.local     # API_URL and JWT_ACCESS_SECRET (same value as the API)
npm install
npm run dev                    # http://localhost:3000 (the API must be running)
```

| Script | Purpose |
|---|---|
| `npm test` | Unit, component and route-handler tests (Vitest + React Testing Library) |
| `npm run test:e2e` | Playwright over the full stack. Needs Postgres and Redis running; starts the API, worker and web app itself and resets the `worksphere_e2e` database |
| `npm run lint`, `npm run typecheck`, `npm run format:check` | Static checks |

## Design

- **Role layouts.** `/admin`, `/owner`, `/manager`, `/member`, `/auditor`, each with its own `layout.tsx`
  that calls `requireRole()` on the server. Shared pages (`/projects/[id]`, `/tasks/[id]`, `/notifications`) live
  in the `(workspace)` route group for any organization member.
- **Protection in three places:** `src/middleware.ts` (every page request; refreshes expired sessions),
  the layouts (`requireRole`), and the API (the real enforcement). Hidden links are never relied on.
- **Server vs client components.** Layouts, `AppShell` and pages are server components; only interactive
  parts are client components (forms, lists with TanStack Query, the task editor, the notification bell).
- **BFF.** The browser calls `/api/bff/*`; the route handler adds the Bearer token from an `httpOnly` cookie,
  refreshes it when needed, blocks cross-site writes and streams responses (including Server-Sent Events and downloads).
- **Reusable accessible forms.** `Field` wires the label, hint and error with `aria-invalid` and
  `aria-describedby`; the same Zod rules run in the browser for fast feedback, and the API validates again.
- **Accessibility.** Landmarks, a skip link, labelled navigation with `aria-current`, visible focus,
  `role="alert"` and `role="status"` messages, table captions, and a responsive layout.

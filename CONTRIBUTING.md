# Contributing

1. Create a short-lived branch from `main`: `feat/task-filters`, `fix/refresh-race`, `docs/runbook`.
2. Make small commits using [Conventional Commits](https://www.conventionalcommits.org/):
   `feat(api): add overdue filter to task list`, `fix(web): keep edits on version conflict`.
3. Run the checks for what you touched (`npm run lint && npm run typecheck && npm test`, or `ruff check . && pytest`).
4. Open a pull request using the template. CI must be green and one review is required.
5. Squash-merge. Delete the branch.

Rules that reviewers check:

- Authorization and validation happen on the server. UI checks are only for convenience.
- Every query on tenant data filters by `org_id`.
- Schema changes are new migration files. Never edit a migration that has been merged.
- API changes update `apps/api/openapi.yaml`; the contract test fails if a documented route is missing.
- No secrets in code, tests or logs. Use synthetic data only.

See [docs/git-workflow.md](docs/git-workflow.md) for branch protection and releases.

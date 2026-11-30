# Git and collaboration

## Branching

Trunk-based: `main` is always deployable. Work happens on short-lived branches (`feat/…`, `fix/…`,
`docs/…`, `chore/…`) that live for hours or a few days and merge through pull requests.

## Commits

[Conventional Commits](https://www.conventionalcommits.org/), small and focused, with the reason in the body when it is not obvious:

```
feat(api): add refresh-token rotation with reuse detection

A reused refresh token after the 30 s grace window now revokes the whole
session, because it means the token was copied.
```

Types used: `feat`, `fix`, `test`, `docs`, `refactor`, `chore`, `ci`, `build`, `perf`.

## Pull requests

- Use the template (`.github/pull_request_template.md`): what/why, how to test, and the checklist.
- CI must pass: API, web, Python, end-to-end and Docker jobs.
- At least one approving review. `CODEOWNERS` requests reviewers automatically; database migrations and workflows have named owners.
- Squash-merge so `main` reads as one commit per change; delete the branch.

## Branch protection (GitHub → Settings → Branches → `main`)

- Require a pull request before merging, with 1 approval, and dismiss stale approvals on new commits
- Require status checks: `API (lint, types, tests, coverage)`, `Web (lint, types, unit and component tests)`, `Python (ruff, pytest, benchmark)`, `End-to-end (Playwright, full stack)`, `Docker images build`
- Require branches to be up to date before merging
- Require conversation resolution
- Block force pushes and deletions

## Releases

Every merge to `main` that passes CI is deployed by `deploy.yml`, tagged by commit (`sha-<12 chars>`).
For a named release: `git tag -a v1.1.0 -m "…" && git push --tags`, and write notes from the
conventional-commit log (`git log v1.0.0..v1.1.0 --oneline`).

## Code review checklist

- Server-side validation and authorization for every new input or action
- `org_id` in every tenant query; a tenant-isolation test for new resources
- Transactions where several writes must succeed together; idempotency for anything retried
- New migration file rather than editing an old one; indexes for new query patterns
- Errors use `AppError` codes, and no internals leak
- Tests for success, invalid input, permission/boundary and a failure path
- `openapi.yaml` updated for API changes

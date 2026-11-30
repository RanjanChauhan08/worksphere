## What and why

<!-- One or two sentences. Link the issue: Closes #123 -->

## How to test

<!-- Steps a reviewer can follow, or the tests that cover it. -->

## Checklist

- [ ] Tests added or updated (success path, invalid input, permission/boundary case, failure path)
- [ ] `npm run lint`, `npm run typecheck` and `npm test` pass locally
- [ ] Database changes are a new migration (existing migrations are never edited)
- [ ] API changes are reflected in `apps/api/openapi.yaml`
- [ ] No secrets, real personal data or credentials in the change
- [ ] Mocks and limitations are labelled as such

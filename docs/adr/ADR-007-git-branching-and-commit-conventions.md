# ADR-007: Git branching and commit conventions

- Status: Accepted
- Date: 2026-12-19
- Phase: 1

## Context

The approved product default branch name is `main`. The GitHub repository was created with default branch `master`. Phase 1 work must not rewrite published history.

## Decision

- Keep using the existing default branch `master` until a repository administrator renames it to `main`. CI accepts both `master` and `main`.
- Feature work lands through short-lived branches and pull requests.
- Commits are focused and written in imperative mood, for example `Add NestJS health and readiness probes`.
- Do not commit secrets, `.env` files, generated Prisma clients, `node_modules`, or build output.
- Do not amend, rebase, or force-push shared history unless explicitly approved.

## Consequences

- Phase 1 pull requests target `master`.
- Renaming the default branch to `main` is an administrative follow-up, not a code change.
- Later phases continue to update `PROJECT_STATUS.md` in the same pull request as the implementation.

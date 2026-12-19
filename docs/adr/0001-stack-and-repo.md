# ADR 0001: Stack and repo

- **Status:** Accepted (revised 2026-11-17 and 2026-12-19)
- **Date:** 2026-11-03

## Context

The earlier PayFlow (`payflow-qa`) tested public demo sites, with Cypress as its main suite. Its CI failures came from third-party behavior, such as Cloudflare challenges and empty `200` responses, rather than from the code under test. The rebuild needs a system under test that it controls, including its database.

## Decision

- Build a small payments app inside this repo, so the tests own the system under test from end to end.
- Use TypeScript everywhere: Playwright for API, database and UI tests, and Vitest for unit tests of pure logic (the refund math). Cypress is not part of v1.
- Run Postgres in Docker Compose. Run CI on GitHub Actions.
- Build in the public `payflow` repo, which is the link on resumes from day one. The README marks it as in development and lists only what exists, until v1.0.0 (Dec 20, 2026). The earlier repo, `payflow-qa`, stays private.

## Consequences

- Every failure points at our own code, so tests can assert database state directly.
- The app is a prop, with about 6 hours in total. Its features freeze on Nov 21, 2026.
- Scope freezes at v1.0.0. Anything unfinished moves to a separate project, not into January.

## Revision, 2026-12-19

The first version said Vitest would cover the ledger. The ledger rules ended up in the database (one transaction, a row lock, a CHECK constraint and an append-only table), so a unit test can't see them. The database tests in `tests/db/` cover them, including concurrency tests that fail when the row lock is removed.

What a unit test can see is the refund arithmetic: how much is left, "refund the rest", and whether the payment becomes `partially_refunded` or `refunded`. That moved into a pure function, `planRefund()` in `app/api/refund-math.ts`, with 6 Vitest tests in `tests/unit/`. They run in the Static checks job, so they gate every PR. Breaking the limit check (`>` to `>=`) turns 3 of them red.

# Dev log

Three lines per session: what I did, what surprised me, what's next.

## 2026-11-03

- **Did:** scaffolded the repo (TypeScript, Playwright, ESLint, Prettier), drafted the app spec, listed what to reuse from the earlier PayFlow.
- **Surprised:** the earlier repo's hardest bugs were all third-party behavior (a Cloudflare challenge, empty 200 responses), which is the best argument for owning the system under test.
- **Next:** align with the v1 plan, then the schema and seed data.

## 2026-11-17

- **Did:** aligned the repo with the v1 plan (Dec 20 scope): two users who own their payments, token auth, required idempotency keys, a fake processor, money rules; updated the README roadmap and ADR 0001.
- **Surprised:** _(fill in)_
- **Next:** Postgres schema and seed data with two users. Done when the seed loads.

## 2026-11-18

- **Did:** refund and list endpoints, the Docker Compose app service, and the framework core (config, typed client, fixtures, factory) with a first smoke test.
- **Surprised:** _(fill in)_
- **Next:** first CI workflow.

## 2026-12-01

- **Did:** first CI workflow: static checks and API tests on every PR.
- **Surprised:** _(fill in)_
- **Next:** lifecycle, validation, auth and idempotency tests.

## 2026-12-04

- **Did:** SonarCloud fixes in CI; lifecycle tests for refunds and a declined card; validation, auth error and idempotency tests; README update.
- **Surprised:** _(fill in)_
- **Next:** refund limits, authorization and database assertions.

## 2026-12-07

- **Did:** refund-limit and authorization tests; database assertions and the concurrent same-key test; checkout and dashboard pages, plus their SonarCloud fixes.
- **Surprised:** _(fill in)_
- **Next:** UI tests and faster CI.

## 2026-12-08

- **Did:** UI tests with page components; 4 shards with one merged report; a shard stalled 11 minutes on the browser install and got fixed the same night; README refresh; Gitleaks; risk tags, money edge cases and the coverage-by-risk script.
- **Surprised:** _(fill in)_
- **Next:** risk register and templates.

## 2026-12-15

- **Did:** SonarCloud fixes to the coverage script; risk register, PR template and AI review rubric; merged the risk-tags branch.
- **Surprised:** _(fill in)_
- **Next:** flaky-test ADR, postmortem, strategy, README.

## 2026-12-19

- **Did:** refund math moved into `planRefund()` with 6 Vitest unit tests in the Static checks job (3 go red when the limit check is broken); ADR 0001 revised; ADR 0002 flaky-test policy; Dec 8 postmortem; test strategy; README brought up to date.
- **Surprised:** _(fill in)_
- **Next:** walkthrough video and tag v1.0.0.

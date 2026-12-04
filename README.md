# PayFlow

**A QA automation project built around a small payments app, made to be tested the way a real payments team would test.**

> **Status: in active development. v1.0.0 is planned for Dec 20, 2026.** This README lists only what exists in the repo today. Planned work is marked as planned.

## Why this project exists

Payments are where quality failures cost the most: charging twice, refunding more than was captured, one customer seeing another customer's payment, or a ledger that disagrees with what the customer sees. PayFlow is a deliberately small payments API and UI, with a test framework built around it. The app is a prop. The framework, pipeline and risk model are the product.

The earlier version of PayFlow tested public demo sites. Its hardest failures came from third-party behavior the tests could not control, such as bot-protection challenges on CI runners and inconsistent API responses. This rebuild owns its system under test from end to end, down to the database, so every failure points at real code. The reasoning is in [ADR 0001](docs/adr/0001-stack-and-repo.md).

## What exists today

- **App spec** ([docs/spec.md](docs/spec.md)): four payment endpoints, two users who own their payments, required idempotency keys, a fake payment processor, an append-only ledger, and the five ledger rules the database tests will assert.
- **Payments API:** create, capture, refund and list, with token auth, per-user ownership, idempotency keys, row locks and an append-only Postgres ledger. One command starts it in Docker Compose.
- **Test framework:** Playwright and TypeScript, with fixtures (`userA`, `userB`, `anonymous`), a typed API client, a data factory, environment config and saved auth state.
- **API tests:** the payment lifecycle: create and capture (`@smoke`), a partial then full refund, and a declined card that returns `402` and is saved as declined.
- **CI** ([.github/workflows/pr.yml](.github/workflows/pr.yml)): every pull request runs lint, typecheck and format checks, then the API tests against a fresh Postgres, and uploads the HTML report.
- **Decision records** ([docs/adr/](docs/adr/)): why the project is built this way.

## Stack

TypeScript · Playwright · Node/Express · PostgreSQL · Docker Compose · GitHub Actions

## Roadmap to v1.0.0 (planned)

| Target | Milestone                                                                                                                                               |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dec 6  | API tests for validation, auth, idempotency, refund limits and authorization; SQL assertions on the ledger; concurrent same-key test; flaky-test policy |
| Dec 13 | Checkout and dashboard UI tests; tagged CI with 4 shards, one merged report, branch protection and a Gitleaks secret scan                               |
| Dec 20 | Risk register, money edge-case tests, coverage-by-risk report, test strategy, walkthrough video; v1.0.0                                                 |

## Run it

Needs Node 22+ and Docker.

```bash
npm install
npm run stack:up   # build and start Postgres + the API in Docker, wait until healthy (seeds on first run)
npm run check      # lint, typecheck and format check
```

The API is then on http://localhost:3000. Try it with one of the seeded local test tokens:

```bash
curl -X POST localhost:3000/api/payments \
  -H "Authorization: Bearer dev-token-user-a" -H "Idempotency-Key: try-1" \
  -H "Content-Type: application/json" -d '{"amount_cents":1500,"currency":"USD"}'
```

**Working on the app itself?** Run only the database with `npm run db:up`, then `npm run dev` (restarts on file changes). `npm run db:reset` gives you a fresh database. `npm run stack:down` stops everything.

**Run the tests** (with the stack running):

```bash
npm test           # a setup step checks both users' tokens, then the API tests run
npm run report     # open the HTML report
```

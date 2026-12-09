# PayFlow

**A QA automation project built around a small payments app, made to be tested the way a real payments team would test.**

> **Status: in active development. v1.0.0 is planned for Dec 20, 2026.** This README lists only what exists in the repo today. Planned work is marked as planned.

## Why this project exists

Payments are where quality failures cost the most: charging twice, refunding more than was captured, one customer seeing another customer's payment, or a ledger that disagrees with what the customer sees. PayFlow is a deliberately small payments API and UI, with a test framework built around it. The app is a prop. The framework, pipeline and risk model are the product.

The earlier version of PayFlow tested public demo sites. Its hardest failures came from third-party behavior the tests could not control, such as bot-protection challenges on CI runners and inconsistent API responses. This rebuild owns its system under test from end to end, down to the database, so every failure points at real code. The reasoning is in [ADR 0001](docs/adr/0001-stack-and-repo.md).

## What exists today

- **App spec** ([docs/spec.md](docs/spec.md)): four payment endpoints, two users who own their payments, required idempotency keys, a fake payment processor, an append-only ledger, and the five ledger rules the database tests will assert.
- **Payments API:** create, capture, refund and list, with token auth, per-user ownership, idempotency keys, row locks and an append-only Postgres ledger. One command starts it in Docker Compose.
- **Two pages:** `/checkout` and `/dashboard`. They call the API like any other client, so they can't bypass its rules. A hidden idempotency key in the checkout form means a double-submitted Pay button can't charge twice.
- **Test framework:** Playwright and TypeScript, with fixtures (`userA`, `userB`, `anonymous`, a read-only `db`, and the `checkout` and `dashboard` page components), a typed API client, a data factory, environment config and saved auth state.
- **34 tests at three levels**, tagged `@smoke` or `@regression`:

  | Level                           | Tests | What they cover                                                                                                                                                                                                                    |
  | ------------------------------- | ----- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | API ([tests/api](tests/api))    | 26    | The payment lifecycle; validation at both sides of every boundary; missing and invalid tokens; idempotent replays and key conflicts; refund limits; and authorization (another user's payment returns `404` and is left unchanged) |
  | Database ([tests/db](tests/db)) | 5     | What the API actually stored: ledger entries for capture, refunds and declines, and a **concurrency test** that sends 5 same-key requests at once and checks that exactly one payment and one ledger entry exist                   |
  | UI ([tests/ui](tests/ui))       | 3     | Paying through checkout, a validation error shown on the page, and a dashboard that shows only the signed-in user's payments                                                                                                       |

- **CI** ([.github/workflows/pr.yml](.github/workflows/pr.yml)): every pull request runs lint, typecheck and format checks once, then the whole suite on **4 parallel shards**, each with its own fresh Postgres and app. The shards' reports are merged into **one HTML report**. A full run takes about 1.5 minutes.
- **Branch protection on `main`:** every change goes through a pull request, and it can't merge until `Static checks` and `All tests passed` are green. Admins can't bypass it.
- **Decision records** ([docs/adr/](docs/adr/)): why the project is built this way.

## Stack

TypeScript · Playwright · Node/Express · PostgreSQL · Docker Compose · GitHub Actions

## Roadmap to v1.0.0 (planned)

| Target | Milestone                                                                                              |
| ------ | ------------------------------------------------------------------------------------------------------ |
| Dec 12 | Gitleaks secret scan as a required check                                                               |
| Dec 15 | Risk register with a traceability table, `@risk:` tags, money edge-case tests, coverage-by-risk report |
| Dec 20 | Flaky-test policy (ADR) and a CI incident postmortem, test strategy, walkthrough video; v1.0.0         |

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
npm run browsers:install   # once: downloads Chromium for the UI tests
npm test                   # a setup step signs in both users, then the API, database and UI tests run
npm run report             # open the HTML report
```

To run one level: `npm run test:api`, `npm run test:db` or `npm run test:ui`.

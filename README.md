# PayFlow

[![PR checks](https://github.com/developedbydmac/payflow/actions/workflows/pr.yml/badge.svg)](https://github.com/developedbydmac/payflow/actions/workflows/pr.yml)

**A QA automation project built around a small payments app, made to be tested the way a real payments team would test.**

> **Status: in active development. v1.0.0 is planned for Dec 20, 2026.** This README lists only what exists in the repo today. Planned work is marked as planned.

## 60-second tour

- **What can go wrong:** [the risk register](docs/risk-register.md) lists the 7 failures that would cost money or leak data, and the tests that cover each one.
- **The hardest tests:** [the concurrency tests](tests/db/concurrency.spec.ts) fire duplicate and racing requests at once and check what the database stored. The refund test was proven to fail with the row lock removed.
- **The pipeline:** every pull request runs 42 Playwright tests on 4 shards and 6 unit tests, in about 1.5 minutes, with one merged report and a coverage-by-risk table.
- **How it's run:** [the test strategy](docs/test-strategy.md), [the flaky-test policy](docs/adr/0002-flaky-test-policy.md) and [a real CI postmortem](docs/postmortems/2026-12-08-slow-browser-install.md).

## Why this project exists

Payments are where quality failures cost the most: charging twice, refunding more than was captured, one customer seeing another customer's payment, or a ledger that disagrees with what the customer sees. PayFlow is a deliberately small payments API and UI, with a test framework built around it. The app is a prop. The framework, pipeline and risk model are the product.

The earlier version of PayFlow tested public demo sites. Its hardest failures came from third-party behavior the tests could not control, such as bot-protection challenges on CI runners and inconsistent API responses. This rebuild owns its system under test from end to end, down to the database, so every failure points at real code. The reasoning is in [ADR 0001](docs/adr/0001-stack-and-repo.md).

## What exists today

- **App spec** ([docs/spec.md](docs/spec.md)): four payment endpoints, two users who own their payments, required idempotency keys, a fake payment processor, an append-only ledger, and the five ledger rules the database tests will assert.
- **Payments API:** create, capture, refund and list, with token auth, per-user ownership, idempotency keys, row locks and an append-only Postgres ledger. One command starts it in Docker Compose.
- **Two pages:** `/checkout` and `/dashboard`. They call the API like any other client, so they can't bypass its rules. A hidden idempotency key in the checkout form means a double-submitted Pay button can't charge twice.
- **Test framework:** Playwright and TypeScript, with fixtures (`userA`, `userB`, `anonymous`, a read-only `db`, and the `checkout` and `dashboard` page components), a typed API client, a data factory, environment config and saved auth state.
- **48 tests at four levels.** The 42 Playwright tests are tagged `@smoke` or `@regression`, and each one names the risks it covers (`@risk:R1` to `@risk:R7`):

  | Level                           | Tests | What they cover                                                                                                                                                                                                               |
  | ------------------------------- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
  | Unit ([tests/unit](tests/unit)) | 6     | The refund math as a pure function: what's left, "refund the rest", one cent over, and partial versus full refund (Vitest)                                                                                                    |
  | API ([tests/api](tests/api))    | 32    | The payment lifecycle; validation at both sides of every boundary; tokens; idempotency; refund limits; authorization (another user's payment returns `404`); money edge cases such as a second capture and the maximum amount |
  | Database ([tests/db](tests/db)) | 7     | What the API actually stored: ledger entries, and concurrency tests for same-key creates, double capture and racing refunds                                                                                                   |
  | UI ([tests/ui](tests/ui))       | 3     | Paying through checkout, a validation error shown on the page, and a dashboard that shows only the signed-in user's payments                                                                                                  |

- **Risk register and coverage by risk** ([docs/risk-register.md](docs/risk-register.md)): 7 risks with impact, likelihood and a traceability table. After every CI run, `npm run coverage:risk` prints each risk's tests, layers and pass, fail or flaky status on the run's Summary page.
- **CI** ([.github/workflows/pr.yml](.github/workflows/pr.yml)): every pull request runs lint, typecheck, format checks and the unit tests once, a Gitleaks secret scan over the full history, then the whole suite on **4 parallel shards**, each with its own fresh Postgres and app. The shards' reports are merged into **one HTML report**. A full run takes about 1.5 minutes.
- **Branch protection on `main`:** every change goes through a pull request, and it can't merge until `Static checks`, `Secret scan` and `All tests passed` are green. Admins can't bypass it.
- **Quality process:** a [test strategy](docs/test-strategy.md), a [flaky-test policy](docs/adr/0002-flaky-test-policy.md), a [CI postmortem](docs/postmortems/2026-12-08-slow-browser-install.md), a [PR template](.github/pull_request_template.md) that asks which risks a change touches, and an [AI review rubric](docs/ai-review-rubric.md) every AI-written change passes before it's kept.
- **Decision records** ([docs/adr/](docs/adr/)): why the project is built this way.

## How it fits together

```mermaid
flowchart LR
  subgraph Tests["Tests (TypeScript)"]
    U["Unit tests (6, Vitest)"]
    API["API tests (32)"]
    DB["Database tests (7)"]
    UI["UI tests (3)"]
  end
  UI -->|"browser: /checkout, /dashboard"| App
  API -->|"HTTP + bearer token"| App
  U -->|"refund math"| Routes
  subgraph App["PayFlow app (Node/Express)"]
    Routes["Payments API"] --> Proc["Fake processor"]
    Pages["Server-rendered pages"] --> Routes
  end
  App -->|"one transaction + row lock"| PG[("Postgres 16<br/>payments, ledger")]
  DB -->|"read-only SQL checks"| PG
  subgraph CI["GitHub Actions on every PR"]
    S["Static checks + unit tests"] --- G["Secret scan"] --- Sh["4 test shards"] --> R["Merged report + coverage by risk"]
  end
```

## Stack

TypeScript · Playwright · Vitest · Node/Express · PostgreSQL · Docker Compose · GitHub Actions

## Roadmap to v1.0.0

| Target | Milestone                                                                                              | Status  |
| ------ | ------------------------------------------------------------------------------------------------------ | ------- |
| Dec 12 | Gitleaks secret scan as a required check                                                               | Done    |
| Dec 15 | Risk register with a traceability table, `@risk:` tags, money edge-case tests, coverage-by-risk report | Done    |
| Dec 19 | Unit tests for the refund math, flaky-test ADR, CI postmortem, test strategy                           | Done    |
| Dec 20 | Walkthrough video; tag v1.0.0                                                                          | Planned |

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

To run one level: `npm run test:api`, `npm run test:db` or `npm run test:ui`. The unit tests need no stack: `npm run test:unit`.

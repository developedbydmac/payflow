# Test strategy

## What we're protecting

PayFlow moves money, so the strategy starts from what would hurt most: charging twice, refunding more than was captured, one user seeing another's payment, a ledger that disagrees with the payment, bad input getting through, money edge cases, and a checkout that can't be completed. Those are risks R1 to R7 in [the risk register](risk-register.md). Every Playwright test carries at least one `@risk:` tag, and every high-impact risk needs at least 3 tests across at least 2 layers, unless one layer is the only place it can be seen (R3, the ledger).

## Layers, and what each one owns

| Layer    | Tests | Tool       | Owns                                                                                                         | Why this many                                                                       |
| -------- | ----- | ---------- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| Unit     | 6     | Vitest     | Pure logic: the refund math (what's left, "refund the rest", partial or full)                                | Only a few lines of the app are pure logic; everything else depends on the database |
| API      | 32    | Playwright | Business rules: lifecycle, validation boundaries, auth, ownership (`404` not `403`), idempotency, refunds    | Fast, no browser, and the API is where every rule is enforced                       |
| Database | 7     | Playwright | What was actually stored: ledger entries, and concurrency (same-key creates, double capture, racing refunds) | A response can say `captured` while the ledger is wrong; only the database shows it |
| UI       | 3     | Playwright | That a person can pay, sees a validation error, and sees only their own payments                             | The pages are thin clients of the API, so the UI only proves the wiring             |

Unit tests support R2 and R6 but aren't counted in the coverage-by-risk report, which reads Playwright results only. See [ADR 0001](adr/0001-stack-and-repo.md).

## How tests are designed

- **Boundaries:** both sides of every limit (1 and 1,000,000 cents; 0, -1, 10.5 and strings rejected).
- **State transitions:** every allowed move in the status flow, and the refused ones (second capture, refunding an uncaptured or declined payment, refunding after a full refund).
- **Negative and security cases:** missing or bad tokens, another user's payment, reused keys.
- **Concurrency:** parallel requests against one payment, proven to fail with the row lock removed.
- **State over response:** where a side effect matters, the test checks the database directly.

## Data and environments

- Each test creates its own data through the payment factory and fixtures (`userA`, `userB`, `anonymous`, read-only `db`) and checks it by ID. No test depends on seed data or test order.
- Local: Docker Compose starts Postgres 16 and the app. CI: each of 4 shards gets its own fresh Postgres and app.

## When a change can merge

Branch protection on `main` requires three checks, and admins can't bypass them:

- **Static checks:** lint, typecheck, format, and the unit tests.
- **Secret scan:** Gitleaks over the full history.
- **All tests passed:** all 4 shards green, merged into one HTML report.

Also on every run, but not blocking:

- **Coverage by risk** on the run's Summary page. It fails only on a `@risk:` tag that isn't in the register; a high risk under its target is a warning.
- **SonarCloud** code analysis.

Every PR uses the [PR template](../.github/pull_request_template.md), which asks which risks it touches.

## Tags

- `@smoke`: the few tests that prove the app works at all. `@regression`: everything else. Today both run together; `@smoke` is ready for a post-deploy check.
- `@risk:R1` to `@risk:R7`: `npx playwright test --grep @risk:R2-over-refund` runs one risk's tests.

## Flaky tests

One retry in CI, never locally. A pass on retry is a flake: open the trace, then fix it or file it. Full policy: [ADR 0002](adr/0002-flaky-test-policy.md).

## AI-written code

Every AI-written test or change passes the five questions in [the AI review rubric](ai-review-rubric.md) before it's kept, and [the AI log](ai-log.md) records what was changed or rejected.

## Out of scope for v1

- Load and performance testing.
- Cross-browser and mobile: UI tests run on Desktop Chrome only.
- Security testing beyond the secret scan, auth and ownership tests.
- Real payment processors: the processor is fake by design (amount 666 declines).

## Exit criteria for v1.0.0

All gates green on `main`, every high risk meets its coverage target or has a written reason, the flaky-test ADR and CI postmortem are merged, and the README matches what exists.

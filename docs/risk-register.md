# Risk register

What can go wrong in PayFlow, how bad it would be, and which tests would catch it. The risk IDs are the `@risk:` tags on the tests; `framework/risks.ts` defines them, and `npm run coverage:risk` checks this register against the latest test run.

**Target:** every high-impact risk has at least 3 tests across at least 2 layers (API, database, UI), unless a single layer is the only place the risk can be seen.

## Risks

| ID  | Risk                                           | Impact | Likelihood | Why it could happen                                                                                | What prevents it in the app                                                                   | Layers  | Tests |
| --- | ---------------------------------------------- | ------ | ---------- | -------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------- | ----- |
| R1  | A duplicate request charges twice              | H      | Medium     | Client retries, double-clicks and network timeouts send the same create more than once             | Required `Idempotency-Key`; `UNIQUE (user_id, idempotency_key)` with `ON CONFLICT DO NOTHING` | api, db | 6     |
| R2  | A refund exceeds the captured amount           | H      | Medium     | Two refunds race, or the "remaining" arithmetic is wrong                                           | Row lock (`SELECT ... FOR UPDATE`), remaining-amount check, CHECK constraint as a backstop    | api, db | 7     |
| R3  | The ledger disagrees with the payment state    | H      | Low        | A code change updates the payment but forgets or duplicates its ledger entry                       | Payment update and ledger insert in one transaction; append-only ledger                       | db      | 6     |
| R4  | A user reads or changes another user's payment | H      | Medium     | A new query or endpoint forgets the owner check                                                    | Owner check in every `WHERE` clause; another user's payment returns `404`, not `403`          | api, ui | 5     |
| R5  | A bad token or body is accepted                | H      | Medium     | Validation misses a field, a type or a header format                                               | Token check on every `/api` route; field validation with a shared error format                | api, ui | 7     |
| R6  | Money edge cases are mishandled                | H      | Medium     | Off-by-one limits, decimals, zero or negative amounts, a second capture, capturing a declined card | Integer cents only; limits 1 to 1,000,000; status checks before capture and refund            | api, db | 16    |
| R7  | A user can't complete checkout                 | H      | Low        | A page change breaks the form or its call to the API                                               | The page is a thin client of the API; every interactive element has a `data-testid`           | api, ui | 3     |

**Impact** is what it costs if it happens: every risk here is High, because each one either moves money wrongly, leaks another customer's data, or stops payments. **Likelihood** is how easily a normal code change could cause it: Medium where a single missed line would do it, Low where it needs a bigger mistake.

**R3 is tested at one layer on purpose.** The ledger isn't exposed by any endpoint or page, so the database is the only place it can be checked. `framework/risks.ts` records that reason, and the coverage script prints it instead of a plain warning.

## Traceability

Every test name below exists in the suite (`npx playwright test --list --grep @risk:<id>`). A test can cover more than one risk.

### R1 · A duplicate request charges twice

| Layer | File                                   | Test                                                          |
| ----- | -------------------------------------- | ------------------------------------------------------------- |
| api   | `tests/api/idempotency.spec.ts`        | the same key and body returns the original payment            |
| api   | `tests/api/idempotency.spec.ts`        | the same key with a different body is refused                 |
| api   | `tests/api/idempotency.spec.ts`        | two users can use the same key independently                  |
| api   | `tests/api/payment-validation.spec.ts` | rejects a missing Idempotency-Key                             |
| db    | `tests/db/concurrency.spec.ts`         | 5 concurrent creates with one key store exactly one payment   |
| db    | `tests/db/ledger.spec.ts`              | the same key twice stores one payment and one authorize entry |

### R2 · A refund exceeds the captured amount

| Layer | File                                  | Test                                                                    |
| ----- | ------------------------------------- | ----------------------------------------------------------------------- |
| api   | `tests/api/money-edge-cases.spec.ts`  | a refund with no amount refunds exactly what is left                    |
| api   | `tests/api/payment-lifecycle.spec.ts` | user can partially then fully refund a captured payment                 |
| api   | `tests/api/refunds.spec.ts`           | a refund over the captured amount is refused                            |
| api   | `tests/api/refunds.spec.ts`           | a refund after a full refund is refused                                 |
| api   | `tests/api/refunds.spec.ts`           | an uncaptured payment cannot be refunded                                |
| db    | `tests/db/concurrency.spec.ts`        | 3 concurrent refunds never refund more than was captured                |
| db    | `tests/db/ledger.spec.ts`             | refund entries add up to refunded_cents and never exceed captured_cents |

### R3 · The ledger disagrees with the payment state

| Layer | File                           | Test                                                                    |
| ----- | ------------------------------ | ----------------------------------------------------------------------- |
| db    | `tests/db/concurrency.spec.ts` | 2 concurrent captures of one payment capture it once                    |
| db    | `tests/db/concurrency.spec.ts` | 3 concurrent refunds never refund more than was captured                |
| db    | `tests/db/ledger.spec.ts`      | a capture writes exactly one authorize and one capture entry            |
| db    | `tests/db/ledger.spec.ts`      | refund entries add up to refunded_cents and never exceed captured_cents |
| db    | `tests/db/ledger.spec.ts`      | a declined capture writes no capture entry                              |
| db    | `tests/db/ledger.spec.ts`      | the same key twice stores one payment and one authorize entry           |

### R4 · A user reads or changes another user's payment

| Layer | File                              | Test                                                      |
| ----- | --------------------------------- | --------------------------------------------------------- |
| api   | `tests/api/authorization.spec.ts` | another user cannot capture someone else's payment        |
| api   | `tests/api/authorization.spec.ts` | another user cannot refund someone else's payment         |
| api   | `tests/api/authorization.spec.ts` | another user's list never includes someone else's payment |
| api   | `tests/api/idempotency.spec.ts`   | two users can use the same key independently              |
| ui    | `tests/ui/dashboard.spec.ts`      | the dashboard shows only the signed-in user's payments    |

### R5 · A bad token or body is accepted

| Layer | File                                   | Test                                        |
| ----- | -------------------------------------- | ------------------------------------------- |
| api   | `tests/api/auth.spec.ts`               | rejects a request with no token             |
| api   | `tests/api/auth.spec.ts`               | rejects an unknown token                    |
| api   | `tests/api/auth.spec.ts`               | rejects a valid token in a malformed header |
| api   | `tests/api/payment-validation.spec.ts` | rejects currency JPY                        |
| api   | `tests/api/payment-validation.spec.ts` | rejects currency usd (lowercase)            |
| api   | `tests/api/payment-validation.spec.ts` | rejects a missing Idempotency-Key           |
| ui    | `tests/ui/checkout.spec.ts`            | an invalid amount shows an inline error     |

### R6 · Money edge cases are mishandled

| Layer | File                                   | Test                                                                |
| ----- | -------------------------------------- | ------------------------------------------------------------------- |
| api   | `tests/api/money-edge-cases.spec.ts`   | a second capture is refused                                         |
| api   | `tests/api/money-edge-cases.spec.ts`   | a declined payment cannot be captured again                         |
| api   | `tests/api/money-edge-cases.spec.ts`   | a refund of -1 is rejected as invalid input                         |
| api   | `tests/api/money-edge-cases.spec.ts`   | a refund of 10.5 is rejected as invalid input                       |
| api   | `tests/api/money-edge-cases.spec.ts`   | a refund with no amount refunds exactly what is left                |
| api   | `tests/api/money-edge-cases.spec.ts`   | the maximum amount can be captured and fully refunded               |
| api   | `tests/api/payment-lifecycle.spec.ts`  | a declined card returns 402 and the payment is recorded as declined |
| api   | `tests/api/payment-validation.spec.ts` | rejects amount 0                                                    |
| api   | `tests/api/payment-validation.spec.ts` | rejects amount -1                                                   |
| api   | `tests/api/payment-validation.spec.ts` | rejects amount 10.5                                                 |
| api   | `tests/api/payment-validation.spec.ts` | rejects amount "abc"                                                |
| api   | `tests/api/payment-validation.spec.ts` | rejects amount 1,000,001                                            |
| api   | `tests/api/payment-validation.spec.ts` | accepts amount 1                                                    |
| api   | `tests/api/payment-validation.spec.ts` | accepts amount 1000000                                              |
| api   | `tests/api/refunds.spec.ts`            | a refund of 0 is rejected as invalid input                          |
| db    | `tests/db/concurrency.spec.ts`         | 2 concurrent captures of one payment capture it once                |

### R7 · A user can't complete checkout

| Layer | File                                  | Test                                     |
| ----- | ------------------------------------- | ---------------------------------------- |
| api   | `tests/api/payment-lifecycle.spec.ts` | user can create and capture a payment    |
| ui    | `tests/ui/checkout.spec.ts`           | a user can pay and sees the confirmation |
| ui    | `tests/ui/checkout.spec.ts`           | an invalid amount shows an inline error  |

## Known gaps

These are known and accepted for v1, not forgotten:

- **A double-clicked Pay button is not tested in the UI.** The hidden idempotency key in the checkout form should make the second submit return the same payment (R1), and the API-level replay test covers the mechanism, but no test clicks twice.
- **The database CHECK constraint doesn't catch a lost update.** With the refund's row lock removed, three concurrent refunds all succeeded and the payment recorded only one of them, without breaking any constraint. Only the row lock and the concurrent-refund test stop this (R2, R3).
- **Out of scope for v1:** token expiry and rotation, rate limiting, currencies other than USD, and a real payment processor.

## Keeping it current

- A new test that covers a risk gets the matching tag from `framework/risks.ts` (`{ tag: ['@regression', risk.overRefund] }`).
- A new risk goes in `framework/risks.ts` and in this file, in the same PR.
- After a test run, `npm run coverage:risk` shows each risk's tests, layers and status, and flags any high risk under the target. In CI it runs on every PR and appears on the run's Summary page.

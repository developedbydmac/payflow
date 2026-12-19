# ADR 0002: Flaky-test policy

- **Status:** Accepted
- **Date:** 2026-12-19

## Context

The suite runs on 4 parallel shards in CI, each with its own Postgres and app. A test that fails once and then passes looks like noise. If it gets ignored, it hides real bugs (race conditions, leftover data, ordering) and teaches everyone to re-run until green.

The earlier repo (`payflow-qa`) lost time calling failures "flaky" when the real cause was outside the code under test (Cloudflare challenges, empty `200` responses). That lesson carries over: look at the trace before calling anything flaky.

What the config already does:

- `retries: 1` in CI only, 0 locally, so a local failure is never hidden.
- `trace: 'on-first-retry'` and `screenshot: 'only-on-failure'`, so every retried test leaves evidence.
- `forbidOnly` in CI, so a stray `test.only` can't shrink the suite.
- `fail-fast: false` on the shard matrix, so one bad shard doesn't hide the others.
- `All tests passed` is the one test check branch protection needs, and it's red if any shard failed or was cancelled.
- The coverage-by-risk table on each run's Summary page marks any risk whose tests were flaky.

## Decision

1. **Definition.** A test is flaky when it fails and then passes on retry with no code change. Playwright marks it "flaky" in the merged HTML report.
2. **Trace first.** Before calling a test flaky, open its trace from the retry. If the cause is our code, our data setup or our CI setup, it's a bug, not a flake, and it gets fixed like one.
3. **A pass on retry is reported, not ignored.** The PR can still go green, but the flaky test gets a GitHub issue before the next merge, with the trace and the shard it ran on.
4. **No silent skips.** A flaky test is never deleted or loosened to get a green run. If it has to come out, it gets `test.fixme()` with a link to its issue, for at most 14 days, and the issue names the `@risk:` tag that loses coverage while it's out.
5. **Retries stay at 1.** Raising retries to make a test pass is not a fix.
6. **Tests own their data.** Each test creates what it needs through the factory and fixtures and checks it by ID, so shard order can't change the result. Idempotency keys are unique per test.

## Consequences

- Flaky tests become visible work with an owner, instead of a re-run habit.
- One retry costs a little time on a real failure, and it buys a trace for every flake.
- A quarantined test is a known gap in a named risk, written down where a reviewer can see it.
- Video stays off (`docs/reuse-from-v1.md`): it costs too much in CI, and traces cover the need.

## Record so far

No flakes yet: 47 test jobs across 20 CI runs (Dec 1 to Dec 16, 2026) all passed on the first try. The one CI incident so far was a slow browser install, not a test: see [the Dec 8 postmortem](../postmortems/2026-12-08-slow-browser-install.md).

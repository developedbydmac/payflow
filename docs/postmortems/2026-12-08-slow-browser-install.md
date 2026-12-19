# Postmortem: one CI shard stalled 11 minutes installing OS packages

- **Date:** Monday, Dec 8, 2026
- **Severity:** Low. CI only; no app, user or data impact.
- **Status:** Resolved the same day (PR #14)

## Summary

On the first CI run of PR #13 (4 test shards merged into one report), shard 3 spent 11 minutes 31 seconds in the "Install the browser for UI tests" step. The Chromium download itself takes about 6 seconds. The time went to `apt`, which `playwright install --with-deps` runs to add Chrome's OS libraries, while the Ubuntu mirror served about 52 kB/s. The run took 12 minutes 46 seconds instead of the usual 1.5 or so.

## Impact

- PR feedback took 12 min 46 s instead of about 1.5 minutes.
- Shard 3 passed, slowly. Its tests themselves took 3 seconds.
- Shards 1 and 4 finished in about 1.5 minutes, shard 2 in about 2.5.

## Timeline (Dec 8, Eastern time)

- 2:07 PM: run starts on PR #13.
- 2:08 PM: shard 3 starts the browser install step.
- 2:19 PM: the step finishes; shard 3's tests run in 3 seconds.
- 2:20 PM: merged report job finishes; the run is green.
- 9:08 PM: PR #13 merged.
- 9:20 PM: fix committed on `ci/faster-browser-install`.
- 9:23 PM: PR #14 merged. Its run took about 1.5 minutes.

## Root cause

`npm run browsers:install` ran `playwright install --with-deps chromium`. `--with-deps` calls `apt-get` for Chrome's system libraries, so every shard depended on an Ubuntu mirror outside our control. The `ubuntu-latest` runner image already has those libraries, so the apt step added risk and no value. The step also had no timeout of its own, so a slow mirror could hold the shard until the 15-minute job limit.

## What changed (PR #14)

1. Dropped `--with-deps`: `browsers:install` is now `playwright install chromium`.
2. Gave the install step `timeout-minutes: 3`, so a slow download fails fast and visibly.
3. Wrote the reason into the workflow comment, including the trade-off: if a future runner image lacks a library, Playwright fails at launch with "Host system is missing dependencies".

## What went well, and what didn't

- **Went well:** `fail-fast: false` let the other shards finish and report, and the job timings pointed straight at one step.
- **Didn't:** one slow external mirror could stall the whole PR, and nothing timed out early.
- **Rejected idea:** caching the browser. The log showed the download took 6 seconds, so a cache would have fixed nothing (see `docs/ai-review-rubric.md`).

## Follow-ups

- [x] Watch the next runs for "Host system is missing dependencies". None in the 8 runs since (Dec 9 to Dec 16).

## Takeaway

Every network call in CI is a dependency we don't control. Keep each one small, give it a timeout, and write down why it's there.

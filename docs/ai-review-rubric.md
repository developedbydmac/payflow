# AI review rubric

Much of PayFlow's code was written with an AI pair programmer. Every AI-written test or change is reviewed against these five questions before it's kept. A "no" means it's changed or rejected, and `docs/ai-log.md` records which and why.

## The five questions

| #   | Question                                                    | What "yes" looks like                                                                                                 | Common AI failure                                                                              |
| --- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| 1   | **What risk does it cover?**                                | It maps to a risk in `docs/risk-register.md` and carries that `@risk:` tag.                                           | A test that exercises code but protects nothing anyone cares about.                            |
| 2   | **Would it fail if the feature broke?**                     | It has been seen failing: the rule was removed or the value changed, and the test went red for the right reason.      | Assertions so loose they pass either way, such as checking only that a response has a body.    |
| 3   | **Does it assert on state, not only the response or page?** | Where a side effect matters (a ledger entry, a count, another user's data unchanged), the test checks it directly.    | Trusting `status: 'captured'` in the response without checking what was stored.                |
| 4   | **Is its data isolated?**                                   | It creates its own data through a factory and fixture, checks it by ID, and never depends on seed data or test order. | Querying "the latest payment", truncating tables, or relying on what another test left behind. |
| 5   | **Can I explain every line?**                               | The reviewer can say why each line is there, what each assertion proves, and what would make it fail.                 | Waits, retries or helpers added "to make it pass" that nobody can justify.                     |

## How it's used

1. **Before keeping AI-written code:** run through the five questions. Question 2 is the one AI gets wrong most often, so prove it by breaking the code once.
2. **In the PR:** the PR template's checklist links here.
3. **In the log:** `docs/ai-log.md` records what was asked, what was kept, and what was changed or rejected, with the question that failed.

## Examples from PayFlow

- **Question 2, a race test proven to fail:** the concurrent-refund test was run with the refund's row lock removed. It failed, `[201, 201, 201]` instead of `[201, 201, 409]`, so it's known to catch the bug it's named after.
- **Question 3, state over response:** if the capture forgot its ledger entry, every API test would still pass, because the response says `captured`. The ledger tests in `tests/db/` exist for that reason.
- **Question 5, a rejected first idea:** when CI got slow, the first suggestion was to cache the browser. The job log showed the browser download took 6 seconds and the slow part was elsewhere, so that change was never made.

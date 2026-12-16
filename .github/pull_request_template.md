## What changed

<!-- One or two sentences: what this PR does and why. -->

## Risks touched

<!-- IDs from docs/risk-register.md, e.g. R2 (over-refund). Write "none" for docs or tooling. -->

## Tests

<!-- Tests added or changed, and the @risk tags they carry. If none, say why. -->

## How to verify

<!-- What a reviewer can run or click to see it work. -->

## Checklist

- [ ] `npm run check` is green
- [ ] New or changed tests carry a `@risk:` tag from `framework/risks.ts`
- [ ] Every new test was seen failing for the right reason at least once
- [ ] No test builds its own login or data (fixtures and factories only)
- [ ] AI-written code has a row in `docs/ai-log.md`, and passes `docs/ai-review-rubric.md`
- [ ] The README and docs claim nothing that doesn't exist and pass

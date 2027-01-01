# Review 04: one History with Reading colours

Commit 68839da. Read-only review of the source and tests; nothing was built or run.

## 1. minor: no test notices if a Reading's colour marker is wrong or missing

`web/tests/browser/water-tests.spec.ts:434` checks the rows' text only, and `web/src/reading.test.ts` checks only the step number. Nothing covers `web/src/screens/tank-history.tsx:167-173`, where the step becomes a colour.

Seen when: the token name in `--color-${key}-${step}` is mistyped or a token is dropped from the build. The marker turns transparent and every test still passes, although the colours are the point of the ticket.

Fix: in the merged History test, check the ammonia 0.5 marker's computed background is `rgb(169, 205, 76)` (step 3), and that the Temperature Reading has no marker.

## Old log tests: nothing lost

Compared every changed assertion with the version before this commit. No test was dropped: one WaterTest case was rewritten and one was added, and the five changed specs have as many `expect` calls as before or more.

- **Loading, failing and retrying one log** (rewritten) used to be checked for WaterTests only. It now covers both logs, with the other log's entries staying on screen.
- **Edit, Delete, Cancel, Escape, focus return, focus after deletion, double-click, offline, lost responses and entries removed elsewhere** keep their assertions; the tests only open More first.
- **Trend** cases keep their assertions: same-day order, remembered choice, reset per Tank and fallback.
- **Empty messages** changed to the spec's single message.

No other findings in the merge order, colour steps, accessible names, deletion or documents.

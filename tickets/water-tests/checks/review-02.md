# Review 02 — commit 2e1e251

## Finding 1 — P1: Refresh the log before asking the User to retry an unconfirmed save

Location: `web/src/screens/log-water-test.tsx:135` (the “check the log” link), with `web/src/session.ts:25` (`staleTime: 30_000`).

When the User opens the form from a recently loaded Tank screen, the WaterTest query remains fresh in the cache. If the POST persists but its response is lost, the form correctly says the outcome is unknown, but following “check the log” returns to the fresh cached history without a GET. The newly stored WaterTest is absent, so the User is encouraged to submit it again and create a duplicate. The failure path must invalidate/refetch the Tank's WaterTest history before presenting it as the check for an unknown outcome. This violates the spec's duplicate-prevention requirement for unconfirmed saves. The added browser case aborts the POST before forwarding, so it does not cover a persisted POST with a lost response and a previously cached history.

Verification: reproduced with the installed TanStack Query using the session's exact 30-second freshness configuration and a new `QueryObserver` for the same Tank query after a simulated persisted write with a lost response. Result: `{"serverCount":1,"visibleCount":0,"getRequests":1}`. Remounting does not request the updated log. Exact changed-line location: `web/src/screens/log-water-test.tsx:131`.

## Remaining review

No additional findings in this commit's blank/zero handling, finite/non-negative Reading validation, Celsius/Fahrenheit minimum and round-trip conversion, local default/date-only formatting, Tank-keyed forms and history queries, confirmed-save refreshes, independent initial history failure/retry states, or the existing WaterChange route and save confirmation changes. Server-side date validation remains authoritative, as documented. The focused temperature suite passed (3 tests) under Node 24.11.1. No source files were edited; no complete API/browser suite was repeated during this review.

Verdict: changes requested. Blocking findings: 1. Total findings: 1.

## Recheck — commit 823aafa14356066379186701c5aa18441b533f16

Finding 1 is resolved. Against ticket 02 and the spec's unconfirmed-save requirement, the mutation now awaits `onSettled` invalidation/refetch of the Tank prefix (including inactive WaterTest history) and the exact Dashboard key for unknown outcomes before exposing the check-log feedback. The `refetchType: "all"` refreshes a recently cached history even while the form has no history observer. Validation errors skip the refresh; confirmed saves retain the history prefetch and confirmation navigation. No new findings in this fix.

The new regression exercises the missing failure case: it primes the empty history through app navigation, forwards a POST to the real API, verifies 201, then aborts only the browser response. Following “check the log” shows exactly one committed entry and the updated Tank summary; the Dashboard summary also updates and the POST count remains one.

Independent verification on Node 24.11.1 with isolated MongoDB on port 27039: `npm run build:web` passed. `MONGO_BROWSER_URL=mongodb://127.0.0.1:27039/fishtank_browser npm run test:browser --workspace web -- --grep 'a committed but unconfirmed WaterTest'` passed all three selected/dependency tests (two auth checks and the lost-response regression). No complete API/browser suite was repeated in this narrow recheck. No source files were edited.

Recheck verdict: approved. Remaining blocking findings: 0. Remaining total findings: 0.

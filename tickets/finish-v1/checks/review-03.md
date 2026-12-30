# Review 03: commit 3662f35

## Findings

1. **Minor: the log forms still open for a Tank whose delete committed but lost its reply.** `web/src/screens/log-water-change.tsx` and `log-water-test.tsx` test `if (tank.data)` before the error. An unconfirmed delete calls `refreshTankLogs`, whose 404 leaves the old Tank data in the cache. A save that gets a 404 does the same.
   Scenario: log a WaterChange, open Edit Tank, delete it with the reply lost, follow "Check your Tanks", then press Back to the earlier `/tanks/:id/water-change`. The form for the deleted Tank appears instead of "Tank not found". Saving there gives a misleading "may or may not have been recorded". Nothing is written, because the API returns 404.
   `tank-detail.tsx` got a 404 check for this case; these two screens did not. `tank-edit.spec.ts` checks all four old links only after a confirmed delete, and only the detail link after a lost one. Found by reading; not run.

2. **Minor: no test proves that an open Tank form ignores a background refetch bringing different values.** The code is right: `original` and `shownVolume` are pinned with `useState` in `tank-form.tsx`. But if `original` became the live `tank` prop, every test in `tank-edit.spec.ts` should still pass, because none lands different server values before a first save. WaterTests have this test ("compares with the values first shown, not a background refetch").
   Scenario: a later change (ticket 04 edits this comparison) reads the live Tank. Another device sets Volume from 40 to 50 and a focus refetch lands. An untouched "40" is then seen as changed, and a name-only save writes the Volume back to 40, with tests green.

## Checked, no defect found (by reading; no tests run)

- Litres: an untouched Volume sends the original number in L, US gal and UK gal, on a first save, on send-all, and after typing the shown number back.
- Saves: a fetch in flight is cancelled by the refresh after a save. A 400 does not switch to send-all; any other failure does, and never switches back. Double clicks are blocked by the synchronous guard, and typed values stay after every non-401 failure.
- Ownership: every read, update and cascade step is scoped to the User; PATCH stays strict.
- Partial delete: the Tank goes last and a second delete finishes the job. The API test fails the second step and proves both.
- Cache after a confirmed delete: queries are removed only once the Dashboard has replaced the edit screen, so nothing refetches the deleted Tank.
- `DeleteLogEntry`: messages, focus, Escape, Cancel, refresh order, 404 handling and retry match the behaviour before the extraction.

Totals: 0 blockers, 0 important, 2 minor.

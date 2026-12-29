# Ticket 03 independent review

Reviewed commit `cae9a84` against ticket 03, the log-corrections spec (including Discovered) and AGENTS.md. No blockers.

## Findings

1. **Minor: the recorded checks ran on a Node major the project does not use.** `docs/status.md:77` records Node 26.15.1. CI and the Dockerfile use Node 24, and tickets 01 and 02 were checked on 24.11.1, so a failure specific to 24 would not have shown in that evidence. I reran the API, frontend and browser suites on 24.11.1 and they pass; correct the row.

2. **Minor: same-day entries with different values can look identical in the delete confirmation.** `web/src/screens/water-test-log.tsx:27` (`format`), used by the row, the button names and the dialog. Reproduced: log nitrate 19.6 and 20.4 on 2 Nov, then press Delete on each. Both dialogs say "2 Nov 2026 — Nitrate 20 ppm". The keeper cannot tell which one they are permanently removing. The spec asks for entry values when needed to distinguish same-day rows. The request does target the pressed row.

3. **Minor: editing an entry resets the Trend selection.** `web/src/screens/water-test-trend.tsx:27`. Reproduced: two tests both have nitrate and GH. Select GH, edit a GH value and save. Tank detail opens on Nitrate, although GH is still valid. The ticket says the Trend retains a valid selection after corrections. It does after a deletion or background refresh, but the selection is component state and is lost when the edit form replaces Tank detail. If this is acceptable, say so in `lld.md`, which currently names only Tank switches as a reset.

4. **Minor, already present before this commit: a failed sign-in recheck discards typed edits.** `web/src/main.tsx:47`. Reproduced: open an edit, change nitrate from 1 to 55, leave the app for over 30 seconds and return while the API is unreachable. The background `me` request fails, "Unable to connect" replaces the whole app, and after "Try again" the form shows 1. Nothing wrong is stored, but the spec says edited values survive connection errors. By the same code path it affects every form. Showing that screen only when there is no loaded User would fix it.

5. **Minor: two form safeguards have no test.** `web/src/screens/log-water-test.tsx:97` (temperature unit) and `:102` (original entry). Replacing either with the live value leaves the WaterTest and WaterChange browser tests passing. Without the first, typing 26 in °C and then receiving a changed preference would relabel it 26 °F. Without the second, a background refetch would change what the edit is compared with. Both work today; I probed the first and read the second.

## Verified

- **API:** PATCH and DELETE match entry, Tank and User in one operation, and PATCH returns 404 before validating. Readings are replaced wholesale. Extra probes: `__proto__`, `constructor`, dotted and `$` keys and an infinite value never reach storage, and three simultaneous DELETEs return one 204 and two 404s.
- **Precision:** untouched Readings kept their exact stored numbers. This held in °F after a save that committed but lost its response, with the temperature then typed back and a cleared zero restored. The 12-digit rounding affects only the displayed text and the comparison with it.
- **Temperature unit frozen at open:** correct for direct links and create. No route renders until the User has loaded, so the unit is never a placeholder. With the preference changed while the form was open, both forms kept the °C label and stored 26 °C as typed.
- **Trend and dates:** selection retained or falling back after deletion, no Trend for an empty log, and latest dates falling back on both summaries.
- **WaterChange refactor:** the loader and message moved without a behaviour change, and all WaterChange browser tests pass.
- **Route types:** I deleted `routes.d.ts` in a scratch copy and let Adonis regenerate it. The result is byte-identical to the committed file.
- **Would the tests fail?** 8 of 9 API breakages and 18 of 20 browser breakages were caught. The API survivor removes the Tank and User filter from PATCH's final write only; the existence check before it hides that, so it is a second safeguard rather than a hole. The browser survivors are finding 5.
- **Docs:** `lld.md` and `PLAN.md` match the code, apart from finding 3.
- **Reruns on Node 24.11.1 and MongoDB 27039:** 97 API, 14 frontend and 24 Chromium tests, build, lint, typecheck, format and the status gate pass. Script tests were not rerun.

"Water test saved." can stay beside "Water test deleted.", as already accepted for WaterChanges in review 02 (finding 6), so it is not counted again. Probes and breakages ran only in a scratch copy.

VERDICT review-03 blockers=0 total=5 file=tickets/log-corrections/checks/review-03.md

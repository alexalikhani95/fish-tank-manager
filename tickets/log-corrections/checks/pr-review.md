# PR review

Reviewed `821cc8b` against `origin/main` (10 commits), the log-corrections spec, its three tickets and AGENTS.md. No blockers.

## Standards

1. **Minor: `docs/status.md` becomes untrue at merge.** `docs/status.md:72`, `:74` and `:76` say the work is "Implemented locally on `feature/log-corrections`, awaiting review and merge". Scenario: the PR merges, and the only status page still tells the next session that these features are unmerged and that the new backup rule is not in force. WaterTests needed a separate closeout PR (#19) for the same reason. Either word the rows so they stay true, for example "Implemented and reviewed; not deployed", or plan the same closeout.

2. **Minor: `lld.md` still says every temperature shows one decimal place.** `docs/design/lld.md:111` says "Both Celsius and Fahrenheit display to 1 decimal place". Since `eef0fd7` the delete confirmation shows the exact value through the new `temperatureText`, as `lld.md:178` correctly says. Scenario: someone follows line 111, rounds the confirmation again and brings back review 03 finding 2; the browser test would catch it, but the document would be on their side. Name the exception and add `temperatureText` to that paragraph's function list.

## Spec

3. **Minor: the docs do not say when the backup rule takes effect.** `docs/design/lld.md:370` and `docs/adr/0015-back-up-empty-water-change-logs.md:20`. No separate deployment is needed: `backup.yml` checks out `main` each night, so the merge itself activates the rule, and `npm run deploy` does not touch it. Neither document says so. Scenario: after merging, the keeper assumes the rule waits for the app deploy, or deploys expecting that to change backups. One sentence in the runbook fixes it, with `gh workflow run backup.yml --ref main` as the optional check. The order is already safe, because the runbook says to deploy from `main` after merge, so the rule is live before production can delete a final WaterChange.

## Does "25.144444444444446 °C" matter?

No, not enough to change. Reproduced: 77.26 typed in °F reads "77.26 °F" in the confirmation, and after switching the preference to °C it reads "25.14444444444445 °C". It fits the 320px dialog, is the true stored value, and matches what the edit form shows. It needs a °F entry viewed in °C, and the app has no screen for changing units, so today that takes a direct API call. If a units screen is added, rounding °C to 12 digits as °F already does would tidy both places. Not counted.

## Verified

- **Trend selection (`eef0fd7`):** an explicit pick survives Save, Cancel and a visit to the Dashboard, falls back when its last Reading goes, and is forgotten on another Tank. A default that was never picked is not remembered: adding Ammonia to the newest test moved the Trend from Nitrate to Ammonia. `lld.md` describes this, and it is reasonable.
- **Exact confirmation values:** entries of 19.6 and 20.4 are now distinguishable. The rows and button names stay rounded, as documented.
- **Simplified `changed`:** dropping `sendAll` is safe, because create and unconfirmed saves always send at least the date.
- **Double submit on create:** a double-click produced one entry in each log. Removing the WaterTest guard makes a test fail.
- **Would the new tests fail?** All 6 deliberate breakages in a scratch copy were caught: no reset on another Tank, pick never remembered, rounded confirmation, live temperature unit, live original entry and no WaterTest submit guard.
- **Across tickets:** deleting the last WaterTest and then the last WaterChange on one screen moved focus to each message in turn and set both summaries to "None yet". The stacked "saved" and "deleted" messages remain, as accepted in review 02.
- **Backup rule:** the script, ADR-0015 and runbook agree. Users and Tanks are still required, and the count and collection-set checks are unchanged.
- **Docs:** the routes, edit and Trend sections of `lld.md` match the code apart from finding 2. The `PLAN.md` entry is accurate and rightly unticked until deployment and the phone check.
- **Earlier findings deliberately left:** none is a blocker. Review 03 finding 4 (a failed sign-in recheck discards typed edits) is the one most worth a follow-up, since it falls short of user story 7; it predates this branch and stores nothing wrong.

Not run: the full suites, the API tests and the backup tests, which start their own MongoDB containers. Findings 1 to 3 and the backup result come from reading. Browser probes ran on Node 24.11.1 and MongoDB 27039 with their own databases and ports, in a scratch copy; `web/dist` here was not rebuilt.

Standards: 2 minor, the worst being finding 1. Spec: 1 minor, finding 3.

VERDICT pr-review blockers=0 total=3 file=tickets/log-corrections/checks/pr-review.md

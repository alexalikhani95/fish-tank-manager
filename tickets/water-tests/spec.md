# Water tests

Status: ready-for-agent

## Problem Statement

The User can log WaterChanges on their phone, but not WaterTests. Their test results still go on paper or nowhere. They can't see when a Tank was last tested or whether a Parameter such as nitrate is creeping up. That is half of what `PRD.md` promises: "every tank shows … last test at a glance, and every parameter has a Trend over time".

## Solution

Add WaterTests to the PWA and API, following the WaterChange slice. From a Tank, the User opens a form with the date (defaulting to today), one empty number field per Parameter and an optional note, fills in only the Parameters they tested, and saves. The Tank screen shows the WaterTest log, newest first, and a Trend chart with a Parameter picker. The Dashboard and the Tank screen show "Last water test". Temperature is entered and shown in the User's stored temperature unit.

## User Stories

1. As a User, I want a "Log water test" link on each Tank on the Dashboard, so that I can start logging in one tap.
2. As a User, I want a "Log water test" link on the Tank screen, so that I can log from where I read the history.
3. As a User, I want the date to default to today on my phone's clock, so that the common case needs no date entry.
4. As a User, I want to change the date, so that I can log a test I did earlier.
5. As a User, I want one number field for each of the eight Parameters, labelled with its unit, so that I know what to type.
6. As a User, I want to leave untested Parameters blank, so that a missing Reading is never saved as zero.
7. As a User, I want an error if I fill in no Parameter at all, so that I don't save an empty WaterTest.
8. As a User, I want an error on any field holding a negative or non-numeric value, so that I fix it before saving.
9. As a User, I want to type temperature in my preferred unit (°C or °F), so that I don't convert in my head.
10. As a User, I want an optional note, so that I can record context ("after dosing", "new test kit").
11. As a User, I want the save button disabled while offline or while a save is in flight, so that I can't send a WaterTest twice.
12. As a User, I want my typed values kept if a save fails or I go offline, so that I don't retype eight numbers.
13. As a User, when a save's outcome is unknown, I want to be told to check the log before retrying, so that I don't create a duplicate.
14. As a User, after a confirmed save I want to land on the Tank screen with "Water test saved.", so that I know it worked.
15. As a User, I want the Tank screen to list WaterTests newest first, each with its date, the Readings it holds (label, value, unit) and its note, so that I can read my history.
16. As a User, I want an empty state ("No water tests yet." and how to add the first), so that a new Tank doesn't look broken.
17. As a User, I want the WaterTest log to show its own loading and unavailable/retry states, so that a failure there doesn't hide the rest of the Tank.
18. As a User, I want each Tank card on the Dashboard to show "Last water test: <date>" or "No water tests yet.", so that I see at a glance which Tank is due.
19. As a User, I want the Tank screen to show the same "Last water test" summary, so that both screens agree.
20. As a User, I want a Trend chart on the Tank screen for one Parameter at a time, so that I can see it rise or fall.
21. As a User, I want a picker listing the Parameters this Tank has Readings for, so that I can switch the chart.
22. As a User, I want the chart to open on the Parameter from my most recent WaterTest, so that the first thing I see is relevant.
23. As a User, I want the chart's axis and values in the Parameter's unit (temperature in my unit), so that the numbers match what I typed.
24. As a User, I want a Tank with no WaterTests to show no chart, only the empty log, so that there's no blank axis.
25. As a User, I want a Parameter with a single Reading still to chart (as a point), so that the chart works from day one.
26. As a User, I want two WaterTests on the same day to both appear, in the order logged, so that nothing is lost.
27. As a User, I want readings shown at each Parameter's own precision (e.g. ammonia 0.25, salinity 1.025), so that values aren't rounded away.
28. As a User, I want another User's Tank to be invisible to me (404), so that my log stays mine.
29. As a User, when I delete a Tank, I want its WaterTests deleted with it, so that no orphaned data is left.
30. As a User, I want the WaterTest form to load the Tank first and show "Tank not found" for a missing Tank, so that I can't log against nothing.
31. As a User, I want each Tank's WaterTests kept separate, so that switching Tanks never shows another Tank's log or chart.

## Implementation Decisions

- **Parameters.** The `PARAMETERS` constant from `lld.md` (key, label, unit, decimals) is copied into the API and the PWA, with no shared package. Adding a Parameter is one row in each copy.
- **WaterTest model.** `water_tests` collection, fields as in `lld.md`: `tankId`, `userId`, `at` (`YYYY-MM-DD` string, ≤ UTC today + 1 day), `readings` (Parameter key → number), optional `note`, and timestamps. Index `{ tankId: 1, at: -1 }`. The Mongoose schema repeats the `readings` key whitelist.
- **Readings validation.** Zod: `readings` is an object; every key is in `PARAMETERS`; every value is a finite number ≥ 0; at least one key. An unknown key gives a 400 naming that key. `note` follows the WaterChange note rules (ADR-0011: untrimmed body; an empty string is valid; `null` is not).
- **Routes.** `GET` and `POST tanks/:tankId/water-tests` sit behind the existing `auth` then `tank` middleware, like WaterChanges. `GET` returns the full list sorted by `at` descending, then creation order descending, with no paging. `POST` returns 201 with the created WaterTest.
- **No Trend endpoint.** This reverses the planned `GET …/water-tests/trend`. The PWA builds the Trend from the WaterTest list it already loads: lists are small and unpaged, and one source means the chart can't disagree with the log. Bring the endpoint back only if the list ever needs paging. `hld.md` and `lld.md` are updated to drop it.
- **Tank summary.** `lastWaterTestAt` (nullable, derived on read) joins `lastWaterChangeAt` on `GET tanks` (one `$group` over the User's `water_tests`) and `GET tanks/:tankId` (one sorted `findOne`).
- **Cascade.** Tank delete removes the Tank's WaterTests, before the Tank, alongside its WaterChanges.
- **Temperature.** The API stores °C only. The PWA converts on the way in and out with a small `toCelsius` / `fromCelsius` pair next to the volume conversion, using the User's `temperatureUnit` (already stored, default `C`). It displays °F to 1 decimal place.
- **Screens.** `/tanks/:tankId/water-test` is the log form, copying the WaterChange form's behaviour: it loads the Tank first, is keyed by `tankId`, defaults the date to local today, POSTs once with no retry, is disabled while pending or offline, keeps values on failure, and shows the unconfirmed-save message. Blank fields are omitted from `readings`. After a confirmed save it refetches the Tank, the WaterTest list and the Dashboard queries, then navigates to the Tank screen with "Water test saved.". The Tank screen adds the WaterTest log and the Trend chart under the WaterChange log. Dashboard cards add the "Last water test" line and a "Log water test" link.
- **Query key.** `['tanks', tankId, 'water-tests']` feeds both the log and the chart. The `trend` key in `lld.md` is removed.
- **Chart.** Recharts (a new PWA dependency, as `lld.md` already planned), drawing a line with points. X axis: date. Y axis: value in display units at the Parameter's decimals. A native `<select>` picks the Parameter, listing only Parameters that have at least one Reading on this Tank, and defaults to the first Parameter (in `PARAMETERS` order) present in the newest WaterTest.
- **Backups.** The backup script's required-collection list is not changed: a fresh database has no `water_tests` collection, and requiring it would fail the nightly job. The existing restore count check covers it once it exists.
- **Glossary.** No changes: WaterTest, Reading, Parameter and Trend already match `CONTEXT.md`.

## Testing Decisions

- Good tests use public behaviour only: HTTP requests and responses for the API, and what the User sees and clicks for the PWA. They don't assert on Mongoose calls, component internals or query-cache shape.
- **API (Japa functional, real MongoDB).** A new WaterTest suite modelled on the WaterChange suite: create and list (newest first, same-day order), validation (unknown key named, negative, non-finite, empty `readings`, bad date, note rules), 401 before 404 on every route, foreign/malformed/missing Tank → 404, `lastWaterTestAt` on list and detail (null when none), and Tank delete removing WaterTests. Prior art: the WaterChange and Tank functional suites.
- **Temperature conversion (Vitest).** Round-trips and the display rounding, next to the volume tests. Prior art: the volume unit test.
- **Browser (Chromium, built PWA, real API and MongoDB).** One journey: log a WaterTest with some Parameters blank, see it in the log and the Dashboard summary, log a second test and see the chart default to the newest test's Parameter, then switch Parameters. Plus a °F User entering and seeing °F. Form error and offline checks copy the WaterChange browser spec. Prior art: the WaterChange browser spec.
- Done means `npm run typecheck`, `npm run lint`, `npm test`, `npm run test:web`, `npm run test:browser` and the status gate all pass, followed by a real-phone check by the User after deploy.

## Out of Scope

- Editing and deleting WaterTests (and WaterChanges). A later feature does both logs together.
- A settings screen for the temperature or volume unit.
- A Trend endpoint, paging and date-range filters on the chart.
- Upper bounds per Parameter (for example pH ≤ 14). Only ≥ 0 is enforced.
- User-defined Parameters, test-strip photo reading and reminders (`PLAN.md` → Phase 3 and later).
- Offline logging.

## Further Notes

- When this merges and deploys: tick the Water tests box in `PLAN.md` Phase 1 (create/list part; edit/delete stays open) and record the deploy in `docs/status.md`.
- PRD goal 4 ("adding a parameter is a one-line change") holds with two copies of `PARAMETERS`: one row in each. The duplication goes when a second shared constant justifies a package.

## Carried to review

- Check that the form validates temperature in the User’s unit against the API’s minimum of 0 °C. The minimum is 32 °F for a User who enters Fahrenheit. The field error should name the minimum in the displayed unit.
- Check that Trend points run oldest first, including creation order for Readings from the same day. The log stays newest first.
- Update the backup runbook in `lld.md` to reflect that the backup can succeed before a database has WaterTests, and that restore verification checks the collection whenever the dump contains it.

## Stop 2 decisions

The User approved all three tickets and asked to start building. No changes to the approved scope.

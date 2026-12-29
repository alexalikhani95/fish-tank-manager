# 02: Log WaterTests and see the latest test on the phone

Status: ready-for-human
Blocked by: 01
Label: pattern (WaterChange form and list, Tank detail and Dashboard)
Risky: yes — Tank-scoped query state and save confirmation are shared with the existing phone flow.
Test seams: Vitest temperature conversion and real Chromium against the built PWA, API and MongoDB.

## What to build

Add the WaterTest form, history and last-test summaries in the [spec](../spec.md). The User can finish the logging flow from the Dashboard or Tank detail.

## Acceptance criteria

- [x] Add a Log water test link to both entry points. The form loads the Tank first, shows the existing missing-Tank feedback, is keyed by Tank ID, and defaults the date to local today. Include a labelled numeric field for each Parameter and an optional note.
- [x] Leave blanks out of the request and preserve zero. Require a Reading and show field errors for invalid values. Use the User's temperature unit in the form and history, convert to canonical Celsius for the API, and show the 0 °C or 32 °F minimum in the User's unit. Test conversion round-trips and display rounding.
- [x] Send one POST, disable saving while pending or offline, preserve values on failed or unconfirmed saves, and tell the User to check the log before retrying when the save outcome is unknown.
- [x] After a confirmed save, refresh the Tank, Tank list and WaterTest history, then return to Tank detail with “Water test saved.”
- [x] Show the newest-first history with dates, Parameter values and units at their display precision, and notes. Render the empty, loading, and unavailable/retry states independently of the rest of the Tank screen. Show the same latest-test date on Tank detail and the Dashboard. Switching Tanks keeps histories and form values scoped to the active Tank.
- [x] Add the real browser journey for save, history, latest-test summaries and Fahrenheit entry and display. Cover form errors, offline-disabled save with inputs retained, and an unconfirmed save without retry. Preserve existing WaterChange flows.
- [x] Update the living design for the form, history and query refresh flow.

## Comments

2026-12-29 — Implementer hand-off

- Added the WaterTest form from Dashboard and Tank detail, a Tank-scoped history with independent loading/unavailable/retry/empty states, and matching latest-test dates. Form values remain local, blank Readings are omitted and zero is preserved; the catalogue drives all eight inputs and display precision. Temperature entry/display follows the User's unit and the API receives Celsius, with a 0 °C / 32 °F minimum. Confirmed saves refresh summaries and history; failed/unconfirmed saves retain values and ask the User to check the log.
- TDD seams: temperature tests went red on the missing conversion module then green; a review-found intermediate numeric overflow went red then green after conversion was reordered; the real Chromium save journey went red on the missing Dashboard entry point then green. Three new browser journeys cover real persistence, partial/zero Readings, notes, newest-first history, both summaries, Fahrenheit entry/display, client/API errors, pending save, offline retention, unconfirmed save without retry, Tank-scoped forms/logs, missing Tanks and independent history retry. Narrowed the existing auth journey's global “None yet” assertion to its WaterChange summary because the screen now has two summaries.
- Checks: typecheck and lint pass; 89 Japa, 14 Vitest, 15 script tests and nine Chromium tests pass; production build, status gate, changed-file formatting and diff whitespace checks pass. Existing WaterChange, Tank, auth and installed-shell browser journeys pass.
- Reviewed standards and ticket scope locally with the code-review skill. Parallel review subagents were skipped under the parent dispatch's explicit no-spawn instruction; orchestrator review remains pending.
- No ticket scope skipped. Trend charts remain in ticket 03. No deploy or real-phone check performed; those remain with the orchestrator/User. Isolated MongoDB remains running on loopback port 27039.

2026-12-29 — Review 02 follow-up

- Fixed the cached-history blocker: an unconfirmed outcome refreshes the Tank, WaterTest history and Dashboard queries before showing the check-log feedback. Confirmed saves retain their refresh/prefetch/navigation behavior; validation failures skip unnecessary refreshes.
- Added a real-browser regression that starts with a cached empty history, forwards one POST to the real API, verifies 201 and drops only the response. It went red with zero visible entries, then green with the committed entry and both latest-test summaries visible after following the log link; the POST count remains one.
- Checks: typecheck, lint, 89 API tests, 14 frontend tests, production build and 10 Chromium tests pass; changed-file formatting, status gate and diff checks pass. Parent review remains pending. No scope skipped or push performed.

# Correct water logs

Status: ready-for-agent

## Problem Statement

The keeper can log a WaterChange or WaterTest from their phone, but cannot correct the entry if they choose the wrong date, type the wrong number, or log the same event twice. A mistaken entry can obscure when a Tank was last maintained or make a Trend misleading.

## Solution

Offer Edit and Delete on each entry in a Tank's WaterChange and WaterTest logs. Edit opens the familiar form with the stored values filled in. Delete asks for confirmation and identifies the entry. After either action, the Tank's logs, latest dates and Trend reflect the saved records.

## User Stories

1. As the keeper, I want to edit a WaterChange's date, percentage, or note so I can fix a mistake without re-logging it.
2. As the keeper, I want to edit a WaterTest's date, note, or Readings, including adding and removing individual Readings.
3. As the keeper, I want untouched values to keep their original precision, including temperature when I use Fahrenheit.
4. As the keeper, I want to clear a note, keep a zero Reading, and leave untested Parameters blank.
5. As the keeper, I want to cancel an edit or deletion without changing my log.
6. As the keeper, I want the app to identify the entry before confirming a permanent deletion, including when several entries share a date.
7. As the keeper, I want my edited values to survive validation and connection errors so I can correct them or check what actually saved.
8. As the keeper, I want latest dates and the Trend to reflect corrections, including when I remove the latest or final entry.
9. As the keeper, I want a useful state for an entry that has already been deleted, including when I open its edit link directly.
10. As the keeper, I want entries to stay private to their Tank and User, including through direct edit and delete requests.
11. As the keeper, I want backups to keep running if I delete the final WaterChange.

## Implementation Decisions

- Add PATCH and DELETE on the planned WaterChange and WaterTest entry routes. Preserve auth-then-Tank middleware. Match each mutation atomically by entry ID, Tank ID and User ID. After authentication, malformed, missing, other-Tank and foreign entries all return 404. Use the existing cookie and bearer behavior.
- PATCH accepts any nonempty subset of editable fields, returns the updated entry with 200, and applies the existing create validation to supplied values. Reject an empty or unknown-only patch. Ignore forged ownership and identity fields. Omitted fields retain their previous values. A supplied WaterTest readings object replaces all Readings and must contain at least one valid Reading. An empty note explicitly clears it; null remains invalid. Updating preserves entry identity and creation order. DELETE returns 204 when an entry is removed and 404 when it is absent.
- Reuse the respective create form's fields, validation and unit conversion for editing. Use the existing form route with an entry ID in the query string, key the form by Tank and entry, and resolve the entry from the existing Tank-scoped log. This supports direct links without a new GET endpoint. Show loading and retry states. Show a missing-entry message only after the log loads successfully and the entry is absent.
- Prefill the stored date, percentage, note and existing Readings. Send only changed editable fields. If Readings change, carry through the original canonical value for each untouched Reading, and convert only edited temperature input. A blank Reading is removed; zero remains a Reading. Save stays disabled until there is a change. Confirmed saves return to Tank detail with confirmation. Cancel returns to Tank detail without a write.
- Each log row has keyboard-accessible Edit and Delete actions with entry context. The confirmation identifies the log type, date and entry values when needed to distinguish same-day rows. Cancel sends no request. Disable submitting offline or while pending. Do not retry mutations automatically. Confirmed changes refresh the corresponding log, Tank detail and Dashboard. The Trend follows the refreshed WaterTest log and falls back to a remaining valid Parameter if the selected one disappears.
- Preserve form values on errors and show field-level validation feedback. For an unconfirmed mutation, invalidate the affected history and summaries before asking the keeper to check the log, following the existing WaterTest lost-response pattern. When an entry is already gone, refresh the log and explain that it is unavailable rather than leaving a dead action.
- **Approved backup policy.** Allow WaterChanges to be empty or absent, as WaterTests already can be. Keep Users and Tanks required and nonempty. Retain the checks that every collection present in the dump is restored with the same count and that the restored collection set matches the dump. This reverses the earlier deliberate choice to fail if the final WaterChange is deleted. Record the change in an ADR and the backup runbook.

## Testing Decisions

- Exercise the normal entry points. API tests use Japa and real MongoDB for field and note validation, full Reading replacement, correct ownership and missing-entry behavior, identity and ordering preservation, and latest-date fallback including an empty log. Keep existing create/list coverage.
- Use Chromium against the built app, real API and isolated database for both logs: prefilled edit, canceled/confirmed deletion, updated history and summaries, removed Trend Reading and selection fallback, Fahrenheit precision, offline/failed mutations, and a committed mutation whose response is lost with history cached.
- Run the backup script against disposable MongoDB with Users and Tanks and no WaterChanges, both with an empty WaterChange collection and with that collection absent. Verify it accepts both cases and still rejects a missing required collection and a mismatched dump/restore result.
- Run the repository's normal lint, typecheck, API, frontend, build, Chromium and script gates. Confirm the phone flow after deployment.

## Out of Scope

- Tank edit/delete UI, photos, fish and plants, unit settings, bulk actions, undo, edit history, and offline write queue.
- Changes to the nightly backup schedule, credentials, storage or retention.

## Further Notes

- API mutations follow the existing Tank-owned resource pattern. Phone forms and display follow the current WaterChange and WaterTest flows. Per-entry deletion confirmation and the backup rule are new behavior.

## Stop 2 decisions

The keeper approved all three tickets and asked to start building. The approved backup rule allows an empty or absent WaterChange collection while retaining the required User and Tank checks and exact dump/restore verification.

## Discovered

- Reuse `DeleteLogEntry` (example: `water-change-log.tsx`), rendered only while an entry is selected. Dismiss it only through its internal `close()`; unmounting it while open loses focus. `focusOnMount` is local to `water-change-log.tsx`; share it rather than copy it.
- `refreshTankLogs(tankId)` in `web/src/client.ts` refreshes both logs and both summaries. `log-water-test.tsx` still has an inline copy to replace.
- Edit forms compare against the values first shown, not the live query entry, and compare numbers, not input text. For Fahrenheit, track whether the field was touched: converting back can silently change the stored value.
- Send `""` to clear a note. Treat a 404 as "entry gone" only when editing, not when creating.
- API: check the entry exists before validating the body, or a missing entry with an invalid body returns 400 instead of 404.
- Browser tests: Tanks from earlier tests stay on the Dashboard, so scope locators by Tank name. Unscoped `status` or `dialog` locators may match both logs once WaterTests have controls.
- Copy the edit pattern from `log-water-change.tsx`: `EditWaterChange` opens the form only after a successful fetch since mount, then keeps it open; order is form, loading, retry, missing; the route stays keyed by Tank and entry.
- After an unconfirmed save, every later save sends all fields (untouched Readings keep their canonical values). A 400 does not count as unconfirmed.
- Guard submit synchronously with the `sending` ref. `log-water-test.tsx` lacks it, so a double-click on create likely logs a WaterTest twice today; fix it in ticket 03.

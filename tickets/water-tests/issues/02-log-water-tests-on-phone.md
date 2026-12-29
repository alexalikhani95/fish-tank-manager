# 02: Log WaterTests and see the latest test on the phone

Status: ready-for-agent
Blocked by: 01
Label: pattern (WaterChange form and list, Tank detail and Dashboard)
Risky: yes — Tank-scoped query state and save confirmation are shared with the existing phone flow.
Test seams: Vitest temperature conversion and real Chromium against the built PWA, API and MongoDB.

## What to build

Add the WaterTest form, history and last-test summaries in the [spec](../spec.md). The User can finish the logging flow from the Dashboard or Tank detail.

## Acceptance criteria

- [ ] Add a Log water test link to both entry points. The form loads the Tank first, shows the existing missing-Tank feedback, is keyed by Tank ID, and defaults the date to local today. Include a labelled numeric field for each Parameter and an optional note.
- [ ] Leave blanks out of the request and preserve zero. Require a Reading and show field errors for invalid values. Use the User's temperature unit in the form and history, convert to canonical Celsius for the API, and show the 0 °C or 32 °F minimum in the User's unit. Test conversion round-trips and display rounding.
- [ ] Send one POST, disable saving while pending or offline, preserve values on failed or unconfirmed saves, and tell the User to check the log before retrying when the save outcome is unknown.
- [ ] After a confirmed save, refresh the Tank, Tank list and WaterTest history, then return to Tank detail with “Water test saved.”
- [ ] Show the newest-first history with dates, Parameter values and units at their display precision, and notes. Render the empty, loading, and unavailable/retry states independently of the rest of the Tank screen. Show the same latest-test date on Tank detail and the Dashboard. Switching Tanks keeps histories and form values scoped to the active Tank.
- [ ] Add the real browser journey for save, history, latest-test summaries and Fahrenheit entry and display. Cover form errors, offline-disabled save with inputs retained, and an unconfirmed save without retry. Preserve existing WaterChange flows.
- [ ] Update the living design for the form, history and query refresh flow.

## Comments

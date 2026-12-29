# 03: See WaterTest trends on Tank detail

Status: ready-for-human
Blocked by: 02
Label: new design (first chart in the PWA)
Risky: yes — first chart dependency, with same-day points and unit conversion on the chart.
Test seams: real Chromium for the chart, Parameter picker and Tank switches.

## What to build

Use Recharts to draw a Trend below the WaterTest log from the active Tank's list, as described in the [spec](../spec.md).

## Acceptance criteria

- [x] Use the existing WaterTest query. For the selected Parameter, plot only tests with that Reading, in date and creation order from oldest to newest, with a point for every Reading. Include a single Reading as a visible point. Show no chart for an empty log.
- [x] Show dates and values in the Parameter's display unit and precision, including converted temperature. Use a native picker listing only Parameters with Readings on the active Tank. Default to the first Parameter in spec order present in the newest test. Keep a valid selection on refresh and reset selection when changing Tanks.
- [x] Extend the browser journey to verify the default after logging a second test, switching Parameters, one-point visibility, and separate chart data per Tank. Cover the °F display and same-day Readings.
- [x] Record the decision to derive Trends from the WaterTest list in an ADR. Remove the planned Trend route and query key from the design and reconcile the related roadmap entries.
- [x] Run the spec's full validation suite and record the results. The real-phone acceptance check follows deployment, as specified.

## Comments

2026-12-29 — Implemented with the implement/TDD skills at the approved Chromium seam. The log passes its existing query data to Recharts; every present Reading has a labelled visible point, with chronological same-day positions and display-unit precision. Browser checks cover defaults, picker choices, zero/single points, salinity precision, Fahrenheit tooltip, default and explicit selection retention on a visibility-driven refresh, Tank-specific data/reset and no chart for an empty log. A focused regression reproduced an initial-default selection changing on refresh; initialising selection when the chart mounts fixes it. Visual inspection at 320px shows clear axes and separate same-day points with no horizontal overflow.

Local validation: fresh `npm ci`; typecheck; lint; production frontend build; 89 Japa tests; 14 Vitest tests; 11 Chromium tests; 15 script tests; status gate; formatting and diff checks. MongoDB remains running on the parent-provided isolated port. All 1,040 existing dependency lock records are preserved; 38 records are added for Recharts and its dependencies.

Standards/spec review was performed locally against `11f564d` because the parent task explicitly prohibits further subagents; the parent session still owns formal review. No outstanding local findings. The build reports a 764.46 kB main chunk (226.34 kB gzip) after adding the chart library. Real-phone acceptance remains for the User after deployment. No push or deploy was attempted.

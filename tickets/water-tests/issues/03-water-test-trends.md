# 03: See WaterTest trends on Tank detail

Status: ready-for-agent
Blocked by: 02
Label: new design (first chart in the PWA)
Risky: yes — first chart dependency, with same-day points and unit conversion on the chart.
Test seams: real Chromium for the chart, Parameter picker and Tank switches.

## What to build

Use Recharts to draw a Trend below the WaterTest log from the active Tank's list, as described in the [spec](../spec.md).

## Acceptance criteria

- [ ] Use the existing WaterTest query. For the selected Parameter, plot only tests with that Reading, in date and creation order from oldest to newest, with a point for every Reading. Include a single Reading as a visible point. Show no chart for an empty log.
- [ ] Show dates and values in the Parameter's display unit and precision, including converted temperature. Use a native picker listing only Parameters with Readings on the active Tank. Default to the first Parameter in spec order present in the newest test. Keep a valid selection on refresh and reset selection when changing Tanks.
- [ ] Extend the browser journey to verify the default after logging a second test, switching Parameters, one-point visibility, and separate chart data per Tank. Cover the °F display and same-day Readings.
- [ ] Record the decision to derive Trends from the WaterTest list in an ADR. Remove the planned Trend route and query key from the design and reconcile the related roadmap entries.
- [ ] Run the spec's full validation suite and record the results. The real-phone acceptance check follows deployment, as specified.

## Comments

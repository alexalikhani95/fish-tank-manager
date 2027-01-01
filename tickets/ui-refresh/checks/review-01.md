# Review 01: palette, type, icons and the drawn tank

Commit 87d5437. Read-only review of the source; nothing was built or run.

## 1. minor: the Trend still draws with Recharts' own raw colours

`web/src/screens/water-test-trend.tsx:90-109`. The axes and tooltip set no colours, so Recharts' defaults apply: grey `#666` axes and tick text, and a tooltip with a `#ccc` border and `#fff` background. The criterion says no screen uses a raw colour, and design.md gives dates and units to Slate.

Seen when: any Tank with a WaterTest is opened; the dates under the chart are neutral grey beside Slate text.

Fix: pass `stroke="var(--color-slate)"` to `XAxis` and `YAxis` (tick text follows it; check the rendered fill), and `contentStyle={{ borderColor: "var(--color-mist)" }}` to `Tooltip`. Ticket 05 rewrites this chart, so it can be done there.

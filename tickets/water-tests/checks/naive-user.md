# WaterTests naive-user check

VERDICT naive-user blockers=0 total=0

2026-12-29; source-blind exploration of http://localhost:4173 using T3 preview, desktop 1280×800 (existing viewport; config has no device override). Disposable database, configured first User, and one review Tank. No source, spec, or tests read. Scripted happy paths, errors, offline/pending saves, refresh, and Tank switching were deliberately excluded.

| Severity | Finding                           |
| -------- | --------------------------------- |
| —        | No findings in this focused pass. |

Confirmed from real interactions:

- All eight Reading fields have visible labels and units. Tab follows Ammonia → Nitrite → Nitrate → pH → GH → KH → Temperature → Salinity → Note → Save. Focus remains visible and the page scrolls to the focused control.
- Enter on the focused Save button saves successfully and shows “Water test saved.”
- History presents all eight Reading labels and units clearly. A long prose Note wraps inside the card without clipping or overlap.
- Normal scrolling finds “Water test trend” below history. The Parameter picker is clearly labelled and operable with the keyboard (Shift+Tab, type “n”, Tab selected Nitrite and updated the chart). Chart focus is visible, and ArrowRight exposes the dated Reading tooltip.
- Evidence sweep: authenticated Tank and WaterTest requests returned 200/201; no new console errors during entry/history/Trend. Initial unauthenticated GET /api/v1/me returned 401 while opening sign-in; login critique is excluded by config.

Limits: one saved WaterTest was sufficient for navigation/readability checks; dense history and multiple-point trends were left to existing scripted coverage. No screen-reader session or mobile viewport was exercised. Only this run's preview tab was closed. No commit or application-code changes.

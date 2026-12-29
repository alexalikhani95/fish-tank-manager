# WaterTests ticket check

## Findings

1. **Minor — ticket 03 understates implementation risk.** It is labelled “new design (first chart in the PWA)” but `Risky: no` relies only on list reuse and local selection. It extends the Tank-detail UI, browser journey and living design already changed in ticket 02. The develop skill explicitly classifies a ticket touching “a file several tickets share” as risky. Set `Risky: yes` for that shared-file seam so it receives the required strong review. This does not prevent building it: the spec and acceptance criteria define the required behaviour.

## Coverage and seams

- **Buildable:** all three tickets have actionable acceptance criteria against the approved spec; no missing product decision blocks implementation.
- **Dependencies:** `01 → 02 → 03` is correct. Ticket 02 consumes the API and summaries supplied by 01; ticket 03 consumes the Tank-scoped history, conversion and browser journey supplied by 02.
- **Coverage:** API ownership, validation, same-day ordering, summaries and cascade are assigned to 01; logging, units, failure handling, log states and summaries to 02; picker, chronology, one-point rendering, cross-Tank isolation and Trend decision reconciliation to 03. All three carried-to-review items have explicit ticket coverage.
- **Test seams:** API HTTP tests, conversion tests and real browser checks align with the spec's public-behaviour test boundary. Ticket 03 owns the full validation suite; the User's real-phone acceptance remains after deployment.
- **Documents and decisions:** the backup runbook change is in 01; the Trend ADR plus route/query/roadmap reconciliation is in 03. No spec-ticket contradiction found.

VERDICT tickets blockers=0 total=1

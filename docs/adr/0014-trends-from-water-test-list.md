# 0014. Derive Trends from the WaterTest list

- **Status:** Accepted
- **Date:** 2026-12-29

## Context

The initial design planned a separate `GET tanks/:tankId/water-tests/trend?parameter=` route and query key. Tank detail also needs the complete WaterTest log. A single User's logs are small and unpaged, so a Trend endpoint would read the same data twice and leave the chart and log with independently refreshed snapshots.

## Decision

We will derive Trends in the PWA from the existing `['tanks', tankId, 'water-tests']` list query. There is no Trend endpoint or separate query key. The log and chart share the same response; the chart selects the chosen Parameter and orders its Readings chronologically, preserving creation order for the same day. Display conversion stays at the client edge.

The separate endpoint is rejected while the full log is already needed. Persisting Trends is also unnecessary because they are derived data.

## Consequences

One read and one invalidation keep the log and chart consistent. The API remains concerned with canonical WaterTests and ownership, while the PWA owns chart selection and display units.

The client processes the full log. Revisit an endpoint when logs need pagination or their size makes client-side derivation costly; that change must preserve access checks, same-day creation order and consistent log/chart refreshes.

# 03: Dashboard cards

Status: ready-for-agent
Blocked by: 02
Label: new design
Risky: no.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

Tanks appear as large cards with a Photo or the drawn tank, both last dates and two log buttons, following the spec → Dashboard.

## Acceptance criteria

- [x] Cards, order, dates, empty wording, accessible names and links match the spec. Photo and name open the Tank.
- [x] A Tank with no Photo, or one that cannot be loaded, shows the drawn tank. The one-refetch rule for failed Photos is unchanged.
- [x] Cards sit side by side at a computer width and stack at 320px.
- [x] Loading, unavailable, empty and Tank-removed states keep their wording and look finished.
- [x] LLD updated where it describes the Dashboard card.

## Comments

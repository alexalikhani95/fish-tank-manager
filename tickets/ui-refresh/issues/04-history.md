# 04: One History with Reading colours

Status: ready-for-agent
Blocked by: 02
Label: new design
Risky: yes: replaces both logs on the Tank screen and most of their tests.
Test seams: Chromium at 320px against the built PWA and real API; Vitest for the colour steps and merge order.

## What to build

A Tank's WaterChanges and WaterTests appear in one History with coloured Readings and a More button per entry, following the spec → Tank (History) and Reading colours.

## Acceptance criteria

- [ ] The colour-step function follows the spec's table, tested at each boundary and for uncoloured Parameters.
- [ ] History merges the two existing queries in the spec's order, tested including same-day entries across both logs.
- [ ] Rows, More disclosure, accessible names, Edit, Delete, dialogs, messages and focus after deletion match the spec.
- [ ] One log loading or failing still shows the other, with retry; both empty shows the spec's message.
- [ ] The Trend still works, above the History. Every behaviour the old log tests covered stays covered.
- [ ] LLD (WaterChange and WaterTest logs) and `docs/patterns.md` updated.

## Comments

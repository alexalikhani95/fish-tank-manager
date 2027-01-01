# 08: Tank form layout and count buttons

Status: ready-for-agent
Blocked by: 02, 07
Label: pattern (copies the field and bar styles from 02 and 07)
Risky: no.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

The Tank form takes the new look, with plus and minus on Fish counts, following the spec → Tank form (fields and count buttons).

## Acceptance criteria

- [x] Fields are grouped as in the mockup; names, labels, errors, row focus and Delete Tank behave as today.
- [x] Count buttons are named for their row and follow the spec's rules for empty, invalid, 1 and 9999; typing still works.
- [x] Long names and 100 rows stay usable at 320px.
- [x] LLD (Tank form) updated.

## Comments

# 04: Record Fish and Plants

Status: ready-for-agent
Blocked by: 03
Label: new design (editable rows inside the Tank form)
Risky: no
Test seams: Japa HTTP with real MongoDB; Chromium against built PWA and real API.

## What to build

List the Fish and Plants in a Tank, following the [spec](../spec.md) → Tank fields and Tank form.

## Acceptance criteria

- [ ] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [ ] The API validates and stores `fish` and `plants` on create and update; a supplied array replaces the old one, an omitted one is kept, an empty one clears. Tests cover every limit, unknown keys and old Tanks.
- [ ] The Tank form adds, edits and removes rows with labelled controls, sensible focus and errors shown on the right row. A completely blank row is ignored; a half-filled one is an error.
- [ ] Tank detail lists them ("Neon tetra × 6") and shows nothing when empty.
- [ ] Usable at 320px and by keyboard. Living design updated.

## Comments

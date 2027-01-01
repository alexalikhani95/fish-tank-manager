# 07: Log water change and Log water test

Status: ready-for-agent
Blocked by: 04
Label: new design
Risky: no.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

Logging shows a draining tank and quick picks for a WaterChange, and compact rows with colour scales for a WaterTest, following the spec → Log water change, Log water test.

## Acceptance criteria

- [ ] The picture (Photo, else the drawn tank) is covered from the top by the percentage; percentage and amount sit on a White strip above it; empty or invalid shows a full tank and no amount.
- [ ] Quick picks 10, 20, 30 and 50 fill the field, which stays editable; the match is pressed visibly and to assistive technology.
- [ ] Water test rows match the spec; the matching step is outlined as the User types and none when empty or invalid; the scale is decorative.
- [ ] Saving, editing, validation, offline and unconfirmed behaviour and wording are unchanged, for new and edited entries.
- [ ] LLD updated where it describes these forms.
- [ ] No sideways scrolling at 320px on either form, with errors showing.

## Comments

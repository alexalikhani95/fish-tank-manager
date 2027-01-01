# 06: Tank banner, details and log buttons

Status: ready-for-agent
Blocked by: 03, 05
Label: new design
Risky: yes: changes how the only stored Photo is replaced and deleted.
Test seams: Chromium at 320px against the built PWA and real API with the S3 stand-in.

## What to build

The Tank screen opens with its Photo banner, then details, with log buttons at the bottom, following the spec → Tank (order, Photo, last water change, Edit).

## Acceptance criteria

- [ ] The screen's order matches the spec. Fish, Plants, brand and model are omitted when empty; last water change stays visible.
- [ ] The banner crops the Photo; "View Photo of <Tank name>" opens it whole in a native dialog; Close and Escape close it and return focus.
- [ ] Add Photo shows with no Photo; Photo options reveals Replace Photo and Delete Photo otherwise, including when the Photo cannot be loaded, which shows the drawn tank and today's message.
- [ ] Every existing Photo test behaviour holds: steps, outcomes, retry, leaving and returning, one refetch, focus, offline.
- [ ] Log water change and Log water test are in the sticky bar. Status messages sit below the banner.
- [ ] LLD (Tank screen, Photo screens) updated.
- [ ] `docs/patterns.md` updated if the code it points at moved.

## Comments

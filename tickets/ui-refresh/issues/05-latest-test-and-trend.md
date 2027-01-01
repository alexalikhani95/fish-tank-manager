# 05: Latest water test and Trend

Status: ready-for-agent
Blocked by: 04
Label: new design
Risky: no.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

The Tank screen shows the newest WaterTest's Readings, and the Trend marks WaterChanges, following the spec → Tank (Latest water test, Trend).

## Acceptance criteria

- [ ] Latest water test shows only the newest WaterTest, its date, tiles for coloured Parameters and text for the rest, with the spec's empty, loading and unavailable rules.
- [ ] The Trend uses a time scale; same-day Readings share a position and keep creation order, and the old distinct-positions test changes to match; points have Reading colours and an Ink outline and keep their accessible labels; the remembered Parameter still works.
- [ ] WaterChanges from the first to the last Reading shown, inclusive, are marked; the explanation shows only when there are any; an unavailable water-change log leaves the Trend without markers.
- [ ] The tooltip does not animate. A single Reading still draws.
- [ ] LLD (Trends) updated.
- [ ] Latest water test replaces the "Last water test" line in the details; its tests move with it.

## Comments

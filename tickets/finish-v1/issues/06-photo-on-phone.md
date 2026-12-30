# 06: Add a Tank's Photo from the phone

Status: ready-for-agent
Blocked by: 05
Label: new design (client-side image re-encoding and direct upload)
Risky: yes — replaces and removes the only stored Photo.
Test seams: Chromium against built PWA, real API and the S3 stand-in from 05.

## What to build

Add, replace, remove and show the Photo, following the [spec](../spec.md) → Photo screen and `lld.md` → Photo pipeline.

## Acceptance criteria

- [ ] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [ ] Picking an image re-encodes it to JPEG at most 1600px on its long side, keeps its orientation, uploads it directly and confirms it. Test the uploaded bytes and dimensions.
- [ ] The picker offers both camera and library. Drop `capture="environment"` from the `lld.md` sketch: it forces the camera.
- [ ] Tank detail and the Dashboard card show it with useful alternative text. No Photo, an expired link or a failed load leaves a tidy layout.
- [ ] Replacing keeps the old Photo until the new one is confirmed. Removing asks first. Failures at each step (link, upload, confirm) keep the current Photo and allow a retry; double taps do one upload; offline is disabled.
- [ ] An undecodable file gives a plain message and uploads nothing.
- [ ] Living design, `PLAN.md` and `docs/status.md` updated. Run the full verification suite.

## Comments

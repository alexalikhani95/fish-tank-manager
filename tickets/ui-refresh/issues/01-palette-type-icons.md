# 01: Palette, type, icons and the drawn tank

Status: ready-for-agent
Blocked by: None
Label: new design
Risky: yes: shared styles, theme, service worker precache and lockfile, used by every later ticket.
Test seams: Chromium at 320px against the built PWA and real API (PWA spec).

## What to build

The app takes the approved colours and fonts everywhere it stands today, with no layout change yet, following the [spec](../spec.md) → Palette, type, icons; Drawn tank scene (the component itself); and design.md → Palette, Type.

## Acceptance criteria

- [x] Every design.md colour is a theme token, reading colours included; the old tokens' values and leftovers are gone and no screen uses a raw colour. Shared button, input, label and message styles use them: main, second and destructive buttons are distinct, and every Delete is red.
- [x] Gabarito and Figtree are bundled (Latin only), used for headings and body, and precached; the PWA test proves the font files are in the precache.
- [x] Theme colour, manifest background and regenerated app icons match the spec.
- [x] `lucide-react` is added for icons. The drawn tank scene exists as a decorative component and is shown on sign-in and sign-up with today's headings, hints, errors and links; the shared header still supplies the app name until 02.
- [x] The shared button's colour transition is gone.
- [x] LLD (styling, PWA shell) updated.

## Comments

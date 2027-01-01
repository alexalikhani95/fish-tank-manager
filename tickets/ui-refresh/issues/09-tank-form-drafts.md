# 09: The Tank form keeps what was typed

Status: ready-for-agent
Blocked by: 08
Label: new design
Risky: yes: must never show one User's typing to another, or save a Tank twice.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

Leaving the Tank form and coming back restores what was typed, following the spec → Tank form (Draft). This is naive-user finding F1.

## Acceptance criteria

- [ ] Every point of the spec's Draft section is met.
- [ ] Each draft case listed in the spec → Testing Decisions has a browser test, including signing out during a save.
- [ ] Add Tank has Cancel; Cancel is hidden while saving on both forms.
- [ ] The finding's own steps pass: fill Add Tank, go to Settings, return, and the entries are there.
- [ ] LLD (Tank form), `docs/status.md` and `docs/patterns.md` (if its pointers moved) updated. A "Fixed in ui-refresh" line sits under F1 and F6 in `qa/naive-user/fish-tank-manager/findings/2026-12-30.md`. Run the full verification suite.

## Comments

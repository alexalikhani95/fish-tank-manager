# 02: Frame, navigation and Settings

Status: ready-for-agent
Blocked by: 01
Label: new design
Risky: yes: moves sign-out and changes how every screen is reached.
Test seams: Chromium at 320px against the built PWA and real API.

## What to build

The header, footer and menu leave every screen; back links, the Settings icon and a Settings screen with sign-out replace them, following the spec → Frame and navigation; Settings and sign-in (the Settings part).

## Acceptance criteria

- [ ] The strapline header, footer and signed-in menu are gone; offline, checking and unable-to-connect states remain.
- [ ] The Dashboard has a Settings icon link. Every other signed-in screen has the spec's fixed-parent back link, including the not-found rule, with a name that says where it goes.
- [ ] One centred column, 36rem at most; the Dashboard may reach 60rem. A reusable sticky bottom bar clears the home indicator and never covers the last content or a focused field. This ticket moves the log forms' and Tank form's existing Save and Cancel buttons into it.
- [ ] Settings has segmented native radio groups with the spec's labels, keeps Save units and its rules, and shows email, Sign out and its failure message.
- [ ] Existing browser tests are moved to the new navigation with no lost coverage, including signing out during a Photo upload.
- [ ] No sideways scrolling at 320px on any screen. LLD (shared layout) updated.
- [ ] Sign-in and sign-up show the app name with the drawn tank now that the header is gone.
- [ ] The new back link replaces the existing "Back to Tank" link on the entry-unavailable screen.

## Comments

# Ticket check: ui-refresh

1. **minor** (08): the Label says it copies styles from 02 and 07, but Blocked by lists only 02. Fix: `Blocked by: 02, 07`.

2. **minor** (01, 02): sign-in is covered twice, and its app name clashes for one commit. 01 adds the app name to sign-in and sign-up while the shared header, which already shows it (`web/src/main.tsx`), stays until 02. 02 then says the header leaves "every signed-in screen" and points at the spec's whole "Settings and sign-in" section, though the header also sits on sign-in, checking and unable-to-connect. Fix: in 01, say the shared header supplies the app name until 02. In 02, say "every screen", cite only the Settings part, and add "sign-in and sign-up show the app name with the drawn tank once the header is gone".

3. **minor** (02): `web/src/components/edit-log-entry.tsx` already shows a "Back to Tank" link when an entry is unavailable. A new back link with the same name puts two identical links on that screen, and `water-changes.spec.ts:482` and `water-tests.spec.ts:855` would then match both and fail. Fix: add "the new back link replaces the existing 'Back to Tank' link on the entry-unavailable screen".

4. **minor** (05): nobody is told to remove the "Last water test" line from the Tank's details. The spec keeps only last water change there and puts the test date in Latest water test, so after 05 the date shows twice. Four tests read the old line (`water-tests.spec.ts:30`, `:413`, `:507`, `:729`). Fix: add to 05 "Latest water test replaces the Last water test line in the details; its tests move with it".

5. **minor** (05): the criterion says same-day Readings "keep creation order" but leaves out that they now share a position. `water-tests.spec.ts:301` asserts the opposite: two same-day points at different positions. A builder told to keep old coverage could keep that. Fix: "same-day Readings share a position and keep creation order; the old distinct-positions check changes to match".

6. **minor** (07): no criterion for sideways scrolling, though the spec wants it on every screen and this ticket rebuilds both log forms after 02 checked them. A name, five colour steps and a number field with its unit in one row is the tightest layout in the work. Fix: add "no sideways scrolling at 320px on either form, with errors showing".

7. **minor** (06, 08, 09): document updates have gaps. 08 changes the Fish rows but has no LLD line (LLD → Tank form describes them). `docs/patterns.md` is updated only in 04, yet it also points at `tank-photo.tsx` (06) and `tank-form.tsx` (09). Fix: add "LLD (Tank form) updated" to 08, and "`docs/patterns.md` updated if the code it points at moved" to 06 and 09.

8. **minor** (09): "the finding's state updated" has no clear target. `qa/naive-user/fish-tank-manager/findings/2026-12-30.md` has no state field, and F6, which the spec says the palette fixes, is in no ticket. Fix: "add a line 'Fixed in ui-refresh' under F1 and F6 in that file".

## Answers

- **Buildable from ticket plus spec.md:** yes for all nine, with the fixes above. The spec links design.md (needed by 01) and mockups.html.
- **Test seams:** right. Vitest is needed only in 04, for the colour steps and merge order. `web/vitest.config.ts` picks up `src/**/*.test.ts`.
- **Blocked by:** right apart from finding 1, which does no harm while tickets are built in number order.
- **Green on its own:** each ticket can be, if it updates the browser tests it affects. This is from reading the code; nothing was run. 02 and 04 touch the most tests: the Dashboard and Sign out links are used across most specs, and 04 also affects `settings.spec.ts` and `auth.spec.ts`, which read the old log lists.
- **Coverage:** F6's record (finding 8) is the only spec item with no ticket, besides the document gaps in finding 7. Sign-in is the only item covered twice (finding 2).
- **Size:** none needs splitting. 02, 04 and 09 are the largest, but each is one connected change.

## Outcome

All 8 fixed in the tickets.

# Spec check: UI refresh

1. **minor** — Settings, line 151: "if that is today's behaviour; otherwise exactly as today" leaves the builder to find out what to build. Today is an explicit "Save units" button (`settings.tsx`; disabled when unchanged, offline or pending; `settings.spec.ts` covers it). The mockup has no Save button and shorter labels. Fix: "Choices are radio segments; the Save units button and its rules stay." Give the segment labels (mockup: Litres / US gallons / UK gallons, °C / °F; today's "US gallons (US gal)" will not fit three across at 320px), and add the button to "Differences from the mockups".

2. **blocker** — Draft, line 141: "the volume unit it was typed in" does not say what happens when no Volume has been typed. F1's own journey is: start Add Tank, notice the unit is wrong, go to Settings, come back. If the draft always stores the unit the form opened with (today's `useState(user.volumeUnit)`), the returning form still asks for the old unit, and only Cancel, which loses everything, gets out. The same applies to an untouched Volume in Edit Tank. Fix: "The draft keeps its unit only if the Volume was typed or changed. Otherwise a restored form uses the current unit (an untouched Volume in Edit Tank is shown converted and still counts as unchanged)." Add that test.

3. **blocker** — Draft, line 142 against line 146: "A form that matches what it started from leaves no draft", but after an unconfirmed save every field must be sent on return. In Edit Tank: change the name, lose the save's response, put the old name back, leave, return. Line 142 drops the draft, so the message goes and Save is disabled, though the server may hold the new name. Today an open form still sends every field here (`unconfirmed` in `tank-form.tsx`). Fix: "…leaves no draft, unless an earlier save was unconfirmed."

4. **minor** — Draft, line 147: a save rejected with a 400 while the User is elsewhere has no "matching state above". Line 141 says field errors are not kept, so the User returns to a filled form with no sign that it was refused. Fix: say so plainly: "After a rejected save the draft returns without a message; saving again shows the errors" (or keep that one rejection, if the keeper would rather see it).

5. **minor** — Draft, line 147: the case where the User has already returned to the still-saving form when the save ends is not stated. A builder could apply "the User is not moved" and leave them on a blank form. Fix: "If the form is open again when the save ends, it behaves as if the User had never left."

6. **minor** — Draft, line 144: Add Tank's Cancel during a save is not covered. Dropping the draft mid-save would let a late failure recreate it or a second Tank be created. Edit Tank's Cancel is hidden while saving today. Fix: "Cancel is hidden while saving, in both."

7. **minor** — Draft, line 143 and Testing line 165: signing out while a Tank save is in flight is not tested, and it is the likeliest way to break "must never outlive the User". `session.request` then rejects with `AbortError`, and the form's `onSettled` treats any non-400 error as unconfirmed, so it could write a draft after the clear. Fix: add "signed out during a save: no draft afterwards" to the draft cases (`photo.spec.ts` has the same test for uploads).

8. **minor** — Dates, lines 98, 106 and 107: "today's 'N days ago' wording" is not today's wording. `formatDayAgo` gives "1 Nov 2026 (12 days ago)", also "(today)" and "(yesterday)", and only the date for a future day. The mockups show "5 days ago" alone. Today the Dashboard's empty wording is "No water changes yet." / "No water tests yet."; "None yet" is the Tank screen's. Fix: choose one format and quote it. Simplest: keep `formatDayAgo` unchanged, use "None yet" on both screens, and list both under Differences.

9. **minor** — Amounts, lines 109 and 128: rounding is not stated, and the mockups show "37.5 L" and "31.3 L". Today's `formatAmount` rounds amounts of 10 or more to whole units, giving "38 L" and "31 L". Fix: "Amounts use today's rounding", and list it under Differences.

10. **minor** — Latest water test, line 106: loading and failed states are missing. "With no WaterTests, the section says 'No water tests yet.'" could be built to show while the log is loading or unavailable. Fix: "The empty message shows only after the log has loaded. While loading or unavailable, the section is left out; History says why."

11. **minor** — Trend, line 108: points filled with the Reading's colour can be almost invisible. Ammonia 0 is `#F5E34A` on White, about 1.3:1, and a single Reading has no line through it. This conflicts with stories 3 and 8. Fix: "Points have an Ink outline."

12. **minor** — Log water change, line 128: the percentage and amount sit over the picture in the mockup. At 10% only a thin strip is drained, so the text lands on the Photo, where contrast cannot be guaranteed. Fix: put the text beside or below the picture, or on a White backing.

13. **minor** — New control names are not given, though story 8 and the tests depend on them: the History "More" button (many identical ones), the banner button that opens the Photo, its dialog, the Tank screen's log buttons (mockup "Water change", today "Log water change"), and how a quick pick "shows which one matches" to a screen reader. Fix: name them, e.g. "More for water change: <today's context>", "View Photo of <Tank>", keep "Log water change" / "Log water test", and `aria-pressed` on quick picks.

14. **minor** — Back link, line 87: with a missing Tank, "Edit Tank and both log forms go to their Tank" leads to a second "Tank not found". Fix: "On Tank not found, the back link goes to the Dashboard."

15. **minor** — Count buttons, line 139: "minus is disabled unless the count is above 1" leaves 2.5 and 20000 undefined (both invalid, both above 1), and plus at 9999 is not stated. Fix: "Minus is enabled only for a valid whole number above 1. Plus is disabled at 9999."

16. **minor** — Story 6, line 24: "fonts and pictures never go missing" without a connection is not achievable for Photos. They come from expiring S3 links and the worker caches nothing at runtime (`vite.config.ts`, LLD → PWA shell). Fix: "…so that fonts, icons and the drawn tank never go missing."

17. **minor** — Documents, line 157: the list leaves out LLD → Trends, which says a "categorical date axis gives same-day Readings separate positions" and places the Trend below the log; both change. The WaterTest log paragraph changes too. `CONTEXT.md` already has **History** in this worktree. Fix: add Trends and the WaterTest log to the list, and drop or reword the `CONTEXT.md` item.

18. **minor** — "Nothing animates", line 90: today's shared `Button` has `transition-colors`, and the Recharts tooltip animates by default, so a builder who adds nothing still breaks it. Fix: say both are turned off, or reword to "No new animation".

19. **minor** — Same-day order, line 109: "latest created first" across two logs needs a stated key. The client types carry no creation time, and the API sorts each log by `_id` within a day. Fix: "on the same date, by `_id`, newest first", which keeps each log's own order and needs no API change.

## Outcome

All 19 settled in spec.md. Finding 4 took the simple option: a save rejected while the User is elsewhere leaves the draft without a message.

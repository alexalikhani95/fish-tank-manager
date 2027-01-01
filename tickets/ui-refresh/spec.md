# UI refresh

Status: ready-for-agent

Look, palette and type: [design.md](design.md). Pictures of the screens: [mockups.html](mockups.html). Where this spec and the mockups differ, this spec wins; the differences are listed in Further Notes.

## Problem Statement

The app works but looks very basic: text links and white boxes on a pale page, with a heading, menu, email address and sign-out button above every screen. A User's Photos are small, readings are plain lists, and the two logs sit apart, so it is hard to see whether a water change helped. Colours have no system. Separately, leaving a half-filled Tank form loses everything typed, without warning (naive-user finding F1, 2026-12-30).

## Solution

Every screen takes the approved look: large Photos, one palette where each colour has one job, test-kit colours on Readings, log buttons always in reach, and one History of WaterChanges and WaterTests per Tank. The Tank form keeps what was typed until it is saved, cancelled or the User is signed out.

Nothing about what is stored changes, and the API does not change.

## User Stories

### Look and navigation

1. As a User, I want every screen to use the same small set of colours, so that colour tells me something.
2. As a User, I want red only on deleting and errors, so that it always means "careful".
3. As a User, I want readable text and clear field edges, so that I can use the app beside the Tank.
4. As a User, I want the menu, email and sign-out off the top of every screen, so that my Tanks come first.
5. As a User, I want a back button on every screen below the Dashboard, so that I can move around in the installed app.
6. As a User, I want the app to look the same without a connection, so that fonts, icons and the drawn tank never go missing.
7. As a User on a computer, I want the phone layout centred, with Tanks side by side on the Dashboard, so that it is usable there.
8. As a keyboard or screen-reader User, I want every control named, reachable and visibly focused, so that the new look costs me nothing.

### Dashboard

9. As a User, I want each Tank shown with a large Photo, name, Volume and both last dates, so that I see what needs doing.
10. As a User, I want to log a water change or water test from each Tank's card, so that logging takes one tap.
11. As a User, I want a drawn tank where there is no Photo, so that the card does not look broken.
12. As a User with no Tanks, I want to be told so and offered Add Tank, so that I know how to start.
13. As a User, I want Settings reachable from the Dashboard.

### Tank

14. As a User, I want the Photo as a banner at the top, and to tap it to see the whole picture.
15. As a User, I want to add, replace or delete the Photo from the banner.
16. As a User, I want upload progress and failures shown as they are today, so that I know whether my Photo was saved.
17. As a User, I want the newest WaterTest's Readings near the top with their date, so that I see the latest state at a glance.
18. As a User, I want ammonia, nitrite, nitrate and pH coloured like a test card, so that I recognise them quickly.
19. As a User, I want the number always beside the colour, so that I never depend on colour alone.
20. As a User, I want the log buttons to stay at the bottom while I scroll.
21. As a User, I want WaterChanges marked on the Trend, so that I can see whether one helped.
22. As a User, I want one History, newest first, so that cause and effect sit together.
23. As a User, I want to edit or delete any entry in the History.
24. As a User, if one of the two logs fails to load, I want to see the other, and be told which is missing.

### Logging

25. As a User, I want to see the tank drain to the percentage I enter, so that I can picture the amount.
26. As a User, I want quick picks for common percentages, and still to type any other.
27. As a User, I want the amount of water shown in my unit as I choose.
28. As a User, I want to fill in only the Readings I tested, in compact rows.
29. As a User, I want the matching colour step marked as I type a Reading.

### Tank form

30. As a User, I want fish counts on plus and minus buttons, and still to type a number.
31. As a User, I want what I typed in Add Tank to be there when I come back.
32. As a User, I want the same for each Tank I am editing.
33. As a User, I want a Volume I typed to keep the unit I typed it in, even if I change units in Settings meanwhile.
34. As a User, I want Cancel to discard what I typed.
35. As the next person to sign in on this device, I must not see what the last User typed.

### Settings and sign-in

36. As a User, I want units as side-by-side choices, so that I see all of them.
37. As a User, I want to see who is signed in, and sign out, in Settings.
38. As a User, I want sign-in and sign-up to look like an aquarium app.

## Implementation Decisions

### Palette, type, icons

- The everyday and reading colours in design.md become theme tokens. Screens use tokens, never raw colours. Unused old tokens go. The drawn tank scene keeps its own colours inside its component.
- The theme colour is Deep blue and the manifest background is Water. The app icons are regenerated with the Deep blue background and a White fish.
- Gabarito and Figtree come from npm font packages, Latin subset only, imported through CSS so the files are hashed. The service worker precache must include them: it does not pick up font files by default. Other scripts fall back to the system font.
- Icons come from `lucide-react` (ADR-0005). Icon-only controls have an accessible name and a 44px target.

### Frame and navigation

- The shared header (strapline and app name), footer and signed-in menu go. The offline message and the "checking your sign-in" and "unable to connect" screens stay, restyled.
- The Dashboard has a Settings icon link. Every other signed-in screen has a back link with a fixed parent, not browser history: Tank, Settings and Add Tank go to the Dashboard; Edit Tank and both log forms go to their Tank, or to the Dashboard when the Tank is not found. Its accessible name says where it goes.
- Content sits in one centred column at most 36rem wide. The Dashboard may widen to 60rem and places cards side by side when each can be at least 18rem wide.
- The bottom bar (Tank: two log buttons; forms: Save, and Cancel where there is one) is sticky within the column, clears the phone's home indicator, and never covers a focused field or the last content.
- No animation: the shared button's colour transition and the chart tooltip's default animation are turned off.
- The Tank screen's log buttons read "Log water change" and "Log water test", as today; the short labels in the mockups are not used. Dashboard cards show "Water change" and "Water test".

### Drawn tank scene

- One bundled component, decorative to assistive technology. Used on sign-in and sign-up, on a Dashboard card and Tank banner with no Photo, and in Log water change for a Tank with no Photo. Also shown where a Photo exists but cannot be loaded; the Tank screen then still says "The Photo couldn't be loaded."

### Dashboard

- Order is unchanged. The card's Photo and name open the Tank. Dates keep today's format, such as "1 Nov 2026 (12 days ago)", or "None yet".
- Each card's two log links keep their current accessible names, including the Tank's name.
- Loading, unavailable with retry, empty, and "Tank removed" messages keep their wording.

### Tank

- Top to bottom: banner; status messages; name, Volume, brand and model; latest water test; fish and plants (each omitted when empty); Trend; History; bottom bar. Edit Tank is an icon link on the banner.
- **Photo:** the banner crops to fill. It is a button named "View Photo of <Tank name>" that opens the whole Photo in a native dialog with a Close button; Escape closes it and focus returns. With no Photo, the banner has a visible "Add Photo" button. With one, a "Photo options" button reveals Replace Photo and Delete Photo. Upload steps, outcomes, retry, focus and the one-refetch rule are unchanged.
- **Latest water test:** the Readings of the newest WaterTest only (first in the log's existing order), with its date in the same format. Coloured Parameters are tiles; the rest are text. Parameters not tested are left out. Once the log has loaded with no WaterTests, the section says "No water tests yet." While the log is loading or unavailable the section is left out; the History says why.
- **Last water change** stays visible on this screen with its date, beside the Volume line.
- **Trend:** same data, native Parameter picker, default and remembered choice. Points are placed by date (a time scale, not evenly spaced) so that WaterChanges can be marked. Same-day Readings share a position and keep creation order. Dashed Deep blue lines mark WaterChanges dated from the first to the last Reading shown, inclusive. The line is Ink; points take the Reading's colour, or Deep blue for uncoloured Parameters, always with an Ink outline so that pale colours show. Every point keeps its accessible label. Text under the chart explains the dashed lines, only when there are any. If the water-change log is unavailable, the Trend shows without markers.
- **History:** one list labelled "History", merged in the client from the two existing queries (ADR-0014's one-read rule still holds for WaterTests). Newest date first; on the same date, by `_id`, newest first, which keeps each log's own order. A WaterChange row shows "N% replaced", date, amount (today's rounding) and note. A WaterTest row shows date, its Readings (coloured marker plus Parameter name and value) and note.
- Each row has a "More" button that reveals its Edit link and Delete button in the row (a disclosure, not a menu). Its accessible name is "More for" followed by the same date and details the Edit link's name carries today. Edit, Delete and the confirmation dialogs keep their current accessible names, wording and behaviour. After a deletion, focus goes where it goes today.
- While one log loads, the History says so and shows the other. If one fails, its own unavailable message and retry appear above the other's entries. If both are empty: "No water changes or water tests yet."

### Reading colours

- One pure function maps a Parameter and a canonical value to a step 1–5, or none for GH, KH, temperature and salinity. Step 1 is the first colour in design.md. A value exactly on a boundary belongs to the lower step.

| Parameter        | Up to step 1 | Up to step 2 | Up to step 3 | Up to step 4 | Above  |
| ---------------- | ------------ | ------------ | ------------ | ------------ | ------ |
| Ammonia, nitrite | 0.125        | 0.375        | 0.75         | 1.5          | step 5 |
| Nitrate          | 5            | 15           | 30           | 60           | step 5 |
| pH               | 6.4          | 6.8          | 7.2          | 7.6          | step 5 |

- These are the midpoints of the keeper's approved scale: ammonia and nitrite 0, 0.25, 0.5, 1, 2; nitrate 0, 10, 20, 40, 80; pH 6.2, 6.6, 7.0, 7.4, 7.8.
- Colours show the value, never "safe" or "unsafe", and the app says nothing about safety.

### Log water change

- A picture of the Tank (its Photo, else the scene) is covered from the top by the typed percentage, with the percentage and the amount in the User's volume unit (today's rounding) as text on a White strip above the picture, never over it. An empty or invalid value shows a full tank and no amount.
- Quick picks 10, 20, 30 and 50 fill the percentage field and the matching one is marked as pressed, visibly and to assistive technology. The typed field stays, with today's validation.
- Date, note, saving, editing and every error message are unchanged.

### Log water test

- One row per Parameter in the existing order: name, number field with unit. Coloured Parameters also show their five steps with the matching one outlined; none when empty or invalid. The scale is decorative and not tappable.
- Date, note, saving, editing and every error message are unchanged.

### Tank form

- Fields stay as they are, including editable names for each Fish and Plant row. The count field gains minus and plus buttons named for their row: they step whole numbers between 1 and 9999; plus on an empty or invalid count gives 1; minus works only on a valid whole number above 1; plus is disabled at 9999.
- **Draft.** What is typed is kept in memory, one draft for Add Tank and one per Tank being edited, and restored on returning. It survives moving around the app, not a reload or closing the app.
  - It holds the typed text of every field and row, the Tank values it started from, and whether an earlier save was unconfirmed. Field errors are not kept.
  - It also keeps the volume unit, but only if the Volume was typed or changed. Otherwise the restored form uses the unit now chosen in Settings; an untouched Volume in Edit Tank is shown converted and still counts as unchanged.
  - A form that matches what it started from leaves no draft, unless an earlier save was unconfirmed.
  - It is dropped on a confirmed save, a confirmed Tank deletion, Cancel, and whenever the signed-in User is cleared (sign-out or an expired sign-in). It must never outlive the User who typed it.
  - Add Tank gains a Cancel button, which drops the draft and goes to the Dashboard. Cancel is hidden while saving, on both forms. Edit Tank's Cancel drops its draft and goes to the Tank. The back link keeps the draft.
  - Edit Tank still fetches the Tank before opening. If it no longer exists, the draft is dropped and "Tank not found" shows. Otherwise the draft is restored over the values it started from, and only fields changed from those are sent, as today.
  - After an unconfirmed save, returning shows the unconfirmed message again and every field is sent, as today.
  - Leaving while a save is in progress: returning shows the form still saving, and it cannot be sent twice. If the save succeeds while the User is elsewhere, the draft is dropped and the User is not moved. If it is unconfirmed, the draft stays, as above. If it was rejected, the draft stays without a message, and saving again shows the errors. If the form is open again when the save ends, it behaves as if the User had never left.
  - A save still in progress at sign-out must not recreate a draft when it ends.

### Settings and sign-in

- Units are native radio groups styled as segments, labelled Litres, US gallons, UK gallons, and °C, °F, under today's group names. The Save units button, its rules and all messages stay.
- Settings shows the email, Sign out, and today's sign-out failure message.
- Sign-in and sign-up show the scene, the app name, and today's headings, hints, errors and links.

### Documents

- Update the LLD sections this contradicts (shared layout, Tank screen, Trends, WaterTest and WaterChange logs, log controls, Photo shown whole, precache contents, Tank form), `docs/patterns.md` where it points at moved code, and `docs/status.md`. `CONTEXT.md` already has **History**.

## Testing Decisions

- Two existing seams, no new one. Good tests here check what a User can see and do, not class names or component structure.
  - **Browser tests** (Playwright against the built frontend and real API, 320px wide): every screen's behaviour, including drafts, History, Trend markers, Photo banner and dialog, sign-out from Settings, and no sideways scrolling at 320px.
  - **Unit tests** (Vitest): the colour-step function at each boundary, and the History merge order.
- Existing browser tests are updated only where this spec changes what the User sees. Every behaviour they cover stays covered; none is deleted to make the new layout pass.
- New draft cases: leave and return (Add, and two different Tanks being edited); unit changed meanwhile, with and without a typed Volume; an unconfirmed save followed by typing the old value back; Cancel; saved; signed out, then signed in again; signed out during a save; Tank deleted elsewhere; left during a save that succeeds, and one whose response is lost.
- The PWA test checks that the font files are precached.
- The reviewer compares each screen with its mockup, at 320px and at a computer width.

## Out of Scope

- Dark mode; a separate computer layout; animation.
- Choosing a test-kit brand, tapping a colour to enter a Reading, safe ranges or advice.
- Keeping drafts of water changes and water tests, or keeping any draft through a reload.
- Naive-user findings F2 to F5. F6 (Delete in the safe colour) is fixed by the palette.
- API, database and infrastructure changes.

## Further Notes

- **Differences from the mockups:** dates and Fish and Plant names are ordinary editable fields; sign-in keeps its current headings under the app name; Cancel buttons are kept; last water change stays on the Tank screen; the Photo button reads "Add Photo" when there is none; dates show the full date as well as "N days ago"; amounts keep today's rounding (38 L, not 37.5 L); Settings keeps its Save units button; Trend points have an outline; the percentage sits above the picture.
- **Installed iPhone app:** the Home Screen icon may keep its old colour until the app is removed and added again. The app itself updates on the next cold open.
- **Order:** palette, type and frame first, since every other screen builds on them.

## Stop 2 decisions

- The keeper approved ahead of seeing the tickets: "approve the spec, split it into tickets and build them all". Building carries on in the same session. The merge still needs the keeper.

## Discovered

- **Only our palette's Tailwind colours exist.** `bg-gray-100` or `bg-black/50` silently does nothing.
- **Class names built at run time are never generated** (`bg-nitrate-${n}`). Use `style={{ background: "var(--color-nitrate-3)" }}`; the pH tokens are `ph-1` to `ph-5`.
- **Links are Deep blue by default.** A link wrapping a whole card needs `text-ink`.
- **Pale blue is for "saved" messages**; empty, offline and unavailable boxes are White.
- **Button variants:** `primary`, `secondary`, `delete` (red outline, opens a confirmation), `destructive` (confirms it).
- **A plain `npm install` rewrites about 90 unrelated lockfile records.** Check that diff.
- **`BottomBar` must be the last child** of a `flex flex-1 flex-col` section. Buttons inside it need `form="<id>"`.
- **The bar's scroll margin covers only `a`, `button`, `input` and `select`.** Add other focusable elements to that rule in the stylesheet.
- **Full-bleed content uses `-mx-gutter`**; to touch the top, `first:-mt-4` on the section, as the sign-in form does, which leaves room for the offline message.
- **`Title` always draws a back link unless given `action`.** The Tank banner should use `BackLink` directly to avoid two.
- **Links that look like buttons** use `buttonClass`; round icon links use `IconLink`.
- **`TankImage`'s `fallback` shows both for no Photo and for a failed one.** Check `tank.photoUrl` before saying it couldn't be loaded.
- **The browser tests' `fits()` misses text overlapping inside the page.** Look at a screenshot.
- **Put spaces outside `whitespace-nowrap` spans**, or the line cannot break there.
- **Carried fixes:** ticket 05 gives the Trend's axes and tooltip palette colours (review-01); ticket 06 makes the back link on `/tanks/<id>/` (trailing slash) go to the Dashboard (review-02).
- **Edit and Delete are not in the DOM until More is opened.** Tests use `openMore(page)` from the helpers, again after each return to the Tank.
- **`tanks.spec.ts` leaves the shared User in UK gallons.** Set `volumeUnit` before asserting amounts.
- **`formatReading` returns "7.0 —" for pH**; strip the dash where it is shown.
- **Carried to 06:** the finding in review-04; four reading tiles wrap 3 + 1 at 320px, check how that looks.
- **Moving Fish and Plants below Latest water test breaks `page.locator("dl").first()`** in the Tank-edit tests; Latest water test has lists of its own.
- **Replace and Delete Photo are not in the DOM until Photo options is opened.** Tests use `openOptions`.
- **`Heading` is the title without a back link**; `DayAgo` is the shared date display.
- **Fish count buttons at their limit are `aria-disabled`, not `disabled`**, so focus stays; Playwright's `click()` on one waits and times out.
- **Draft rows:** `TankRow` holds string counts and can be stored as is; `newRow` keys restart after a reload.
- **Drafts live at `['tank-draft', tankId]`, outside `['tanks', id]`.** Any new way of deleting a Tank must call `dropDraft`. `page.goto` wipes drafts; tests use `openInApp`.

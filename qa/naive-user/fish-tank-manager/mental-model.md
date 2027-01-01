# Mental model: fish-tank-manager

What the app appears to do, from the screen only. Last run: 2027-01-01 (first run on the redesign). "F" numbers point to that day's findings.

## Getting around

- No top bar. The Dashboard ("Your Tanks") has a round Settings button; every other screen has a back arrow at the top left.
- Settings holds the units, my email and Sign out.
- A Tank card shows its Photo or a drawn aquarium, name, volume, and the latest water change and test. Tapping it opens the Tank; its two buttons log either one.
- Two Tanks may share a name. Only the volume and Photo tell them apart. (Seen 2026-12-30, not rechecked.)
- After a save, browser Back reopens the form just saved (F2); fixed since in `64720d1`, not rechecked by this user.
- A new version appears only after every tab is closed and the app reopened (F4).

## Settings

- Volume (litres, US gallons, UK gallons) and temperature (Celsius, Fahrenheit). Nothing changes until "Save units"; leaving first drops the choice silently.
- Volume labels on the Tank form follow the saved unit.

## Adding and editing a Tank

- Name and volume are needed; brand, model, Fish and Plants are optional. A Photo can only be added afterwards, on Tank detail.
- A Fish needs a name and a count, set by typing or with the minus and plus buttons. A wholly blank Fish row is ignored on save.
- Enter submits. Errors sit under the field and focus goes to the first one.
- A decimal volume works, but is shown rounded (F10). "12,5" is refused with a clear message.
- A half-filled Add Tank comes back after Back or the back arrow. Cancel, signing out and reloading the page clear it, without asking.

## Deleting a Tank

Seen 2026-12-30; only the button's place was rechecked.

- The button is at the bottom of Edit Tank, not on Tank detail.
- The confirmation names the Tank and says what goes with it. Focus starts on Cancel, and Escape closes it.
- Afterwards the dashboard says "<name> deleted."; Back shows "Tank not found".

## Photo

- "Add Photo" opens the file picker and uploads at once. It then becomes a camera button that reveals "Replace Photo" and "Delete Photo".
- Tapping the Photo opens it larger, with Close. Back leaves the Tank instead (F5).
- Deleting asks first, then the drawn aquarium returns.
- A file that is not a picture gets a plain message, and Add Photo stays usable. (Seen 2026-12-30.)

## Water changes

- Entered as a whole percentage from 1 to 100, typed or picked from 10, 20, 30 and 50. The drawn tank drains to match and shows the amount, such as "24 L out".
- Amounts in History are worked out from the Tank's current volume (F3).
- "Last water change" shows the date with "(today)", "(yesterday)" or "(10 days ago)". A date of tomorrow is accepted and shows none (F7).

## Water tests

- Any one of eight Readings is enough. The colours seem to copy a test kit's colour card, but nothing says so (F8).
- The Tank shows the latest test, and a Trend of one Parameter at a time. Dashed lines are water changes; tapping a point shows its date and value.

## History

- Water changes and water tests share one list, newest first. The "…" button on each reveals Edit and Delete; tapping elsewhere does not hide them.
- Deleting asks first and repeats the entry's details.
- A half-filled log form is lost on leaving (F1).

## Keyboard and 320 wide

- Everything tried works by keyboard, with a visible focus ring. Arrow keys move between Trend points.
- The Dashboard, Tank, Edit Tank, both log forms, Settings and sign-in fit 320 wide without sideways scrolling.

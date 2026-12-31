# Mental model: fish-tank-manager

What the app appears to do, from the screen only. Last run: 2026-12-30 (first run, ended early; see that day's findings).

## Getting around

- One top bar everywhere: Dashboard, Settings, Sign out, and my email.
- "Your Tanks" lists cards with Photo, name, volume and latest water change and test. Each card has its own links to log either one.
- Two Tanks may share a name. Only the volume and Photo tell them apart.

## Settings

- Volume (litres, US gallons, UK gallons) and temperature (Celsius, Fahrenheit). Nothing changes until "Save units"; leaving first drops the choice silently.
- Volume labels on the Tank form follow the saved unit.

## Adding and editing a Tank

- Name and volume are needed; brand, model, Fish and Plants are optional. A Photo can only be added afterwards, on Tank detail.
- A Fish needs a name and a count. A wholly blank Fish row is ignored on save.
- Enter submits. Errors sit under the field and focus goes to the first one.
- "12,5" is refused with a clear message; a decimal point works, though the shown volume may be rounded (F5).
- Leaving a half-filled form loses it (F1).
- After removing the only Fish row, focus goes to "Add Fish".

## Deleting a Tank

- The button is at the bottom of Edit Tank, not on Tank detail.
- The confirmation names the Tank and says what goes with it. Focus starts on Cancel, and Escape closes it.
- Afterwards the dashboard says "<name> deleted."; Back shows "Tank not found".

## Photo

- "Add Photo" opens the file picker and uploads at once. It then becomes "Replace Photo" and "Delete Photo".
- A file that is not a picture gets a plain message, and Add Photo stays usable.
- Deleting asks first. Tapping the Photo on Tank detail does nothing.

## Water changes

- Entered as a whole percentage from 1 to 100. The log adds the amount, worked out from the Tank's current volume (F2).
- "Last water change" shows the date with "(today)", "(yesterday)" or "(10 days ago)". A date of tomorrow shows none (F3).
- Deleting an entry asks first and repeats its details.

## 320 wide

- Add Tank, Tank detail and the dashboard fit without sideways scrolling, and long names wrap.

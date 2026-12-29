# Naive-user run: log corrections

2026-12-29, built app at http://localhost:4175, empty database, Chromium at 390x844. Source not read.

## Findings

### 1. minor: Delete is the loudest control on every log entry

- **Steps:** create a Tank, log a WaterChange or WaterTest, look at the entry on the Tank page.
- **Expected:** Edit at least as prominent as Delete, and Delete styled quietly or as a warning.
- **Observed:** Delete is a solid green button, the same style as "Save" and "Sign out"; Edit is a small underlined link beside it. With several entries the page reads as a column of Delete buttons.

### 2. minor: the delete dialog gives Cancel and Delete the same look

- **Steps:** press Delete on any entry.
- **Expected:** the permanent action stands out from the safe one.
- **Observed:** both are identical solid green buttons side by side; only the text differs.

### 3. minor: an old "saved" message comes back and contradicts the page

- **Steps:** log a WaterTest, edit it and save, then delete it. Separately: save an entry, then reload, or open Edit on another entry and press browser Back.
- **Expected:** "Water test saved." goes away once you do something else, and does not survive a reload.
- **Observed:** it stays. After the delete, the page shows "Water test saved." at the top, "Water test deleted." lower down and "No water tests yet." together. It also shows after a reload, and after going Back from an Edit that saved nothing. Seen for WaterChanges and WaterTests.

### 4. minor: removing the last Reading blames Ammonia and does not mention Delete

- **Steps:** edit a WaterTest whose only Reading is Nitrate, clear Nitrate, save.
- **Expected:** one message near the field I cleared, or at the group, ideally saying to delete the entry if it is unwanted.
- **Observed:** "Enter at least one Reading." appears twice, under the group heading and under Ammonia. Ammonia gets the red border and focus although it was never filled. The entry itself is correctly left unchanged.

### 5. minor: browser Back mid-edit drops typed changes without a word

- **Steps:** edit a WaterChange, change the note, press browser Back, then Forward.
- **Expected:** a warning, or the typed text still there on Forward.
- **Observed:** no warning; Forward shows the original note. The logged entry is unchanged, so only the typing is lost.

### 6. minor: saving or cancelling an edit loses your place in the log

- **Steps:** scroll to an older entry, press Edit, then Save or Cancel.
- **Expected:** return to the entry I was on (browser Back does restore the scroll position).
- **Observed:** the Tank page opens at the top, so on a phone you must scroll down again to check the correction.

## Worked as expected

- Edit forms open prefilled; Save stays disabled until something changes; Cancel changes nothing.
- Clearing a note and removing one Reading both save. A future date is refused with a clear message.
- Moving an entry's date re-sorts the log.
- Same-day entries can be told apart in the log and the delete dialog.
- Escape closes the dialog and returns focus to that entry's Delete button. Keyboard-only delete works, with focus starting on Cancel and visible.
- Latest dates follow deletions on the Tank page, down to "None yet"; the Dashboard matched when checked partway through.
- The Trend drops deleted points, keeps the chosen Parameter while it has data, falls back when it has none, and disappears with the last WaterTest.
- Going Back to a deleted WaterTest's edit page says it is no longer available and links to the Tank.
- Console errors were only the signed-out session check (401) and the refused future date (400).

VERDICT naive-user blockers=0 total=6 file=tickets/log-corrections/checks/naive-user.md

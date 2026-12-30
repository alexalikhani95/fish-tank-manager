# 03: Edit or delete a Tank

Status: ready-for-agent
Blocked by: 01, 02
Label: new design (shared create/edit Tank form; whole-Tank deletion)
Risky: yes — deletes a Tank and all its logs.
Test seams: Japa HTTP with real MongoDB; Chromium against built PWA and real API.

## What to build

Edit a Tank's name, volume, brand and model, and delete it, following the [spec](../spec.md) → Tank fields (brand and model only), Tank form, Delete a Tank.

## Acceptance criteria

- [x] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [x] The API stores, clears and returns `brand` and `model` on create and update, with the spec's limits. Old Tanks still read. Ownership and strict-body behaviour are unchanged.
- [x] One form creates and edits. Editing prefills from a fresh fetch, keeps untouched litres exact in every volume unit, and follows the spec's save rules, including a lost response.
- [x] Tank detail shows brand and model when set and links to Edit.
- [x] Delete names the Tank and its consequences; Cancel sends nothing; one request per confirmation. Afterwards the Dashboard shows a message, the Tank is gone, and its old links show the existing missing state. Other Tanks and their logs are untouched.
- [x] Living design updated.

## Comments

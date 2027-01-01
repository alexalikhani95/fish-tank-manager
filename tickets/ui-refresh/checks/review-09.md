# Review 09: Tank form drafts

Commit 9e9c9e6. Read-only review of the source and tests; nothing was built or run.

No blocker or important findings. Two minor.

## 1. minor: a User change noticed only by the `me` recheck does not clear the drafts

`web/src/session.ts:85` (`me.queryFn`), relied on by `web/src/tank-draft.ts:39`.

Drafts go when `replace()` runs: sign-in, sign-out or a 401 in this tab. If the cookie changes to another User in a second tab, this tab's next `['me']` refetch answers 200 with that User, and nothing is cleared.

Seen when: User A types in Add Tank in tab 1, then signs out and User B signs in, both in tab 2, before tab 1 is looked at again. Tab 1 then shows B's sign-in with A's draft in Add Tank. Spec: "It must never outlive the User who typed it."

Minor because ADR-0010 allows one User unless a second is made by script, and the gap is older than this commit (cached Tanks are kept the same way).

Fix: in `me.queryFn`, when the User fetched has a different `_id` from the cached one, remove every query except `me`, as `replace()` does.

## 2. minor: no browser test restores an unconfirmed Add Tank draft

`web/tests/browser/tank-edit.spec.ts`, the last test and "a draft remembers an unconfirmed save…". Both use Edit Tank only.

Add Tank is where a lost reply can lead to a second Tank. Its message on return ("check your Tanks so it isn't added twice") has no test. The code is shared with Edit Tank and reads correctly, so this is a gap in cover, not a known fault.

Fix: lose one POST reply, leave, return to Add Tank, and expect the typed name and that message.

## The Draft section, point by point

| Spec point                                                                 | Result                                                            |
| -------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| One draft for Add, one per Tank; survives moving around                    | Met. Own key per Tank, `gcTime: Infinity`, tested past 20 minutes |
| Holds all text, rows, starting values, unconfirmed; not field errors       | Met                                                               |
| Unit kept only for a typed Volume; untouched one converted and unchanged   | Met. An untouched Volume still sends the original litres          |
| A form matching its start leaves no draft, unless unconfirmed              | Met. Compared as saves are: trimmed, blank rows ignored           |
| Dropped on save, deletion, Cancel, User cleared                            | Met, except finding 1                                             |
| Cancel on Add Tank; hidden while saving on both; back link keeps the draft | Met                                                               |
| Edit fetches first; a 404 drops the draft; only changed fields sent        | Met                                                               |
| Unconfirmed: message again, every field sent                               | Met; see finding 2                                                |
| Left while saving: still saving, not sent twice, outcomes as specified     | Met                                                               |
| Save in progress at sign-out recreates nothing                             | Met                                                               |

## The risks asked about

- **Typing reaching another User:** sign-out and 401 remove the drafts in the same step that clears `me`, and `keepDraft` refuses to write without a User. A save that ends later finds its promise no longer stored and stops, before and after its refresh. Only finding 1 remains.
- **Saved twice:** the pending state is set in the submit event itself, so the second click of a double-click sees it; the existing double-click tests for create and edit are unchanged. A reopened form takes the stored promise and stays disabled.
- **Saved, but the draft survives:** the draft is dropped before the promise resolves, and the fields stay disabled until the form is left, so nothing can write it back.
- **Failed, but the draft is lost:** both rejected and unconfirmed saves write the draft back, with its row keys, so row errors still find their rows.
- **Lost to a refetch or unit change:** the form keeps its own copy from opening. Later Tank or `me` data does not reach it, and a failed background refetch does not close it.

## Old tests

None deleted or weakened. `hold` moved from `photo.spec.ts` to the helpers unchanged; the rest is added.

## Still open in the ticket

The last criterion (documents and the full verification suite) is unticked. The documents it names are updated in this commit; whether the full suite ran is not recorded there.

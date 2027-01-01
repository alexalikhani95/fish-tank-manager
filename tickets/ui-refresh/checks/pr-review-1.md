# PR review 1: ui-refresh (PR #26)

`git diff origin/main...HEAD` at 2b71d40. Read from the source, the tests, the installed Recharts and TanStack Query code, and the docs. Nothing was built or run, so layout at 320px is judged from the classes and the existing tests only.

No blocker or important findings. Four minor.

## Standards

### 1. minor: the LLD says the Tank screen shows `lastWaterTestAt`, which it no longer reads

`docs/design/lld.md:216` ("Dashboard cards and Tank detail show `lastWaterTestAt` and link to the form").

Seen when: someone changes how the API derives `lastWaterTestAt` and, trusting this line, expects the Tank screen to follow. Only `web/src/screens/dashboard.tsx:106` reads the field. The Tank screen takes its date from the first entry of the WaterTest log (`web/src/screens/latest-water-test.tsx:18`), as the same document's "Latest water test" paragraph says.

Fix: "Dashboard cards show `lastWaterTestAt`, Tank detail shows the latest water test (above), and both link to the form."

### 2. minor: `docs/status.md` records only the drafts

`docs/status.md:97`. AGENTS.md makes this file the only home for what exists and when it was verified, updated in the same PR. The UI refresh section has one row, Tank form drafts.

Seen when: a reader asks what this work shipped or how it was checked. The single History, Trend marks, Photo banner, log form pictures and sign-out in Settings are missing, and so is the full-suite result, which is only in `tickets/ui-refresh/log.md`. The earlier sections have both.

Fix: add a row for the new screens, and a "Local checks" row with the suite counts from the log for 518d8f1.

## Spec

### 3. minor: no test covers the Photo dialog closing when its picture fails

`web/src/components/tank-photo.tsx:91` and `:297`, added in 7db7c6f. `web/tests/browser/photo.spec.ts:243` opens the dialog only with a working picture.

Seen when: the `onError`, or the focus fallback to Photo options, is removed or broken. An expired link opened before it has loaded leaves a broken picture in the dialog again (review-06, finding 2), or focus is lost, and every test still passes.

Fix: hold the picture's request, open View Photo, then fail the request. Expect no dialog, and focus on Photo options.

### 4. minor: for 30 seconds after the last `me` read, a change of User in another tab goes unnoticed

`web/src/session.ts:88` (`me`) with the default `staleTime` at `:25`. 7db7c6f drops the drafts when a recheck finds another User, but returning to the tab rechecks only when `me` is more than 30 seconds old. Its browser test moves the clock 31 seconds first.

Seen when: User A reloads tab 1 and types in Add Tank. In tab 2, A signs out and User B signs in. Back in tab 1 within 30 seconds of the reload, A's typing is still there, and Create Tank saves it to B's account, because the cookie is now B's. The spec says a draft "must never outlive the User who typed it".

Minor because ADR-0010 allows a second User only by script, and the 30 seconds are older than this PR.

Fix: add `refetchOnWindowFocus: "always"` to `me`.

## Checked, with nothing to report

- **Sign-out and User changes:** sign-out, a 401 and a changed User all clear drafts, uploads and cached logs; a save or upload that ends later finds its entry gone and writes nothing. The `Outlet` key resets open forms.
- **Drafts:** restoring, unit conversion, unconfirmed and rejected saves, leaving and returning during a save, Cancel, deletion and a 404 on opening follow the spec. The form cannot stay on "Saving…": nothing drops a draft while its own form is open, apart from a User change, which closes the form.
- **Photo:** steps, retry, the one-refetch rule, late deletion and focus are as before. Disclosure and dialog behaviour match the spec.
- **History and Trend:** merge order, per-log loading and failure, names, deletion focus, marker range and the remembered Parameter match the spec. The tooltip always has a date: Recharts limits the active index to the chart's points.
- **Focus and 320px:** error focus follows screen order on all three forms. The bar's scroll margin covers every focusable element used. No fixed width exceeds the column.
- **Dead code:** the removed screens, old tokens and old props have no references left in the files read.
- **Rewritten browser tests:** every changed assertion was compared with origin/main. None is lost. Changed ones follow the spec: shared position for same-day Readings, the joint empty message, percentage focused before date, and Latest water test in place of the "Last water test" line.

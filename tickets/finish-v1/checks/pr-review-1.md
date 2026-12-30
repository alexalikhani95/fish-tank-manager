# PR review 1: PR #23 at 027633a

Read-only review of `origin/main...HEAD`. No suite was run; findings come from reading the code and the installed libraries.

## Findings

1. **Minor (Spec): a Photo deletion that finishes late silently cancels a newer upload.** `web/src/components/tank-photo.tsx:191-199` resets the upload entry to `{}` in `onComplete`, whatever it holds by then.
   Scenario: the keeper confirms Delete Photo on a slow connection, presses browser Back (a modal dialog does not stop it), returns to the Tank and picks a new picture. The delete then settles: its hook-level `onSettled` outlives the unmounted dialog and replaces the pending entry. `savePhoto` sees `dropped()` and stops before confirming. The step disappears with no message and the new Photo is not saved.
   Fix: in `onComplete`, clear the entry only if it has no `step`: `(upload) => (upload?.step ? upload : {})`.

2. **Important (Spec): one Photo that fails to load can replace the whole Dashboard with an error.** `web/src/screens/dashboard.tsx:44` tests `tanks.isError` before the loaded data. The branch was there before this PR, but 6294027 and 2554902 now refetch the list on their own when a picture fails and again on reconnecting (`tank-photo.tsx:34-40`). In query-core a failed refetch sets `status: 'error'` and keeps the old data, so the list is hidden although it is still loaded.
   Scenario: the list loads on weak signal, then the connection drops while the pictures download, with the phone still reporting online. A picture fails, the automatic refetch fails too, and every Tank, date and log link gives way to "We couldn't load your Tanks". Reconnecting can do the same if the phone reports online before requests work. The spec says "A failed image shows no picture and refetches the Tank once", nothing more. Tank detail already keeps loaded data through a failed refetch.
   Fix: show `Unavailable` only without data (`tanks.isError && !tanks.data`). Test: load the list, fail the image and the next `GET tanks`, and expect the card to stay.

3. **Minor (Standards, test gap): nothing tests that reconnecting allows another refetch after one was used.** `lld.md` → Photo screens says "reconnecting allows one more", which is `refetched.current = false` at `tank-photo.tsx:35`. In the offline→online test the Dashboard mounts already offline, so `refetched` starts false and the test would pass without that reset.
   Scenario: the reset is lost in a later tidy-up. A picture fails online, its one refetch fails, the phone drops and reconnects, and the Photo stays missing with every test green.
   Fix: extend the test: fail the picture and its refetched copy while online, go offline, then online, and expect one more read and the picture.

4. **Minor (Standards, living docs): two design-doc entries lag behind the code.** The Server state key table in `docs/design/lld.md` omits `['tanks', tankId, 'photo-upload']`, the one key with no source request; it appears only under Photo screens. The component table in `docs/design/hld.md` says the API talks to "S3 (sign)", but it now also sends HEAD and DELETE.
   Scenario: someone adding a query or a persister under `['tanks', tankId]` reads the table and assumes every entry can be fetched again. Someone trimming the Lambda role from `hld.md` drops `s3:DeleteObject`, and Tank deletion fails.
   Fix: add the key with "none: client-only, see Photo screens", and write "S3 (sign, check, delete)".

## Questions asked, answered by reading

**The upload entry in the query cache (2554902)**

- Refresh and invalidation: `refreshTankLogs` marks the entry invalidated but cannot fetch it. With a screen mounted, `skipToken` makes it disabled; with none, `isDisabled()` checks `queryFn === skipToken`. `setQueryData` keeps the options of an existing entry. Focus and remount do not fetch it either, so `staleTime` and `initialData: {}` have no effect on it.
- Garbage collection: `gcTime: Infinity` survives unmounting and later `setQueryData` calls. A pending upload or a retry is not dropped after minutes on another screen. Only a reload loses it, as `lld.md` says.
- Identity check: `savePhoto` keeps the object `setQueryData` returns, so structural sharing cannot make `dropped()` wrong. `dismissPhotoOutcome` leaves a pending entry as the same object and does not recreate a removed one.
- Sign-out, 401 or another login: `replace()` removes the entry. The session generation rejects late API replies, and the upload stops before confirming. An S3 PUT already running finishes as an unused private object, which the spec accepts. A confirm already sent can still be recorded for the User who sent it; nothing reaches the next login's cache.
- Deleted Tank: the Dashboard removes the entry and the upload stops. A confirm that wins the race is cleaned up by the API on both sides: `findOneAndDelete` in Tank delete, and the 404 path in confirm. The `photoUrl` write does nothing when the Tank is not cached.

**Does the offline→online test prove its claim?** Yes, by reading; it was not run against the old code. In 6294027 `onError` recorded the failed URL and returned while offline, nothing listened for `online`, and `networkMode: "always"` turns `refetchOnReconnect` off. The old code would pass every step up to reconnecting, then fail at the final `toBeVisible`, which is the right reason. Finding 3 is the part it does not cover.

**Other commits:** 2625271, 23b3b58, fca76bf, daae53c and df5b94d: no defect found beyond the above. Rounding, calendar days, the kept form unit, row-to-error mapping, content comparison, the late-Photo cleanup, the hidden 500 message, the 404 over an open log form and the `-v` container cleanup match the spec.

**Seams:** an open Tank form keeps its unit and exact litres through a unit change. Deleting the last Tank leaves `users` nonempty, so the backup passes; ADR-0015, ADR-0016, the script and the runbook agree.

**Docs:** `status.md` and `PLAN.md` say the work is unmerged and undeployed, with no conflicting claim found. The deploy and CI facts in `status.md` were not rechecked.

Standards: 2 (worst: finding 3). Spec: 2 (worst: finding 2).

Totals: 0 blockers, 1 important, 3 minor.

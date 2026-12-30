# Review 06: commit 6294027

## Findings

1. **Important: leaving Tank detail during an upload hides its outcome and drops the one-upload guard.** `web/src/components/tank-photo.tsx` keeps the pending state, the error, the retry (with its key) and `sending` in the component, while the mutation itself carries on after unmount.
   Scenario A: on a slow connection the keeper picks a picture, taps Dashboard, and the upload or confirm fails. Nothing says so, there and on returning, and the picture and retry are gone.
   Scenario B: the keeper returns to the Tank while picture A is still uploading. The page shows no progress and Replace Photo is enabled. They pick B, B is confirmed, then A's confirm arrives: the API swaps A in and deletes B, the newer choice, with no message.
   Found by reading: `mutationFn` and the hook-level `onSettled` survive unmount; component state does not. The upload has no timeout or Cancel, so leaving is the natural move when it stalls.
   Fix: keep the current upload per Tank outside the component (a module-level map, or a `mutationKey` read with `useMutationState`), so a returning keeper sees the step, error and retry, and the buttons stay disabled while it is pending. Test leaving and returning during a held upload, then a failure.

2. **Minor: the one automatic refetch can return the very URL that just failed, so the Photo stays missing.** `TankImage` hides a URL equal to `failedUrl`. Presigned URLs carry the time in whole seconds, so two reads of one key within the same second give the same URL.
   Scenario: the Tank loads, the picture fails at once on a network blip, and the refetch is answered in the same second. The URL is unchanged, so nothing is tried afresh and the picture stays hidden until some later refetch. An expired link is not affected, as its URL is older.
   The broken-Photo test hides this: it appends `&read=<n>` to make every read differ. `lld.md` ("Every refetch signs a new URL") is wrong in the same way.
   Fix: remount the image after the refetch settles (an attempt counter as `key`) rather than comparing URLs. Test with an unchanged URL.

3. **Minor: a picture that fails while offline is not tried again on reconnecting.** `onError` returns without refetching when offline, and nothing listens for `online`. TanStack Query does not refetch on reconnect here either: `networkMode: "always"` turns that default off (`query-core` `defaultQueryOptions`).
   Scenario: after a save the Dashboard list is refreshed in the background with a URL never yet loaded. The phone drops offline, the keeper opens the Dashboard and the picture fails. Back online, it stays missing on that screen until a refocus with data older than 30 seconds, or a remount with stale data. The same follows an online refetch that itself fails.
   Fix: when `useOnline()` turns true with a failed URL, clear the failure and refetch once. Test offline, fail, online.

4. **Minor: "Photo saved." can sit above the old Photo, or none.** The confirm's `photoUrl` reply is ignored and the screen relies on `refreshTankLogs`, which swallows failed refetches.
   Scenario: the confirm succeeds, then the Tank refetch fails. A replacement says saved but shows the old picture. A first Photo says saved with no picture, still offers "Add Photo", and has no Delete. The keeper may well upload it again.
   Fix: on success, set `photoUrl` from the reply in the cached Tank before refreshing. The spec's "do not seed the cache" rule concerns the Tank PATCH reply, which has no `photoUrl`.

5. **Minor: picking an unreadable file discards an earlier upload's retry and warning.** Each pick replaces `mutation.variables`.
   Scenario: a confirm is unconfirmed and the message says to try again to finish. The keeper picks a file the browser cannot open. The key, the warning and Try again all vanish, though nothing new was sent. If the first confirm never arrived, that good picture must be picked again.
   Fix: decode before replacing the retained upload, or keep the previous retry beside the unreadable-file message.

6. **Minor: only a dropped connection is tested as an unconfirmed confirm.** Keeping the key also depends on `error.status < 500` in `photo.ts`, and no test answers the confirm with a 5xx.
   Scenario: in production a timeout normally arrives as a 502 or 504 from CloudFront. If the condition became "any `ApiError`", the retry would upload again and the message would wrongly say "not saved", yet every test would pass.
   Fix: let the confirm reach the API, answer 504 to the browser, and assert the warning and the same key on retry.

## Checked, no other defect found

Ran the photo browser spec once, with the auth spec it depends on: 6 passed. Findings 1 to 6 come from reading the code and the installed libraries, not from reproductions. No AWS call. Nothing was tried on an iPhone.

- Failures on the page: the current Photo changes only at the confirm. A lost reply or 5xx keeps the key; a 4xx clears it and uploads afresh. If the retained key's object is gone, the API answers 422 and the next try uploads again. A completed delete clears the retry.
- Double taps: a synchronous guard covers both picking and retrying. The input is reset after each pick, so the same file can be picked again.
- Encoding: `img.decode()`, white canvas, null `toBlob` and object URL release match the spec. The canvas is at most 1600px a side, well inside iPhone limits, and the JPEG cannot approach 10 MB. HEIC stays a real-phone check.
- Credentials: the upload uses `credentials: "omit"` and only `Content-Type`.
- 401 mid-flow: the session is cleared and sign-in shown; the picked picture is lost, and the current Photo is untouched.
- Refetch loops: none; a second failure stops until a picture loads. Dashboard cards share one refetch.
- Hourly expiry: a cached expired URL fails, refetches and loads. The service worker caches no API or S3 response.
- Accessibility and layout: named buttons at least 44px high, alternative text with the Tank's name, focus moved to each outcome, and dialog focus restored. The 320px checks pass in the spec.
- Playwright: the API process gets the stand-in endpoint, dummy keys and blank profile and config files, which override the inherited environment. It cannot use the developer's AWS account.
- `docs/status.md`: the Photo row claims only the stand-in, and says merge, deploy and the phone check are to do. GitHub confirms PR #21 merged as `f3ee3e2` and the backup run at `3e01fa5`. The API, frontend and script test counts match the files. The `f3ee3e2` deploy and its smoke check could not be confirmed from the repo.

Totals: 0 blockers, 1 important, 5 minor.

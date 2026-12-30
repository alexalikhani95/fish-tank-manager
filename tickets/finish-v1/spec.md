# Finish v1

Status: ready-for-agent

## Problem Statement

Both logs work, but the keeper cannot correct or remove a Tank, record what lives in it, add its Photo, or choose units in the app. The Tank page also shows bare dates and percentages where the [PRD](../../PRD.md) promises "12 days ago" and the amount of water replaced.

## Solution

Finish the v1 feature list: a Settings screen, Tank edit and delete, brand, model, Fish, Plants and a Photo, plus the missing display details.

## User Stories

1. As the keeper, I want to choose my volume and temperature units, and see every screen use them straight away.
2. As the keeper, I want to see how long ago I last changed or tested the water, and how much water a change replaced.
3. As the keeper, I want to correct a Tank's name, volume, brand or model without altering values I did not touch.
4. As the keeper, I want to list the Fish (name and count) and Plants (name) in a Tank.
5. As the keeper, I want to delete a Tank with its logs and Photo after a clear warning.
6. As the keeper, I want to add, replace or remove one Photo per Tank, from the camera or library, including iPhone HEIC pictures.
7. As the keeper, I want backups to keep running if I delete my last Tank.
8. As the keeper, I want my typing kept and a truthful message when a save fails or is unconfirmed.

## Implementation Decisions

- **Settings.** `/settings`, linked from the signed-in navigation, edits `volumeUnit` and `temperatureUnit` through the existing `PATCH me`. A confirmed save updates the cached `me`, so all screens follow. Stored litres and °C never change. An already open form keeps the unit it opened with. Sign out stays in the navigation; it is not duplicated.
- **Relative dates.** Tank detail and Dashboard show the date plus "today", "yesterday" or "N days ago", counted in calendar days on the User's own clock. A future date (allowed by the one-day slack) shows the date alone.
- **Water replaced.** Each WaterChange row shows its percentage and the amount in the User's volume unit, derived from the Tank's current Volume and never stored. Changing the Volume changes past amounts. Round to one decimal; if that is below 10 show one decimal, otherwise a whole number. A real amount that rounds to 0.0 shows "less than 0.1".
- **Tank fields.** Add optional `brand` and `model` (trimmed, up to 80 characters; `""` clears), `fish` (`[{ name, count }]`) and `plants` (`[{ name }]`). Names are trimmed, 1–80 characters; count is an integer 1–9999; at most 100 rows each. Existing Tanks without these fields read as empty, with no migration. POST and PATCH accept them; PATCH replaces a supplied array whole and stays strict. Subdocuments carry no `_id`.
- **Tank form.** One form serves `/tanks/new` and `/tanks/:tankId/edit`. Editing follows the WaterChange edit rules in `lld.md`: open only from a successful fetch since mount, send only changed fields on a first save, send every field after an unconfirmed save, guard double submits, keep typed values on failure. An untouched Volume keeps its exact stored litres. Fish and Plants are rows with add and remove; keyboard focus moves sensibly on both.
- **Delete a Tank.** From the edit screen, a confirmation names the Tank and says its WaterChanges, WaterTests and Photo go too and cannot be undone. Reuse the dialog behaviour of `DeleteLogEntry`. A confirmed delete, or a 404, drops the Tank's cached queries and returns to the Dashboard with a message. The Photo object goes first, then logs, then the Tank, so a storage failure never costs the logs.
- **Backups.** Allow `tanks` to be empty or absent, as the logs already may be. `users` stays required and nonempty, and every count and collection-set check stays. A new ADR supersedes that part of ADR-0015.
- **Photo storage.** A private S3 bucket per environment, browser access only by presigned URL. Follow `hld.md` → Add a photo and `lld.md` → Photo pipeline, with three changes, recorded in those docs:
  - The API accepts `image/jpeg` only, at most 10 MB, because the client always re-encodes. The declared size is signed into the upload URL.
  - Each upload gets a new key, `tanks/<tankId>/<random id>.jpg`, so a failed replacement never damages the current Photo. Confirming checks the key belongs to this Tank and the object exists, swaps it in with one atomic update that returns the previous key, then deletes the previous object only if its key differs. Confirming the current key again succeeds and deletes nothing. If deleting the old object fails, the new Photo still stands and the failure is logged.
  - `photoKey` never leaves the API and cannot be set through Tank create or update.
- **Photo reads.** Tank list and detail return `photoUrl`, a presigned GET lasting up to one hour (less if the role's credentials expire first), or null. A failed image shows no picture and refetches the Tank once; a new URL is tried afresh. Repeated downloads after a refetch are accepted.
- **Photo configuration.** `PHOTOS_BUCKET` is optional in development and tests; without it, photo routes return 503 and `photoUrl` is null. Production must set it. Terraform creates the bucket (public access blocked, encrypted, CORS for PUT with header `content-type` from `https://<CloudFront domain>` only, no trailing slash) and grants the Lambda role put, get and delete on `tanks/*` only. No bucket listing.
- **Photo screen.** Add, replace and remove from Tank detail; show it there and on the Dashboard card. Show progress and errors, block double submits, and disable while offline. A picture the browser cannot decode gives a plain message.

## Testing Decisions

- API: Japa with real MongoDB for validation, defaults on old Tanks, array replacement, ownership and cascades. Photo tests use a small HTTP server standing in for S3; no AWS access and no new container.
- Browser: Chromium against the built app and real API, at 320px, for every flow above including unconfirmed saves and unit changes. Playwright runs the same S3 stand-in as its own `webServer`.
- Unit: relative dates across month, year and clock-change boundaries; water replaced rounding.
- Backup script tests for empty and absent Tanks, and still rejecting missing Users.
- `terraform validate` and a reviewed plan. Applying it is part of the approved deploy. Real-phone checks, including a HEIC picture, follow deployment.

## Out of Scope

- Species catalogue, several Photos, cropping, Photo backups, bulk actions, undo, offline writes.
- Staging, automatic deploys, logging and metrics. They follow as separate work.

## Further Notes

- The nightly backup covers MongoDB only. Photos are not backed up; the original stays in the keeper's camera roll.
- An upload that is never confirmed leaves an unused private object. Accepted at one keeper's traffic.

## Settled at spec check

Binding. Where this is more precise than the text above, follow this. Ticket numbers show who needs it.

- **(05)** Without list permission, S3 answers 403 for a missing key. Confirm treats HEAD 403 and 404 alike: 422, 'The upload did not arrive', nothing changed, and logs a 403. The stand-in returns 403 for a missing key.
- **(05, 06)** Confirming the current key again succeeds and deletes nothing. The swap is one atomic update that returns the previous key; only a previous key different from the new one is deleted. After an unconfirmed confirm, the client retries the same key, not a new upload. Test a repeated confirm.
- **(05)** Create the S3 client with `requestChecksumCalculation: 'WHEN_REQUIRED'`. Sign `ContentLength`, and `content-type` through `signableHeaders`. A test asserts the URL has no `x-amz-checksum-*` and signs both headers. The stand-in rejects a different length or type. The browser sends the Blob with `Content-Type: image/jpeg` and never sets `Content-Length` itself; the browser fills it in.
- **(05, 06)** CORS allows method PUT, header `content-type`, and origin `https://<CloudFront domain>` with no trailing slash. Upload with plain `fetch` and no credentials, not `session.request`.
- **(05)** Use a separate `aws_s3_bucket_cors_configuration`. Name the bucket `fishtank-photos-107014414355`, no versioning, no `force_destroy`. Do not set `AWS_REGION` on the Lambda: AWS reserves and supplies it.
- **(05, 06)** The stand-in is one module in `app/tests/helpers/` that Japa can start and Playwright can run as its own `webServer`. It answers CORS preflight for `http://localhost:4173` and only the headers production allows. Tests use `http://127.0.0.1:<port>` through `AWS_ENDPOINT_URL_S3`, dummy AWS keys and a test bucket name, never the developer's credentials. The photo service has a test seam to switch the bucket off.
- **(05)** POST 200 `{ uploadUrl, key }`, URL valid 5 minutes; size is an integer from 1 to 10,485,760. PUT 200 `{ photoUrl }`; wrong key 400; object missing 422. DELETE clears `photoKey` first, then deletes the object; an S3 failure is logged and still 204, as is a repeated removal. No bucket: 503. If the Tank vanished during confirm, delete the new object and return 404.
- **(03, 05)** Delete the Photo object first, then logs, then the Tank; update `lld.md`. With no bucket configured, skip the object and log it. An unconfirmed delete refreshes the Tank and Dashboard and says: 'Deletion was not confirmed. The Tank, or some of its logs and Photo, may already be gone. Check your Tanks, then delete again to finish.' Test a failure part-way and a successful second delete.
- **(03)** After a delete, go to the Dashboard, then remove the `['tanks', tankId]` queries without refetching and refresh `['tanks']` exactly. After an edit, refetch through `refreshTankLogs`; do not seed the cache from the PATCH reply.
- **(05, 06)** `photoUrl` lasts up to one hour, less if the role's credentials expire first. A failed image shows no picture and refetches the Tank once; a new URL is tried afresh. Repeated downloads after a refetch are accepted.
- **(01)** Round to one decimal; if that is below 10 show one decimal, otherwise a whole number. A real amount that rounds to 0.0 shows 'less than 0.1'. Tests: 0.04, 0.05, 9.94, 9.96, 10.4.
- **(01, 03)** Prefill Volume in the User's unit at up to 12 significant digits. It counts as changed only when its number differs from the one first shown; otherwise every save, including send-all, uses the original litres. The form keeps the unit it opened with, as WaterTest does.
- **(03, 04)** Tank replies always include `brand` and `model` as strings (`""` when unset) and `fish` and `plants` as arrays. Unknown keys inside a row are a 400 on POST and PATCH; top-level POST keys are still stripped.
- **(04)** A new row has a blank name and count. Keep a map from sent position to displayed row, and test an API error below a skipped blank row.
- **(06)** Decode with an `<img>` from an object URL and `img.decode()`, draw onto a white canvas, wrap `toBlob` in a Promise and treat a null result as undecodable. Release the object URL. Test an EXIF-rotated JPEG and a transparent PNG. HEIC stays a real-phone check.
- **(02)** The ADR states the trade-off (with `tanks` optional, accidental loss of all Tanks passes every night, and good copies expire after 30 days), marks ADR-0015 as partly superseded, and the runbook changes `REQUIRED` to `users` only. Change the existing 'missing or empty tanks rejects' tests to passes; keep a dumped-but-not-restored `tanks` failing.
- **(05)** Update `lld.md` → Rollback: answer no if the plan destroys `aws_s3_bucket.photos`; once this ships, roll back only to commits that include it. Optionally output `photos_bucket` and add a smoke check that a PUT preflight from the CloudFront origin is allowed.
- **(05)** The implementer runs `terraform validate` only. The session reviews the plan during the approved `npm run deploy`, before typing yes.
- **(all)** Merge PR #22 (`fix/keep-form-on-session-recheck`) first and bring `main` into this branch; keeping typed values in the new forms depends on it.

## Stop 2 decisions

The keeper approved the spec, all six tickets and these choices ("yes to all, merge #22 and start building"):

- Backups pass with no Tanks. Accepted: they no longer warn if every Tank vanishes by accident, and good copies last 30 days.
- Add a private S3 bucket for Photos in prod. Photos are not in the nightly backup.

Merging this branch and deploying it, including the Terraform apply that creates the bucket, still need the keeper's word at stop 3.

## Discovered

- **Unit capture (03).** Add Tank holds the unit it opened with in `useState(user.volumeUnit)`. The shared create/edit form must keep that and never convert with the live `user.volumeUnit`.
- **Prefill (03).** `formatVolume` and `formatAmount` round for display. Neither may be used to prefill a form.
- **Shared User in browser tests (all).** Every browser spec signs in as one User. A spec that changes units must reset them to L and °C in `afterEach`.
- **Change detection (04).** The Tank form decides what changed with `!==` per value. Arrays always differ, so `fish` and `plants` need their own comparison, or Save is always enabled. Focus on the first invalid field follows the key order of `invalid`, whose keys are element ids.
- **`photoKey` leaks (05).** List, detail, create and update all return the whole Tank. Strip `photoKey` in one place. Delete the Photo object at the comment at the top of `destroy` in `tanks_controller.ts`.
- **Create reply (06).** The create reply goes straight into the cache without `photoUrl` or last-log dates; treat them as possibly missing.
- **Browser tests (all).** `api()` lives in `helpers.ts`. After navigating, avoid a bare `getByRole("status")`: loading text has that role too.
- **Tank type (06).** `fish` and `plants` are required on the web `Tank` type and Tank detail reads `.length`: a mocked Tank reply in a browser test must include both arrays. Any new field in the Tank form goes through `same()` and into the exact-body test in `tank-edit.spec.ts`.
- **Carried from review 03 (self-check).** The WaterChange and WaterTest log forms still open for a Tank whose delete committed but lost its reply, because cached data is tested before a 404. Tank detail already handles it.
- **S3 stand-in (06).** Spread `s3StandInEnv` into the API `webServer` env in `web/playwright.config.ts`, or that process inherits the developer's AWS environment. Run it from `web/` with `node ../app/tests/helpers/s3_stand_in.ts`; fixed port 4180, shared with Japa, so the API and browser suites cannot overlap. `/` answers 403. `intercept` is in-process only: simulate failures with `page.route`.
- **Photo replies (06).** 422, 503 and 404 return `{ message }`; 400 returns `{ errors: [{ field, message }] }`. PATCH and POST Tank replies carry no `photoUrl`. `lld.md` still describes `createImageBitmap`; replace it with the `<img>` approach.

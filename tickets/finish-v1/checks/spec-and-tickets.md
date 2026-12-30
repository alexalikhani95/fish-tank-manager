# Spec and tickets check

## 1. Blocker: a missing Photo object looks like a permission error (spec → Photo configuration, 05)

The role gets no `s3:ListBucket`, so S3 answers HEAD for a missing key with 403, not 404. The spec does not say how confirm treats 403, and a stand-in returning 404 would hide the bug.

Suggested wording: "Without list permission, S3 answers 403 for a missing key. Confirm treats HEAD 403 and 404 alike: 422, 'The upload did not arrive', nothing changed, and logs a 403. The stand-in returns 403 for a missing key."

## 2. Blocker: retrying a confirm can delete the only Photo (spec → Photo storage, 05, 06)

If the confirm reply is lost, 06 allows a retry. The retry sends the key that is already current, and "stores it, then deletes the old object" then deletes the live Photo.

Suggested wording: "Confirming the current key again succeeds and deletes nothing. The swap is one atomic update that returns the previous key; only a previous key different from the new one is deleted. After an unconfirmed confirm, the client retries the same key, not a new upload. Test a repeated confirm."

## 3. Blocker: the SDK's default upload URL carries the checksum of an empty file (spec → Photo storage, 05)

Checked with `@aws-sdk/client-s3` 3.1199.0: a default presigned PUT includes `x-amz-checksum-crc32=AAAAAA==`, the checksum of zero bytes. S3 can then reject the real picture. A simple stand-in would accept it, so this would first show on the phone.

The same run confirmed `ContentLength` is signed (`content-length;host`), but `Content-Type` is not unless asked for.

Suggested wording: "Create the S3 client with `requestChecksumCalculation: 'WHEN_REQUIRED'`. Sign `ContentLength`, and `content-type` through `signableHeaders`. A test asserts the URL has no `x-amz-checksum-*` and signs both headers. The stand-in rejects a different length or type. The browser sends the Blob with `Content-Type: image/jpeg` and never sets `Content-Length` itself; the browser fills it in."

## 4. Blocker: CORS for PUT alone fails the browser's preflight (spec → Photo configuration, 05)

`Content-Type: image/jpeg` needs permission in the preflight, and the browser adds it from the Blob. The spec names only the method and origin.

Suggested wording: "CORS allows method PUT, header `content-type`, and origin `https://<CloudFront domain>` with no trailing slash. Upload with plain `fetch` and no credentials, not `session.request`."

## 5. Minor: inline CORS would make a Terraform cycle (05)

Checked with `terraform validate` on a scratch copy: a separate CORS resource is valid; a `cors_rule` inside the bucket fails with bucket → CloudFront → function URL → Lambda → bucket.

Suggested wording: "Use a separate `aws_s3_bucket_cors_configuration`. Name the bucket `fishtank-photos-107014414355`, no versioning, no `force_destroy`. Do not set `AWS_REGION` on the Lambda: AWS reserves and supplies it."

## 6. Minor: the S3 stand-in is underspecified for both suites (spec → Testing Decisions, 05, 06)

Playwright runs the API as a separate process, so an in-process Japa server cannot serve it. Signing also fails without credentials, as in CI. With a `localhost` endpoint the SDK uses `<bucket>.localhost`; with `127.0.0.1` it uses a path.

Suggested wording for 05: "The stand-in is one module in `app/tests/helpers/` that Japa can start and Playwright can run as its own `webServer`. It answers CORS preflight for `http://localhost:4173` and only the headers production allows. Tests use `http://127.0.0.1:<port>` through `AWS_ENDPOINT_URL_S3`, dummy AWS keys and a test bucket name, never the developer's credentials. The photo service has a test seam to switch the bucket off."

## 7. Minor: photo replies and removal order are not defined (05)

`lld.md` gives only the POST reply. PUT and DELETE replies, error codes, and what happens if S3 fails during removal are open.

Suggested wording: "POST 200 `{ uploadUrl, key }`, URL valid 5 minutes; size is an integer from 1 to 10,485,760. PUT 200 `{ photoUrl }`; wrong key 400; object missing 422. DELETE clears `photoKey` first, then deletes the object; an S3 failure is logged and still 204, as is a repeated removal. No bucket: 503. If the Tank vanished during confirm, delete the new object and return 404."

## 8. Minor: a failed Tank delete can leave the Tank with its logs already gone (spec → Delete a Tank, 03, 05)

Logs are deleted first, then the Photo, then the Tank. If S3 fails, the logs are lost and the Tank stays. The reused dialog would say only that the entry "may or may not have been removed".

Suggested wording: "Delete the Photo object first, then logs, then the Tank; update `lld.md`. With no bucket configured, skip the object and log it. An unconfirmed delete refreshes the Tank and Dashboard and says: 'Deletion was not confirmed. The Tank, or some of its logs and Photo, may already be gone. Check your Tanks, then delete again to finish.' Test a failure part-way and a successful second delete." In 05, replace "in the order `lld.md` gives" with this order.

## 9. Minor: reused refresh helpers would refetch a deleted Tank or drop fields (03)

`DeleteLogEntry` calls `refreshTankLogs`, which refetches the deleted Tank. Create seeds the cache from its reply; doing so after an edit loses the last-log dates and `photoUrl`, which PATCH does not return.

Suggested wording: "After a delete, go to the Dashboard, then remove the `['tanks', tankId]` queries without refetching and refresh `['tanks']` exactly. After an edit, refetch through `refreshTankLogs`; do not seed the cache from the PATCH reply."

## 10. Minor: "one hour" is an upper limit for photo links (spec → Photo reads)

A link signed with the Lambda role's temporary credentials stops when those credentials expire, even if its hour is not up. Each refetch also gives a new link, so the picture downloads again.

Suggested wording: "`photoUrl` lasts up to one hour, less if the role's credentials expire first. A failed image shows no picture and refetches the Tank once; a new URL is tried afresh. Repeated downloads after a refetch are accepted."

## 11. Minor: the water-replaced rule contradicts itself (spec → Water replaced, 01)

One decimal below 10 still shows 0.0 for small amounts: 1% of a 4 L Tank is 0.04 L. Values such as 9.96 are also unclear.

Suggested wording: "Round to one decimal; if that is below 10 show one decimal, otherwise a whole number. A real amount that rounds to 0.0 shows 'less than 0.1'. Tests: 0.04, 0.05, 9.94, 9.96, 10.4."

## 12. Minor: the Volume prefill and unit lock are unclear (spec → Tank form, 01, 03)

The spec does not say whether Edit shows the rounded or exact Volume. Add Tank also reads the live unit, so a preference changed on another device would relabel a typed number.

Suggested wording: "Prefill Volume in the User's unit at up to 12 significant digits. It counts as changed only when its number differs from the one first shown; otherwise every save, including send-all, uses the original litres. The form keeps the unit it opened with, as WaterTest does." Add the last sentence to 03's criteria.

## 13. Minor: empty and unknown Tank fields are ambiguous (spec → Tank fields, 03, 04)

"Read as empty" could mean absent, `""` or `[]`. POST strips unknown keys while PATCH rejects them, and nested rows are not covered.

Suggested wording: "Tank replies always include `brand` and `model` as strings (`""` when unset) and `fish` and `plants` as arrays. Unknown keys inside a row are a 400 on POST and PATCH; top-level POST keys are still stripped."

## 14. Minor: ignored blank rows shift error positions (04)

API errors use the sent position, such as `fish.1.name`. If blank rows are skipped, that is not the row on screen.

Suggested wording: "A new row has a blank name and count. Keep a map from sent position to displayed row, and test an API error below a skipped blank row."

## 15. Minor: the photo sketch may mishandle iPhone pictures (06, `lld.md` → Photo pipeline)

`canvas.toBlob` takes a callback, so the sketch's `await` returns nothing. `createImageBitmap` support for HEIC and rotation on iOS is unproven here, and transparent pictures turn black as JPEG.

Suggested wording: "Decode with an `<img>` from an object URL and `img.decode()`, draw onto a white canvas, wrap `toBlob` in a Promise and treat a null result as undecodable. Release the object URL. Test an EXIF-rotated JPEG and a transparent PNG. HEIC stays a real-phone check."

## 16. Minor: backups can no longer notice lost Tanks (02)

With `tanks` optional, accidental loss passes every night, and good copies expire after 30 days. That is a fair trade for deleting the last Tank, but it must be written down.

Suggested wording: "The ADR states this trade-off, marks ADR-0015 as partly superseded, and the runbook changes `REQUIRED` to `users` only. Change the existing 'missing or empty tanks rejects' tests to passes; keep a dumped-but-not-restored `tanks` failing."

## 17. Minor: rollback guidance is missing; deploy itself is fine (05)

`npm run deploy` needs no required change: one apply creates the bucket, policy and variable, and a missing variable fails the health check if production requires it at boot. Rolling back to an older commit would plan to destroy the photo bucket. S3 refuses while it holds pictures, leaving a half-finished apply.

Suggested wording: "Update `lld.md` → Rollback: answer no if the plan destroys `aws_s3_bucket.photos`; once this ships, roll back only to commits that include it. Optionally output `photos_bucket` and add a smoke check that a PUT preflight from the CloudFront origin is allowed."

## 18. Minor: Terraform plan has no owner (spec → Testing Decisions, 05)

The spec wants a reviewed plan, but 05 asks only for `validate`. A plan needs AWS access and reads the live state.

Suggested wording for 05: "The implementer runs `terraform validate` only. The session reviews the plan during the approved `npm run deploy`, before typing yes."

## 19. Minor: 04 and 05 look parallel but edit the same files (04, 05)

Both are blocked only by 03 and both change the Tank model, validator, controller, tests and `lld.md`.

Suggested wording: set 05 to "Blocked by: 04" and 06 to "Blocked by: 05". Also note in the spec: "Merge `fix/keep-form-on-session-recheck` first; keeping typed values in the new forms depends on it."

## Can each ticket be built from ticket plus spec?

| Ticket | Buildable now?       | Notes                                                |
| ------ | -------------------- | ---------------------------------------------------- |
| 01     | Yes, after 11        | Good size and seams                                  |
| 02     | Yes                  | Add 16 to its criteria                               |
| 03     | Mostly               | Settle 8, 9, 12 and 13; large but one coherent piece |
| 04     | Yes, after 13 and 14 | Good size                                            |
| 05     | No                   | Blockers 1 to 4; settle 6 to 8                       |
| 06     | No                   | Depends on 2 to 4 and the stand-in in 6              |

The spec covers everything the user agreed to build; no requested feature is missing.

VERDICT spec-and-tickets blockers=4 total=19 file=tickets/finish-v1/checks/spec-and-tickets.md

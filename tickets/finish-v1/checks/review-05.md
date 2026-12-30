# Review 05: commits bfb4727 and 8a38b58

## Findings

1. **Minor: a confirm that lands while its Tank is being deleted leaves the Photo in S3 for good.** `tanks_controller.ts` `destroy` deletes the key read by the Tank middleware, then removes whatever Tank document is there by the end.
   Scenario: one tab deletes the Tank while a phone's confirm finishes. The confirm swaps in K2 and answers 200; `destroy` deletes K1, the logs, then the Tank. K2 stays, private, with nothing pointing at it and no list permission to find it, although the dialog promised the Photo goes too.
   Acceptable for one keeper, but the fix is cheap: end with `findOneAndDelete`, and if the returned `photoKey` differs from the one already deleted, delete that object too (log a failure, still 204).

2. **Minor: repeating a confirm of the current key can bring back a deleted object.** `photos_controller.ts` `update` runs HEAD, then an unconditional swap.
   Scenario: the Photo is K1 and its confirm lost the reply. The retry's HEAD finds K1; another device then confirms K2, which deletes K1; the retry swaps K1 back in and deletes K2. The Tank points at nothing and both objects are gone. Removing the Photo between the retry's HEAD and swap also leaves a dead key.
   Acceptable for one keeper: it needs two requests overlapping within one S3 call, and adding the Photo again repairs it. A cheap fix removes the likely case: if `tank.photoKey === key`, return its `photoUrl` at once, with no HEAD or swap. A millisecond window remains when the retry loads the Tank after K2's swap but before K1's deletion. Closing it fully needs single-use keys (POST stores a pending key, confirm consumes it), which is not worth it here. The "confirming again deletes nothing" test expects a HEAD and would change.

3. **Minor: an S3 permission error during a Tank delete is sent to the client word for word.** `deletePhoto` in `TanksController.destroy` throws to Adonis, whose production JSON reply for a 500 is `{ message: error.message }` (`@adonisjs/http-server` `renderErrorAsJSON`).
   Scenario: the role's delete permission is broken. S3's AccessDenied text usually names the role ARN (with the account id) and the object ARN, so the reply contains the `photoKey` the spec says never leaves the API. Only the signed-in owner sees it. The Adonis part was read in the code; the S3 wording is from knowledge, not observed.
   Fix: in `exceptions/handler.ts`, answer unexpected 500s in production with a fixed message; the original is still logged.

4. **Minor: the browser-test API is not isolated from AWS, though `lld.md` says tests can never use the developer's credentials.** Only `app/bin/test.ts` applies `s3StandInEnv`. `web/playwright.config.ts` starts `bin/server.ts` without it, so that API inherits the shell's AWS variables and `~/.aws`, and takes `PHOTOS_BUCKET` from the shell or `app/.env`.
   Scenario: a developer sets `PHOTOS_BUCKET` locally, as `.env.example` now suggests, and ticket 06 adds a photo browser spec: it uploads to and deletes from the real bucket. Nothing reaches AWS today, because no browser spec stores a Photo.
   Fix: spread `s3StandInEnv` into that `webServer` env now, or make it a condition of ticket 06.

5. **Minor: the required log lines are not tested.** The spec requires a log for a HEAD 403, a failed object delete, and a Tank deleted with no bucket. Tests run with `LOG_LEVEL=silent` and check only statuses and stored state.
   Scenario: someone removes a `logger` call. All 16 tests still pass, and the only trace of an orphaned object or a broken bucket permission is lost.
   Fix: one test that captures the logger for these three cases.

## Checked, no other defect found

Ran: the photo API spec against its own database (16 passed), and the SDK offline with dummy credentials to inspect the URLs. Everything else is by reading. No AWS call, plan or apply.

- Keys: the pattern is anchored and built from the Tank's own id; path tricks, a trailing newline and objects are refused before any S3 call. Every photo route sits behind auth and the Tank middleware, and writes also filter on `userId`.
- `photoKey`: stripped in `toJSON` for list, detail, create and update; PATCH refuses it; POST drops it.
- Upload URL: `content-length`, `content-type` and `host` are signed, with no checksum. With `eu-west-2` the host is `fishtank-photos-107014414355.s3.eu-west-2.amazonaws.com`, matching the CORS check in `deploy.sh`, and the session token is included. The URL can be reused for its 5 minutes, by the keeper only.
- Swap and removal: apart from finding 2, only the previous, different key is deleted. Partial failures match the spec. A Tank whose logs fail to delete keeps a dead `photoKey` until the second delete, as settled.
- URL lifetime: may end early with the role's credentials; accepted in the spec and documented.
- Terraform: put, get and delete on `tanks/*` only; all four public access blocks; exact CloudFront origin for CORS; no dependency cycle. The diff only adds resources and one Lambda variable, so no replacement is expected; the real plan still needs reading before yes.
- Production browser: no CSP or response-headers policy, and the service worker has no runtime caching, so nothing blocks the S3 `<img>` or PUT.
- Boot and deploy: `PHOTOS_BUCKET` is required only when `NODE_ENV=production`, and Terraform sets it. The smoke check fails on a refused preflight (`curl -f`). It proves CORS only, not the Lambda's S3 permissions; the first real upload proves those.
- Lockfile: additions only, all from the npm registry with integrity hashes.
- Japa tests: the environment is overwritten before the app loads, with a loopback endpoint and dummy keys, so they cannot reach real AWS.

Totals: 0 blockers, 0 important, 5 minor.

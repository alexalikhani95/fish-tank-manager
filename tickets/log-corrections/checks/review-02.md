# Ticket 02 independent review

Reviewed commit `4d36367` against ticket 02, the log-corrections spec and AGENTS.md.

## Findings

1. **Blocker (declared gap a, worse than declared): a save after a lost response can report success while storing a date the form does not show.** `web/src/screens/log-water-change.tsx:103-112`. `original` is never updated or discarded after an unconfirmed save, so `patch` omits any field set back to its first value. Reproduced in Chromium:
   - Entry is 2 Nov, 30%. Change the date to 1 Oct and save; the PATCH commits but the response is lost.
   - Set the date back to 2 Nov. Save is disabled, although the server holds 1 Oct.
   - Also change the percentage to 45. Save is enabled and sends only the percentage. The app says "Water change saved." and the log shows **1 Oct**, 45%, while the form showed 2 Nov.

   The spec keeps values after an unconfirmed save so the keeper can correct them; here a correction is silently dropped. Small fix: once a save is unconfirmed, treat the form as changed and send all three fields. Add this sequence as a browser test. Fix it before ticket 03 copies the pattern.

2. **Minor (declared gap d): the stale-log guard has no test.** `web/src/screens/log-water-change.tsx:70`. Replacing `isFetching` with `isPending` leaves all browser tests passing. That regression would briefly show "no longer available" for an existing entry while an old cached log refetches.

3. **Minor: a recently cached log can wrongly say an existing entry is gone.** `web/src/screens/log-water-change.tsx:66-80`, with the 30-second `staleTime` in `web/src/session.ts:23`. Reproduced: load Tank detail, add an entry elsewhere, then open its edit link in the same app session within 30 seconds. No refetch happens and the page says the entry is no longer available, with no retry. The comment at line 69 claims the log has "just loaded", which is not guaranteed. Narrow, because in-app links come from the same log.

4. **Minor: a fast double-click sends two DELETEs.** `web/src/components/delete-log-entry.tsx`, confirm button. Reproduced with Playwright `dblclick`: two requests, because the second click lands before the pending state renders. Both target the same entry ID, so no other entry can be lost; the second gets 404. The observed message was still "Water change deleted.", but the order of the responses could make it "no longer available". A synchronous ref guard would close it.

5. **Minor: leaving during a pending save pulls the keeper back.** `web/src/screens/log-water-change.tsx:122-127`. Reproduced: press Save, then Dashboard; when the save settles, the app navigates to Tank detail. Hiding Cancel covers only one exit. Create already behaved this way, and no data is affected.

6. **Minor (declared gap b): "Water change saved." stays beside "Water change deleted."** `web/src/screens/tank-detail.tsx`, `saved` status. Both statements are true, focus moves to the newer one, and nothing is lost. It is confusing when the saved entry is the one just deleted.

7. **Minor (declared gap c): fully identical entries look identical in the confirmation.** `web/src/screens/water-change-log.tsx:93-96`. Date, percentage and note are shown, which distinguishes same-day rows whose values differ, as the spec asks. For exact duplicates, removing either leaves the same visible log, and the request uses the selected row's ID.

## Verified

- **API contract:** PATCH and DELETE each filter on entry, Tank and User in one atomic operation. PATCH's earlier existence check only decides 404 before 400; the write repeats the full filter. Tests cover 200/204/400/401/404, malformed IDs, other-Tank, foreign and mismatched-owner entries, repeated deletion, cookie and bearer auth.
- **Fields:** forged and unknown fields are stripped, omitted fields retained, an empty note clears, null is rejected, and ID and creation order are preserved.
- **Phone flow:** queries and mutations use `retry: false` and `networkMode: "always"`, so nothing is retried, queued or replayed. Lost responses refresh history and both summaries before the message appears.
- **Reruns on MongoDB 27039:** WaterChange API tests 20/20; browser run 7/7 (5 WaterChange, 2 auth prerequisites). Lint, typecheck and the status-claims gate pass. The full API, frontend and script suites were not rerun.
- **Would the tests fail?** In a scratch copy, 14 of 15 deliberate breakages were caught: each Tank/User filter on both mutations, unvalidated body, missing refresh on error for edit and delete, one automatic retry for each, both offline guards, wrong-entry delete, form key and sending an unchanged date. The survivor is finding 2.

Probes and breakages ran only in the scratch copy. Generated route files are unchanged by these runs; `web/dist` (ignored) was rebuilt from this commit.

VERDICT review-02 blockers=1 total=7 file=tickets/log-corrections/checks/review-02.md

## Re-review

Reviewed fixes `7df0991` and `564fef3` (`git diff 4d36367 564fef3`). No blockers and no new findings. Three minor findings remain, all deliberately left.

| Finding                                        | Status                                                                                                                                                     |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1. Correction dropped after a lost response    | **Fixed.** The original sequence now sends all three fields and the log shows 2 Nov, 45%. A 400 after the lost save does not bring the partial patch back. |
| 2. Stale-log guard untested                    | **Fixed.** The breakage that survived before is now caught.                                                                                                |
| 3. Recent cached log says an entry is gone     | **Fixed.** Opening Edit always refetches and waits for the result.                                                                                         |
| 4. Double-click sends two DELETEs              | **Fixed**, and for Save too. One request per double-click.                                                                                                 |
| 5. Leaving during a pending save pulls back    | Open, minor, deliberately left.                                                                                                                            |
| 6. "Saved" stays beside "deleted"              | Open, minor, deliberately left.                                                                                                                            |
| 7. Fully identical entries look identical      | Open, minor, deliberately left.                                                                                                                            |
| Implementer's gap: Edit reopened on stale data | **Fixed.** After a lost save and failed refresh, reopening shows the retry state, then prefills the stored values.                                         |

### Checked

- **Opening the form:** it needs a fetch that finished successfully after the screen mounted. Once open, it survives a failed refetch and going offline with its values intact. As a result Edit cannot be opened offline; `lld.md` says so.
- **Retry after failure:** scratch probes confirmed that Save works again after a 400, a lost response and an offline attempt, and Delete after an offline attempt and a failed request. Deleting two entries in a row also works.
- **Create:** a 400, then a failed request, then a retry produced exactly one entry, and an empty note is still omitted.
- **Would the tests fail?** All 11 deliberate breakages in a scratch copy were caught: unconfirmed state never set or also set on a 400; no forced refetch; opening after a failed fetch or from cache; form not kept open; each double-submit guard removed or never released; and the finding 2 survivor.
- **Reruns on MongoDB 27039:** full browser suite 19/19, frontend tests 14/14, build, lint, typecheck, format and status-claims gate pass. API tests were not rerun because no API code changed.

Not probed: a successful background refetch while the form is open. From the code, typed values are held in component state and are not overwritten.

VERDICT review-02b blockers=0 total=3 file=tickets/log-corrections/checks/review-02.md

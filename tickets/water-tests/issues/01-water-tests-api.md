# 01: Save and read WaterTests through the API

Status: ready-for-human
Blocked by: none
Label: pattern (WaterChange model, validator, controller and functional tests)
Risky: yes — new API contract, Tank ownership and cascade delete.
Test seams: Japa HTTP requests with real MongoDB and the existing controlled clock.

## What to build

Add authenticated WaterTest create and list routes, expose the latest test date on Tank reads, and delete a Tank's WaterTests with it. Use the contract and Parameter table linked in the [spec](../spec.md).

## Acceptance criteria

- [x] Add the `water_tests` collection, index, timestamps and schema whitelist. Store only known Parameter keys with numeric values and derive owner IDs from the authenticated User and loaded Tank.
- [x] Wire GET and POST behind the existing auth-then-Tank middleware. Verify unauthenticated requests return 401 before Tank lookup, authenticated malformed/missing/foreign IDs return 404, cookie auth works, and bearer fallback works.
- [x] POST returns 201 with the WaterTest, including a JSON object for `readings`. Test an omitted Parameter versus a zero Reading, empty and unknown keys (name the unknown key in the 400), nonnumeric, negative and non-finite values, date boundaries and invalid calendar dates, and optional notes including empty text, whitespace and invalid types. Preserve note text exactly.
- [x] GET returns the full owned log with 200, sorted by date and then creation order descending. Test empty logs, same-day ordering and separation between Tanks. Requests cannot forge ownership fields.
- [x] Tank list and detail expose nullable `lastWaterTestAt`, derived on read without changing the existing list order or WaterChange summary. Use one grouped query for the list and one sorted lookup for detail. Verify null and populated values.
- [x] Tank DELETE removes owned WaterTests before removing the Tank. Test that unrelated logs survive and clean up the new collection in test fixtures where needed.
- [x] Update the living design for the implemented model, create/list contract, summary and cascade. Update the backup runbook to say the archive and restore check cover WaterTests when present. Keep the backup script's required-collection list as it is.

## Comments

2026-12-29 — Implementer hand-off

- Added `water_tests`, Parameter catalogue, schema whitelist, GET/POST routes, Tank summaries and cascade deletion. Both log validators share the existing real-calendar-day rule; WaterChange behaviour is unchanged. Updated living API design and backup runbook; backup script required collections unchanged.
- Red → green tracer tests covered create/list (404 → 201), summaries (missing → nullable/latest date), and cascade (orphaned → empty log after fixture ID reuse). All new assertions observe HTTP responses; fixture setup and cleanup use real MongoDB. Numeric-overflow JSON (`1e400`) verifies non-finite rejection without JSON.stringify converting it to null.
- Checks: typecheck and lint pass; 89 Japa tests (13 WaterTest), 11 Vitest tests, 15 script tests, production web build and six existing Chromium tests pass. Status and changed-file format checks pass.
- Reviewed the diff against the ticket and standards locally; no remaining findings. Parallel review subagents were skipped under the parent dispatch's explicit no-spawn instruction; orchestrator review remains pending.
- No ticket scope skipped. WaterTest frontend and its browser journey remain with tickets 02/03; no deploy or phone check in this ticket.
- Disposable Docker MongoDB container `fishtank-water-tests-mongo` is left running on `127.0.0.1:27039` for later agents. API tests use `MONGO_URL=mongodb://127.0.0.1:27039/fishtank_test`; browser tests use `MONGO_BROWSER_URL=mongodb://127.0.0.1:27039/fishtank_browser`. All commands used Node 24.11.1 after the initial install identified default Node 23. Worktree-local `npm ci` completed under Node 24.

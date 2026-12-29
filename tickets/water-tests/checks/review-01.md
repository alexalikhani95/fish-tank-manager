# Review 01 — WaterTests API

Verdict: PASS. Blockers: 0. Important: 0. Minor: 0. Total findings: 0.

## Scope

Independent review of `9fa32391b6e51148e0232a6b045b9c49eba33eb6` against its parent `7e8bceabbb03776fc3b0cffb1252b22cd352a329`, limited to ticket 01. Read the complete ticket and feature spec, including Carried to review; domain glossary; relevant HLD/LLD sections; ADR-0007 and ADR-0011; repository guide, workflow, git conventions and documented patterns. Checked the complete source diff, new HTTP tests, relevant middleware and exception handling, existing WaterChange implementation, existing frontend callers and backup script.

## Findings

No actionable findings from the source review.

## Evidence

- GET/POST use the existing auth-then-Tank middleware. The loaded Tank belongs to the authenticated User; controller reads and child deletion filter by both IDs. POST derives ownership from this context after Zod strips forged top-level owner fields. Foreign, malformed and missing Tank IDs remain indistinguishable 404s after authentication; unauthenticated requests remain 401s.
- The readings object is strict and nonempty. Known optional keys preserve absence versus zero, numeric validation rejects coercion, negative and non-finite values, and existing error handling names unknown nested keys. The Mongoose Map repeats the key whitelist and finite/nonnegative constraints, uses the explicit `water_tests` collection, and flattens to the documented JSON object through normal response serialization.
- Date validation is extracted unchanged from WaterChanges, retaining real-calendar-day checking and the controlled UTC-today-plus-one bound. Optional notes remain exact strings, including empty/whitespace text; null is rejected.
- Full-log reads sort by date and `_id` descending, following the established WaterChange creation-order convention. Tank summaries use the required grouped list query and sorted detail lookup, apply both ownership filters, preserve Tank ordering and WaterChange summaries, and return null for empty logs. Existing callers tolerate the additive summary field.
- Tank deletion removes owned WaterTests before the Tank. Other Tanks and Users retain their logs; the HTTP cascade test reuses the deleted Tank ID to expose any orphaned records. Existing Tank/WaterChange fixtures clean the new collection.
- Living model, create/list contract, summary and cascade documentation agree with the implementation. The Trend endpoint/query-key removal follows the approved spec. The backup runbook now describes optional WaterTests coverage and count verification; the required baseline collection list is unchanged, as requested. PATCH/DELETE WaterTest routes and PWA work are outside ticket 01.

## Independent validation

Node 24.11.1 on macOS arm64, using the existing loopback MongoDB at port 27039 and a separate `fishtank_review01_test` database:

- `npm run test --workspace app -- --files tests/functional/water_tests.spec.ts`: 13 passed. Disposable boot values supplied for HOST, PORT, APP_URL and APP_KEY. The initial invocation stopped at missing boot environment values before running tests; the corrected invocation above completed successfully.
- Reviewed existing Tank and WaterChange tests for compatibility and cleanup. The focused suite also exercises their summary and deletion behavior; broader regression checks remain the orchestrator's responsibility.
- Review report formatting passed. The separate review database was dropped after the suite; the shared MongoDB container was left running.

No source edits or commits; only this review report is retained. No deployment or actual-phone acceptance was attempted.

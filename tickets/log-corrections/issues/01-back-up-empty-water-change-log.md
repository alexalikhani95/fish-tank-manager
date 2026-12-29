# 01: Keep backups working with an empty WaterChange log

Status: ready-for-agent
Blocked by: none
Label: pattern (existing dump and restore procedure)
Risky: yes — adjusts the production backup's acceptance criteria.
Test seams: backup script against disposable MongoDB and disposable archive fixtures; no production access or upload.

## What to build

A keeper can delete their final WaterChange without causing the nightly backup to fail. Apply the approved backup rule in the [spec](../spec.md) before shipping WaterChange deletion.

## Acceptance criteria

- [x] A dump and restore with nonempty Users and Tanks succeeds when the WaterChange collection is absent and when it exists with zero documents.
- [x] A missing or empty Users or Tanks collection, an empty dump, any dumped/restored count mismatch, or a different collection set still fails before writing or uploading an archive. Test the retained checks. WaterTests remain optional and are checked whenever present.
- [x] Preserve the single-database check, secret handling, archive-only verification behavior, schedule, role, location and retention. No production data is used for testing.
- [x] Record the reversal of the previously accepted WaterChange requirement in an ADR. Update the backup runbook to describe the new rule.

## Comments

- Implementation complete; awaiting parent review. Status remains `ready-for-agent` until the merge step, per the issue tracker conventions.
- Changed only the required collection list in the production backup script (`users tanks`); added ADR-0015 and updated Manual backup in `lld.md`.
- Red → green at the approved script seam: the absent-WaterChange fixture initially failed with `required collection waterchanges is missing or empty in the dump`, then passed after the policy change.
- `node --test scripts/backup.test.mjs`: 15 passed (14 scenarios plus the parent test), using real disposable MongoDB and archives. Covers absent/empty/populated logs, required collections missing/empty, empty/multiple-database dumps, WaterTest count mismatch, missing/extra restored collections, archive-only verification and broken archives. Alternate real archives are substituted at the Docker restore boundary to exercise mismatches. Every rejected backup preserves an existing OUT file and makes no AWS call; archive-only mode with a bucket also makes no AWS call.
- Normal repository checks and local verification are recorded in `docs/status.md` → Log corrections. Initial API invocation lacked required environment variables; rerunning with the documented disposable CI environment passed. No application changes were needed.
- No AWS, production data, upload, schedule, role or retention changes. Phone acceptance belongs to the later feature ticket and release.
- Standards/spec self-review found no outstanding issues. The requested no-subagents scope overrides the review skill's parallel-agent workflow; the parent session performs its independent review.

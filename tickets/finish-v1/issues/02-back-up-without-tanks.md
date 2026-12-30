# 02: Keep backups working with no Tanks

Status: ready-for-agent
Blocked by: none
Label: pattern (copies the empty WaterChange log change, ADR-0015)
Risky: yes — changes the production backup's acceptance criteria.
Test seams: backup script against disposable MongoDB.

## What to build

Let the nightly backup pass when the User has deleted every Tank, following the [spec](../spec.md) → Backups.

## Acceptance criteria

- [x] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [x] Empty and absent `tanks` both pass a real dump and restore. Missing or empty `users`, count mismatches and collection-set mismatches still fail before upload.
- [x] A new ADR records the change and supersedes that part of ADR-0015; the runbook matches.
- [x] No production or AWS access.

## Comments

Check results, 2026-12-30:

- [Review of 43ef2d5](../checks/review-02.md): `node --test scripts/backup.test.mjs` failed as written because Docker's disk was full; with the throwaway database directories held in memory, 17 of 17 passed.
- After the fix for the anonymous volumes those runs left behind (`docker rm -f -v`): the same file, unmodified, 17 of 17 passed; volumes new after the run: 0 (36 before the fix).

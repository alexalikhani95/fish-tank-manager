# 02: Keep backups working with no Tanks

Status: ready-for-agent
Blocked by: none
Label: pattern (copies the empty WaterChange log change, ADR-0015)
Risky: yes — changes the production backup's acceptance criteria.
Test seams: backup script against disposable MongoDB.

## What to build

Let the nightly backup pass when the User has deleted every Tank, following the [spec](../spec.md) → Backups.

## Acceptance criteria

- [ ] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [ ] Empty and absent `tanks` both pass a real dump and restore. Missing or empty `users`, count mismatches and collection-set mismatches still fail before upload.
- [ ] A new ADR records the change and supersedes that part of ADR-0015; the runbook matches.
- [ ] No production or AWS access.

## Comments

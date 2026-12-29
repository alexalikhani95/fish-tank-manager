# 01: Keep backups working with an empty WaterChange log

Status: ready-for-agent
Blocked by: none
Label: pattern (existing dump and restore procedure)
Risky: yes — adjusts the production backup's acceptance criteria.
Test seams: backup script against disposable MongoDB and disposable archive fixtures; no production access or upload.

## What to build

A keeper can delete their final WaterChange without causing the nightly backup to fail. Apply the approved backup rule in the [spec](../spec.md) before shipping WaterChange deletion.

## Acceptance criteria

- [ ] A dump and restore with nonempty Users and Tanks succeeds when the WaterChange collection is absent and when it exists with zero documents.
- [ ] A missing or empty Users or Tanks collection, an empty dump, any dumped/restored count mismatch, or a different collection set still fails before writing or uploading an archive. Test the retained checks. WaterTests remain optional and are checked whenever present.
- [ ] Preserve the single-database check, secret handling, archive-only verification behavior, schedule, role, location and retention. No production data is used for testing.
- [ ] Record the reversal of the previously accepted WaterChange requirement in an ADR. Update the backup runbook to describe the new rule.

## Comments

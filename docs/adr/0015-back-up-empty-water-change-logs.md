# 0015. Back up empty WaterChange logs

- **Status:** Accepted, partly superseded by [0016](0016-back-up-without-tanks.md): `tanks` is no longer required
- **Date:** 2026-12-29

## Context

The original [nightly backup specification](../../tickets/nightly-backup/spec.md) deliberately required nonempty Users, Tanks and WaterChanges and accepted that deleting the final WaterChange would fail the backup. WaterTests are already optional. The approved [log corrections specification](../../tickets/log-corrections/spec.md) adds WaterChange deletion: an empty log is a valid state and must not stop backups.

## Decision

We will allow `waterchanges` to be empty or absent, as `water_tests` already can be. Only `users` and `tanks` must be present and nonempty. This reverses the original nightly backup specification's accepted WaterChange requirement.

We retain single-database verification, reject dumps with no collections, require every dumped collection to restore with exactly its dumped count, and require the restored collection set to match the dump. Archive-only verification keeps its existing checks without inventing original dump counts. The schedule, credentials, role, storage location, retention and secret handling stay as defined in ADR-0013 and the backup runbook.

Requiring one WaterChange was rejected because it treats a valid empty log as backup corruption. Allowing empty Users or Tanks was rejected because the approved policy retains those safeguards.

## Consequences

- A User can delete the final WaterChange without interrupting backups.
- A missing or empty WaterChange log alone cannot distinguish intentional deletion from source data loss; that trade-off is accepted.
- All collections present, including optional logs with zero documents, remain subject to exact restore verification.
- Regression checks use disposable MongoDB databases and archives, with no AWS or production access. The operating procedure lives in `docs/design/lld.md` → Manual backup.

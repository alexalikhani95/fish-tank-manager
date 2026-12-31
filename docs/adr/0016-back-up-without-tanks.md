# 0016. Back up with no Tanks

- **Status:** Accepted
- **Date:** 2026-12-30

## Context

[ADR-0015](0015-back-up-empty-water-change-logs.md) kept `users` and `tanks` required and nonempty. The [finish v1 specification](../../tickets/finish-v1/spec.md) lets the User delete a Tank. Deleting every Tank is then a valid state and must not stop backups.

## Decision

We will allow `tanks` to be empty or absent, as the logs already may be. Only `users` must be present and nonempty. This supersedes the part of ADR-0015 that required nonempty Tanks; the rest of it stands.

Every other check stays: single-database verification, rejection of a dump with no collections, the exact restored count for every dumped collection (`tanks` included) and a restored collection set that matches the dump.

Keeping `tanks` required was rejected because the nightly backup would fail for as long as the User had no Tanks.

## Consequences

- A User can delete every Tank without interrupting backups.
- Accidental loss of all Tanks now passes the backup every night. Good copies expire after 30 days, so the loss must be noticed and restored within that time.
- The archive-only recheck (`ARCHIVE=<file>`) no longer notices missing Tanks either: it has no dumped counts to compare against.

# 05: Store a Tank's Photo

Status: ready-for-agent
Blocked by: 04
Label: new design (first S3 use from the API)
Risky: yes — new cloud storage, permissions and deletion.
Test seams: Japa HTTP with real MongoDB and an in-process S3 stand-in.

## What to build

The Photo API and its Terraform, following the [spec](../spec.md) → Photo storage, reads and configuration. No screens.

## Acceptance criteria

- [x] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [x] POST, PUT and DELETE `tanks/:tankId/photo` as in `lld.md` → API with the spec's changes. Cover type and size limits, another Tank's key, a missing object, replacement, repeated removal, ownership, and no bucket configured.
- [x] Tank list and detail return `photoUrl` or null. `photoKey` never appears in a response and is rejected on update.
- [x] Deleting a Tank deletes its Photo object before its logs and the Tank itself; update `lld.md` → Cascade delete.
- [x] Terraform in its own commit: bucket, access block, encryption, CORS, least-privilege Lambda policy, environment variable. `terraform validate` passes; nothing is applied.
- [x] Living design updated.

## Comments

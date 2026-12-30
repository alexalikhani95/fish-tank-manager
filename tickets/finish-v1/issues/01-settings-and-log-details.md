# 01: Choose units and see how long ago and how much

Status: ready-for-agent
Blocked by: none
Label: pattern (existing `PATCH me`, forms and display helpers)
Risky: no
Test seams: Vitest for date and amount helpers; Chromium against built PWA and real API.

## What to build

The Settings screen and the two missing display details, following the [spec](../spec.md) → Settings, Relative dates, Water replaced.

## Acceptance criteria

- [x] Every point for this ticket in the spec's "Settled at spec check" is met and tested where testable.
- [x] `/settings` is reachable from the signed-in navigation, shows the stored units and saves both. After a save, Dashboard, Tank detail, both logs, the Trend and new forms use the new units without a reload; stored values are unchanged.
- [x] Save is disabled when unchanged, offline or pending. Failed and unconfirmed saves keep the choice and say so; a double submit sends one request.
- [x] Dashboard and Tank detail show the date with "today", "yesterday" or "N days ago"; future dates show the date alone. Unit tests cover month, year and clock-change boundaries.
- [x] Each WaterChange row and its delete confirmation show the amount replaced in the User's unit, with the rounding in the spec.
- [x] Living design updated.

## Comments

Handoff, 2026-12-30. Done: PR #22 merged and brought into this branch; spec and tickets approved. Next: build this ticket, then 02 to 06 in order.

- Test database: `docker run -d --name fishtank-v1-mongo -p 127.0.0.1:27039:27017 mongo:8`; remove it (`docker rm -f -v`) at the end. Use Node 24.11.1.
- API tests need the environment values in `.github/workflows/ci.yml`; this worktree has no `.env`. Run them before the other checks, since they regenerate route files. The rest can run in parallel, browser tests after `build:web`.
- `app/.adonisjs/server/routes.json` is generated and untracked: never commit it.
- Still open outside this feature: `docs/status.md` shows prod at `7372873`, but `f3ee3e2` was deployed on 2026-12-29 (smoke check passed). Correct it on this branch. Phone acceptance of log corrections is still pending from the keeper. The first nightly backup under ADR-0015 had not run when this was written: check `gh run list --workflow backup.yml`.

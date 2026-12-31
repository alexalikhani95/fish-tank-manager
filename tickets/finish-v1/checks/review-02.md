# Review 02: commit 43ef2d5

1. **minor** — `scripts/backup.sh` archive-only mode (`ARCHIVE=<file>`): there are no dumped counts, so with `REQUIRED="users"` an archive that lacks `tanks` now prints "✓ the copy restores whole" and exits 0; before, it failed. ADR-0016 describes only the nightly effect and says "every other check stays", without noting that the manual recheck lost its only `tanks` check. No test covers a recheck of a Tank-less archive. The script never uploads in this mode, and the printed collection list still shows the absence.
2. **minor** — `docs/status.md` → Log corrections → "Ticket 01 backups" still says "Users and Tanks remain required and nonempty" and cites only ADR-0015. It is a dated entry (2026-12-29) and stays true of `main` until this branch merges, but `docs/status.md` is the only status surface and nothing there records ticket 02. Add the new rule (or a pointer to ADR-0016) in this PR.
3. **minor** — `tickets/finish-v1/issues/02-back-up-without-tanks.md`: every criterion is ticked but `## Comments` is empty, so the ticket holds no record of which checks ran or their results.

## Checked, no finding

- Nothing else newly passes in dump mode. `tanks` left the presence check only; missing/empty `users`, no collections, several databases, count mismatch, failed documents and collection-set mismatch all still fail before save and upload.
- The new tests prove their claims: empty and absent `tanks` go through real dump and restore; the two "dumped but not restored" cases match the per-collection count message, so they would fail if that check went. `rejects` also asserts no AWS call and an untouched `OUT`. None of the passing cases exercises a real upload; that was already so.
- ADR-0016 states the trade-off and 30-day expiry, ADR-0015 is marked partly superseded, and the `lld.md` runbook says `users` only. No live contradiction in `.github`, `infra`, `PLAN.md`, `hld.md` or the other ADRs. `tickets/nightly-backup/spec.md` keeps its original three-collection rule as history; ADR-0015 already reversed it.

## Test run

- `node --test scripts/backup.test.mjs` as written: **did not pass here.** First run and repeat both failed because Docker's disk was full ("No space left on device", then "the throwaway mongod did not start"); the repeat had 1 pass, 16 fail.
- Same suite, unmodified, with a `docker` wrapper on PATH that puts `/data/db`, `/data/configdb` and `/tmp` in memory: 17 of 17 pass. The failures were the environment, not the commit.

## Needs attention (environment, not counted as a finding)

- **The shared test database `fishtank-v1-mongo` (port 27039) crashed at 09:30:50 UTC and is still stopped.** That was during my first test run, with Docker's disk full, so my run probably tipped it over. Ticket 03's API and browser tests will fail until it is restarted. I did not touch it.
- Free Docker space first: 485 unused volumes hold most of 52 GB, 220 of them seen from today. I deleted none, since I cannot prove whose they are. Most of today's predate my run (it started 09:28:32). Their timing suggests test runs leave volumes behind, but two probes of `docker run --rm` then `docker rm -f` left none, so the cause is not established.

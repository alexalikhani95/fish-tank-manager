# Ticket 01 independent review

Reviewed commit `faa314e8e7a2ae454dcb49a15cb0d0720ee6878a` against ticket 01 and the approved log-corrections specification. No blocking findings; one nonblocking operational observation.

## Findings

1. **Nonblocking: the default script gate now depends on Docker and has variable runtime.** `scripts/backup.test.mjs:29` always starts a real source MongoDB container, and every `backup()` call starts another restore container. `.github/workflows/ci.yml` discovers this file through `node --test 'scripts/**/*.test.mjs'` inside its existing 15-minute job. The recorded 33-second focused run versus 396-second complete script run establishes local variability, but does not establish a CI failure. Real integration coverage is explicitly required by the spec, and the current Ubuntu CI runner already supports Docker/MongoDB. Keep the real coverage and assess remote CI timing before treating runtime as a merge blocker. If stalls recur, give the Docker integration an explicit gate with a visible prerequisite and its own timeout rather than silently skipping it. The existing per-command 120-second timeout is not an overall suite deadline; the startup retry loop and sequential scenarios can exceed it.

This first finding was recorded before the remaining exploration.

## Backup semantics and safety

The only production-script behavior change removes `waterchanges` from `REQUIRED`. Users and Tanks remain required and nonempty in both the dumped counts and restored database. Empty dumps still fail, the database set must still contain exactly one name, every dumped collection still requires an identical restored count, and the collection-name sets must still match. Thus an absent or empty WaterChange becomes valid without bypassing verification of a present log. The same holds for WaterTests.

Archive-only verification retains its existing weaker evidence: required collections, exactly one restored database and successful restore; it has no original dumped counts. It still never uploads, even if a bucket is supplied. Secret acquisition, masking, YAML handling and sanitized failure output are untouched. No schedule, role, storage or retention changes are present. ADR-0015 explicitly records the accepted reversal and the runbook describes it accurately.

## Regression quality and portability

The tests exercise the public script with real tools and disposable data. They cover absent and empty WaterChanges, empty and populated WaterTests, required collections absent/empty, an empty dump, multiple databases, optional-log count mismatch, missing and extra restored collections, valid archive-only verification, invalid required collections in archive mode and a broken archive. Substitute real archives at the restore boundary are a reasonable seam for failures a successful dump cannot naturally produce. Rejection cases preserve a pre-existing output and assert that the AWS stub was never called; explicit source configuration and the stub keep the tests away from production credentials.

No concrete Linux CI portability blocker was found. The source database is reached container-to-container using its Docker bridge address, so it does not depend on publishing a host port or macOS-only host routing. The existing Ubuntu job already uses `mongo:8`; the test adds Docker lifecycle work rather than a new platform requirement for that runner. Host-owned temporary directories permit cleanup of root-owned archive files on Linux, consistent with the production script's existing bind-mount approach. Remote Docker daemons are outside the existing local bind-mount workflow.

Always-on integration is defensible for this safety-sensitive behavior and the approved real-MongoDB seam. The measured 396-second local run makes CI duration worth observing, not sufficient evidence to delete coverage or declare the ticket blocked. No remote CI timing evidence was available in this review.

## Validation and limits

Static inspection of the ticket, spec, commit, backup script/tests, workflow, runbook and ADRs only. No Docker suites, production or AWS access; no source edits. The implementer's test results were reviewed as recorded and were not independently rerun.

Verdict: 0 blockers, 1 nonblocking observation.

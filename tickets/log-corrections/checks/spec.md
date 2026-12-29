# Spec review

## Finding 1 — blocker: backup policy remains awaiting a decision

The spec is marked `ready-for-agent`, but its implementation decisions still label the backup change **Backup policy to approve**. The requested log correction feature requires deleting the final WaterChange; the spec also says this reverses an earlier deliberate backup policy. The user's “yes build it” authorized edit/delete after a recommendation about correcting logs, but does not settle this newly surfaced reversal. Resolve and record the decision before dispatching implementation; otherwise an implementer must either make an unapproved policy decision or leave an explicit user story unmet.

## Finding 2 — minor: completion behavior for the edit form is unspecified

The spec defines Cancel returning to Tank detail and requires refreshed data after a confirmed change, but does not say whether a successful Save returns to Tank detail or stays in the editor with confirmation. It also says an empty patch submits nothing without defining the visible result when Save is pressed with unchanged values. Either behavior can be implemented safely, but specify the intended result so the phone journey has an unambiguous acceptance check. This does not block implementation of the mutations.

## Checked without a finding

- Deployed routing has an existing compatible design: `infra/prod/main.tf` routes `/api/*` to Lambda, allows PATCH and DELETE (line 235), disables API caching, and forwards viewer headers/cookies through the existing origin-request policy. No method-enablement infrastructure change is needed for these routes. The deployment phone check should exercise the new edit and delete paths through CloudFront; local browser checks alone do not prove deployed behavior.
- The existing low-level design already reserves both child-entry PATCH/DELETE routes. Whole-object Reading replacement matches that design. Canonical precision, zero versus absence, note clearing, creation order, atomic ownership scope, cached lost-response recovery, final-entry removal and missing direct links have testable requirements in this spec.
- The backup blocker is supported by the current runbook and `scripts/backup.sh` (`REQUIRED="users tanks waterchanges"`), which reject an empty or absent WaterChange collection. The proposed policy is concrete and testable once accepted; the spec should test both an absent collection and a present empty collection because it explicitly allows both.

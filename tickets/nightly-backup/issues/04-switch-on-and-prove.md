# 04: Switch it on and prove it

**What to build:** after merge, the backup resources are live, one real run has passed and left a copy in the bucket, and the role's limits are proven, not assumed. A follow-up PR records it. Spec → Rollout order steps 3–6; Testing Decisions → Acceptance, IAM is proven.

**Blocked by:** 03 (and the merge)

**Status:** done

**Label:** boilerplate · **Test seams:** none · **Risky:** yes, the first apply of IAM to prod

Keeper (or the agent, if asked):

- [x] Same day as the merge: `npm run deploy` from a clean `main` applies the backup resources (the app redeploys at the same code)
- [x] `gh workflow run` the backup job: it passes and exactly one object lands in the bucket
- [x] `aws iam simulate-principal-policy` on the role (your own credentials need `iam:SimulatePrincipalPolicy`), with the object ARN `arn:aws:s3:::fishtank-backups-107014414355/fishtank_prod/x.gz`, the bucket ARN for `ListBucket`, and the SSM ARNs. The allowed `PutObject` case passes `--context-entries ContextKeyName=s3:if-none-match,ContextKeyValues=*,ContextKeyType=string`; the denied case leaves it out. Results: `s3:GetObject`, `s3:ListBucket`, `s3:DeleteObject`, `ssm:GetParameter` on another parameter, and `s3:PutObject` without `s3:if-none-match` are each **denied**; `s3:PutObject` with `s3:if-none-match` and `ssm:GetParameter` on `MONGO_URL` are each **allowed**. Paste the results here
- [x] GitHub → Settings → Notifications → Actions email is on

Agent, follow-up PR:

- [x] `docs/status.md` Backups row (bucket, schedule, last verified run); `PLAN.md` Phase 2 ticks the nightly backup; ADR-0013 set to Accepted; these results in `## Comments`

## Comments

2026-12-05, agent with the keeper's AWS credentials:

- Deploy: `main` at `1b69ee9` was already live (Lambda image `fishtank-api:1b69ee9…`); `terraform plan` on `infra/prod` reported no changes, backup bucket exists.
- Runs: the scheduled job has passed every run since 2026-11-30 (latest run 47517112773, 32s), one object per run under `fishtank_prod/`. No run on 2026-12-02 — GitHub skipped or delayed that scheduled job; the next night ran normally.
- IAM simulation on `fishtank-backup`:

```
s3:GetObject     …/fishtank_prod/x.gz                       implicitDeny
s3:DeleteObject  …/fishtank_prod/x.gz                       implicitDeny
s3:PutObject     …/fishtank_prod/x.gz (no if-none-match)    implicitDeny
s3:PutObject     …/fishtank_prod/x.gz (if-none-match=*)     allowed
s3:ListBucket    arn:aws:s3:::fishtank-backups-107014414355 implicitDeny
ssm:GetParameter …/fishtank/prod/MONGO_URL                  allowed
ssm:GetParameter …/fishtank/prod/JWT_SECRET                 implicitDeny
```

- Keeper turned on Actions email notifications (failed workflows only).

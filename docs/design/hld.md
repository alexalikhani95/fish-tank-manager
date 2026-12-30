# High-level design — how it fits together

_Living document._ Components, boundaries, core flows, cross-cutting rules. Reconciled whenever a feature changes the shape. Internal detail (collections, routes, algorithms) is in `lld.md`; why and what is in `PRD.md`; decisions in `docs/adr/`.

## Components

```
 phone (PWA)                       AWS
┌──────────────┐    HTTPS     ┌────────────────────────────────────────────┐
│ React + Vite │ ───────────▶ │ CloudFront + S3 (static PWA bundle)        │
│ vite-plugin- │              │                                            │
│ pwa (SW,     │    /api/v1   │ CloudFront /api/* → Lambda (ADR-0004)      │
│ manifest)    │ ───────────▶ │  └─ api — AdonisJS (JWT middleware, REST)       │
│              │              │                                            │
│              │  presigned   │ S3 photos bucket (private)                 │
│              │ ───────────▶ │                                            │
└──────────────┘              └────────────────────────────────────────────┘
                                 MongoDB Atlas M0 (system of record)
                                        │ nightly dump (GitHub Actions, OIDC)
                                        ▼
                                 S3 backup bucket (30-day copies)
```

| Component           | Role                                                                                                                                | Talks to            |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ------------------- |
| **PWA** (`web/`)    | Mobile-first React app; installable via Add to Home Screen. The browser holds the httpOnly auth cookie. Converts units at the edge. | API, S3 (presigned) |
| **API** (`app/`)    | AdonisJS without Lucid (ADR-0003). Auth, ownership checks, all CRUD, presigned URL issuing.                                         | MongoDB, S3 (sign)  |
| **MongoDB** (Atlas) | The only database (ADR-0002) — users, tanks, water changes, water tests.                                                            | —                   |
| **S3 photos**       | One object per tank. Private; every read is a short-lived presigned GET.                                                            | —                   |

No worker, queue, cache, or email service in v1. Stack choices and reasons: `PLAN.md` → Tech Stack; reversals get an ADR.

## Boundaries

- **Exposes:** one REST API at `/api/v1/` (OpenAPI-documented). Nothing else is public.
- **Consumes:** S3 for photo bytes (the API never proxies them). Nothing inbound.
- **Frontend ↔ API:** same-origin HTTP with the httpOnly JWT cookie; bearer JWT remains available for native clients (ADR-0006). The API does not know what client is calling; this keeps the PWA → Capacitor → React Native path open without backend changes.
- **Service worker:** caches the public app shell only, so the installed PWA opens offline; `/api/*` always goes to the network and nothing private is stored or queued (`lld.md` → PWA shell).
- **Units:** the API stores and returns canonical units only (litres, °C). The client converts to and from the User's preferred unit. The one shared conversion module is the only place that knows 3.785 from 4.546.
- **Independent of `home-manager`:** same process, different stack in two places (ADR-0002, ADR-0003); separate repo, AWS resources, Atlas cluster, and Terraform state.

## Core flows

**Sign up → first tank**

1. `POST auth/register` (email + password) → the JWT arrives as an httpOnly cookie (ADR-0006). Same from `POST auth/login`.
2. `POST /tanks` with name and `volumeLitres` (client already converted) → Tank owned by the caller.
3. Every later request carries the cookie; every tank-scoped handler loads the Tank by `(id, userId)` and 404s if absent.

**Add a photo**

1. The client re-encodes the picked image to JPEG at max 1600px (`lld.md` → Photo pipeline), so only JPEG bytes ever reach S3.
2. `POST /tanks/:tankId/photo` `{ contentType, size }` → validated → `{ uploadUrl, key }` (presigned PUT, 5-minute TTL).
3. Client PUTs the bytes straight to S3.
4. `PUT /tanks/:tankId/photo` `{ key }` → API checks the key is this Tank's and `HEAD`s the object, swaps it in atomically, then deletes the previous object if any. Each upload has its own key, so a failed replacement never damages the current Photo.
5. Tank reads return `photoUrl` — a presigned GET lasting up to 1 hour, generated per response. The object key itself never leaves the API in a Tank.

**Log a water change**

1. `POST /tanks/:tankId/water-changes` `{ at, percent, note? }`.
2. Stored. Tank summary's `lastWaterChangeAt` is the max `at` for that tank — computed on read, never written to the Tank.

**Log a water test**

1. `POST /tanks/:tankId/water-tests` `{ at, readings: { nitrate: 20, ph: 7.2 }, note? }`.
2. Validator checks every key against `PARAMETERS` and every value is a finite number; unknown key → 400. Absent parameters stay absent.
3. `GET /tanks/:tankId/water-tests` returns the full log, newest date then creation order first. The client builds the Trend from this same list ([ADR-0014](../adr/0014-trends-from-water-test-list.md)); chart details live in `lld.md` → Trends.
4. Tank list and detail derive `lastWaterTestAt` from the log on read.

**Delete a tank**

One service call: delete its S3 object, then its WaterChanges and WaterTests, then the Tank, so a storage failure never costs the logs and a repeated delete finishes a partial one. Not transactional (Mongo M0 is a replica set so multi-document transactions are available, but a half-deleted tank's orphan documents are invisible — every read is scoped by `tankId` under a Tank that no longer exists — so a transaction buys nothing here).

## Cross-cutting

**Ownership.** Single-user: there is no tenant above the User. Every tank-owned document carries `userId` alongside `tankId`. A tank-scoped route loads the Tank by `(tankId, userId)` first; **a Tank that isn't the caller's returns 404, never 403** — the caller must not learn it exists. 403 is used only for closed sign-up (no roles). If sharing ever arrives, the tenant slots in between User and Tank (`PLAN.md` → Stretch).

**Auth.** One route middleware, no `@adonisjs/auth` guard (ADR-0009). HS256, 30-day expiry, secret from env. The token is delivered as an `httpOnly; Secure; SameSite=Lax` cookie and the middleware falls back to an `Authorization: Bearer` header for future native clients (ADR-0006). No sessions, refresh tokens, or token table — the API stays stateless. `POST auth/logout` clears the cookie; a `tokenVersion` claim checked against `User.tokenVersion` revokes every token a User holds. CSRF: `SameSite=Lax` plus a JSON-only API (ADR-0011), no CSRF token in v1.

**Validation.** Zod at every request boundary (ADR-0007). Sign-up closes by itself once a User exists (ADR-0010; `lld.md` → Auth hardening). `readings` keys and `volumeUnit`/`temperatureUnit` values are constrained in both the validator and the Mongoose schema.

**Derived, never stored.** Last water change, last test, litres replaced by a water change, trends, gallons, °F. Anything computable from the log is computed.

**Background work.** None in v1. Phase 3 reminders run as an EventBridge schedule invoking the API's Lambda, not a queue (ADR-0004).

**Observability (Phase 2).** Pino structured logs with request IDs; CloudWatch metrics; Sentry. Health: `GET /api/v1/health` → `{ status, database }`.

## Deployment

Two environments, **staging** and **prod**, fully separate Terraform roots sharing modules. **Build once, promote the artifact**: one workflow on push to `main` builds the API image tagged with the commit SHA, deploys staging automatically, waits for a manual approval (GitHub Environment `production`), deploys the _same image_ to prod, then tags a release. Rollback = redeploy the previous SHA. Both stay up: the API runs on Lambda, which costs nothing while idle (ADR-0004). Full sequence and the cost reasoning: `PLAN.md` → Deploy pipeline, Cost Management. **Until that pipeline exists** ([ADR-0012](../adr/0012-prod-first-laptop-deploy.md)): prod only, deployed from the laptop by `npm run deploy`. One CloudFront address serves the PWA from a private S3 bucket and sends `/api/*` uncached to the Lambda's function URL, so the auth cookie stays same-origin (ADR-0006). Steps and runbook: `lld.md` → Prod runbook. Present state of each environment: `docs/status.md`.

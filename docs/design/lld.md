# Low-level design — how it's built

_Living document._ Collections, routes, algorithms, and framework wiring. Updated by the ticket that changes them. Shape and flows: `hld.md`. Vocabulary: `CONTEXT.md`.

Sections describe the design, built or not; what exists is in `docs/status.md`.

## Data model — MongoDB

Mongoose schemas with `timestamps: true` (`createdAt`, `updatedAt`). `_id` is the default ObjectId. Every tank-owned collection carries both `tankId` and `userId`; reads always filter on both. No transactions in v1 (`hld.md` → Delete a tank).

**users**

| field           | type                           | notes                                   |
| --------------- | ------------------------------ | --------------------------------------- |
| email           | string, unique, lowercased     | login identity                          |
| passwordHash    | string                         | Adonis `hash` (scrypt default)          |
| volumeUnit      | enum `L` \| `usGal` \| `ukGal` | default `L`; display only               |
| temperatureUnit | enum `C` \| `F`                | default `C`; display only               |
| tokenVersion    | int, default 0                 | bumped to revoke every token (ADR-0006) |

**tanks**

| field        | type                                  | notes                                                                                                                                              |
| ------------ | ------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| userId       | ObjectId → users, indexed             | owner                                                                                                                                              |
| name         | string, required, trimmed, 1–80 chars |                                                                                                                                                    |
| volumeLitres | number > 0                            | canonical; client converts from the preferred unit                                                                                                 |
| brand        | string, trimmed, 0–80 chars           | default `''` (unset), also on read of older Tanks                                                                                                  |
| model        | string, trimmed, 0–80 chars           | as `brand`                                                                                                                                         |
| photoKey     | string, optional                      | S3 object key `tanks/<tankId>/<uuid>.jpg`, new for each upload; set only by the photo routes, never in a reply                                     |
| fish         | `[{ name, count }]`, 0–100 rows       | embedded, no `_id`; name trimmed, 1–80 chars; count a whole number 1–9999; whole array replaced on edit; default `[]`, also on read of older Tanks |
| plants       | `[{ name }]`, 0–100 rows              | as `fish`, without a count                                                                                                                         |

**water_changes**

| field   | type                    | notes                                                                                     |
| ------- | ----------------------- | ----------------------------------------------------------------------------------------- |
| tankId  | ObjectId → tanks        |                                                                                           |
| userId  | ObjectId → users        | denormalised for scoping                                                                  |
| at      | string `YYYY-MM-DD`     | a real day, not an instant; ≤ UTC today + 1 day; no lower bound; same-day entries allowed |
| percent | int 1–100               |                                                                                           |
| note    | string, optional        | kept exactly as sent; `''` and whitespace-only are valid, `null` is a 400                 |
| index   | `{ tankId: 1, at: -1 }` | newest first; last change                                                                 |

**water_tests**

| field    | type                     | notes                                                                      |
| -------- | ------------------------ | -------------------------------------------------------------------------- |
| tankId   | ObjectId → tanks         |                                                                            |
| userId   | ObjectId → users         | denormalised for scoping                                                   |
| at       | string `YYYY-MM-DD`      | ≤ UTC today + 1 day                                                        |
| readings | `Map<parameter, number>` | nonempty; keys ⊆ `PARAMETERS`; finite numbers ≥ 0; absent ≠ 0              |
| note     | string, optional         | kept exactly as sent, including empty and whitespace text; `null` is a 400 |
| index    | `{ tankId: 1, at: -1 }`  | newest first; last test                                                    |

Dates are stored as `YYYY-MM-DD` strings, not `Date`: the domain is day-granular, string sort is date sort, and it sidesteps every timezone bug a midnight `Date` invites.

The upper bound is **UTC today + 1 day**, not UTC today. The client sends the date its own clock shows and the API runs in UTC, so a keeper logging a change at 23:30 British Summer Time would otherwise send tomorrow's date and get a 400 on the one screen that has to be fast. One day of slack covers every zone ahead of UTC without sending a timezone on every write; the worst it permits is a personal log dated a day early.

**`PARAMETERS`** — a catalogue copied into `app/app/models/parameters.ts` and the PWA, with no shared package. Each copy holds the key, label, unit and display precision:

| key         | label       | unit | decimals |
| ----------- | ----------- | ---- | -------- |
| ammonia     | Ammonia     | ppm  | 2        |
| nitrite     | Nitrite     | ppm  | 2        |
| nitrate     | Nitrate     | ppm  | 0        |
| ph          | pH          | —    | 1        |
| gh          | GH          | °dH  | 0        |
| kh          | KH          | °dH  | 0        |
| temperature | Temperature | °C   | 1        |
| salinity    | Salinity    | SG   | 3        |

Adding a Parameter is one row in each copy. The form, validator, Mongoose key whitelist and chart read their catalogue. `temperature` is the only parameter with a display conversion (°C ↔ °F, per `User.temperatureUnit`).

## API

Base `/api/v1`. Authenticated by the JWT cookie — or a bearer header (ADR-0006) — on everything except `auth/*` and `health`; the `auth` middleware (ADR-0009) checks it. Error bodies use the validation envelope with `field: ''`: 401 `Unauthorized`, 403 `Sign-up is closed`, 409 `Email already registered`. All `tanks/:tankId/*` routes load the Tank by `(tankId, userId)` first — see Ownership in `hld.md`. Lists are small (one keeper's data) and return the full set, newest first; add cursor pagination only when a real tank has more than a few hundred entries.

| Method               | Route                             | Notes                                                                                                                                                                                                                                                                                     |
| -------------------- | --------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST                 | `auth/register`, `auth/login`     | `{ email, password }` → User; JWT set as an httpOnly cookie (ADR-0006). Register: 201, or 403 once any User exists (checked before the body); login: 200, same 401 for wrong password and unknown email                                                                                   |
| POST                 | `auth/logout`                     | 204; needs no auth, does not bump `tokenVersion`                                                                                                                                                                                                                                          |
| GET / PATCH          | `me`                              | PATCH: `volumeUnit`, `temperatureUnit`; strict (unknown key or empty body → 400)                                                                                                                                                                                                          |
| GET                  | `health`                          | `{ status, database }`; 503 if the Mongo connection drops after boot (boot itself waits for Mongo)                                                                                                                                                                                        |
| GET / POST           | `tanks`                           | GET returns dashboard summaries (see below)                                                                                                                                                                                                                                               |
| GET / PATCH / DELETE | `tanks/:tankId`                   | DELETE cascades; PATCH replaces a supplied `fish` / `plants` array whole: omitted keeps it, `[]` clears it. Unknown keys inside a row → 400, on POST too                                                                                                                                  |
| POST                 | `tanks/:tankId/photo`             | `{ contentType, size }` → 200 `{ uploadUrl, key }`; `image/jpeg` only, `size` a whole number 1–10,485,760. See Photo storage                                                                                                                                                              |
| PUT / DELETE         | `tanks/:tankId/photo`             | PUT `{ key }` confirms an upload → 200 `{ photoUrl }`; 400 for a key not of this Tank, 422 if the object is not there. DELETE → 204, also when there is no Photo                                                                                                                          |
| GET / POST           | `tanks/:tankId/water-changes`     | POST `{ at, percent, note? }` → 201 with the created entry; unknown keys (including forged `tankId`/`userId`) stripped. GET → 200 full array, `at` then `_id` descending; `[]` when empty                                                                                                 |
| PATCH / DELETE       | `tanks/:tankId/water-changes/:id` | PATCH nonempty subset `{ at?, percent?, note? }` → 200 updated entry; omitted fields retained, empty note clears. Unknown fields stripped; empty/unknown-only patch → 400. DELETE → 204, absent → 404. Both filter atomically by entry, Tank and User; preserve `_id` and creation order. |
| GET / POST           | `tanks/:tankId/water-tests`       | POST `{ at, readings, note? }` → 201 with created entry, `readings` a JSON object; unknown Reading keys → 400 naming the key, forged owner fields stripped. GET → 200 full array, `at` then `_id` descending; `[]` when empty                                                             |
| PATCH / DELETE       | `tanks/:tankId/water-tests/:id`   | Same contract as WaterChange entries, for `{ at?, readings?, note? }`. A supplied `readings` replaces the whole map under the create rules (at least one known Reading), so an omitted Reading is removed                                                                                 |

Trend source and the removal of the separately planned endpoint/query key: [ADR-0014](../adr/0014-trends-from-water-test-list.md).

**Tank summary** (`GET tanks` and `GET tanks/:tankId`): the Tank's own fields plus `photoUrl` (presigned GET or null), `lastWaterChangeAt`, `lastWaterTestAt` — each nullable, derived on read and never stored on the Tank. `lastWaterChangeAt` and `lastWaterTestAt` are the max `at` in their respective logs: for the list, one `$group` aggregation over each of the User's `water_changes` and `water_tests`; for detail, one `findOne` per log sorted by `at: -1`. List order is unchanged (`createdAt`, `_id` descending). POST/PATCH responses return the plain Tank, without these three. The Tank schema's `toJSON` strips `photoKey` from every reply.

Status codes: 200/201 success, 204 delete or logout, 400 validation, 401 no/invalid token, 403 sign-up closed, **404 for any Tank that isn't the caller's**, 409 duplicate email on register (only a first-sign-up race), 422 a confirmed Photo upload that never arrived, 503 photo routes with no bucket configured. In production a 500 says only `Internal server error`; the original is logged. Auth runs first on `tanks/:tankId/*`: no token is a 401 whatever the id; only then is a malformed, missing or foreign id a 404.

## Algorithms

**Unit conversion.** One module, pure functions, unit-tested against known values:

```
L_PER_US_GAL = 3.785411784
L_PER_UK_GAL = 4.54609
toLitres(value, unit)   / fromLitres(litres, unit)
toCelsius(value, unit)  / fromCelsius(c, unit)      # F = C × 9/5 + 32
```

The API never calls these. The client calls `to*` before submit and `from*` on display; display rounds (litres 0 dp, gallons 0 dp, °F 1 dp). The amount a WaterChange replaced is finer (`formatAmount`): round to 1 dp; below 10 show that decimal, otherwise a whole number, and a real amount that rounds to 0.0 shows “less than 0.1”. Volume conversion lives in `web/src/volume.ts` (`toLitres`, `fromLitres`, `formatVolume`, and `volumeText` for prefilling a form at up to 12 significant digits, since the format functions round) until a second consumer needs a shared package; temperature conversion lives beside it in `web/src/temperature.ts` (`toCelsius`, `fromCelsius`, `formatTemperature`). Both Celsius and Fahrenheit display to 1 decimal place, except the WaterTest delete confirmation, which shows unrounded Readings to tell close entries apart; conversion never rounds stored Readings.

**Auth hardening.** Three rules, no rate limiter:

- Sign-up closes automatically: `POST auth/register` returns 403 once any User exists, with no env flag (ADR-0010). Two first sign-ups racing on an empty database could both succeed; accepted.
- Password 12–256 characters, checked in the Zod schema and counted exactly as sent (the JSON body parser does not trim, ADR-0011). Length only: no forced symbols or capitals, per current guidance.
- `node ace user:set-password <email>` for recovery, because `PRD.md` puts password reset out of v1 — without it a forgotten password means editing the database by hand. Lives in `app/commands/`: normalise the email (same rule as the API) → look up the User → hidden `New password` and `Confirm password` prompts → mismatch or outside 12–256 → one `updateOne` with `$set` the new hash and `$inc` `tokenVersion` (signs out every device). Every refusal exits 1 and changes nothing. It boots the whole app, so it needs the full env wherever it runs.

No rate limit on `auth/login` in v1. Lambda runs several containers, so an in-memory counter throttles per container rather than globally; a real limit means a Mongo write on every attempt, to guard the one password that can exist once registration is closed. Revisit if the app ever serves more than one keeper.

**Readings validation.** `readings` is an object; every key must be in `PARAMETERS`; every value a finite number ≥ 0 (pH and salinity too — no negative readings exist); at least one key present. Unknown key → 400 naming the key. Enforced in the Zod schema; the Mongoose schema repeats the key whitelist.

**Ownership check.** Route middleware (`app/middleware/tank_middleware.ts`) on the `tanks/:tankId` group, after `auth`: a non-ObjectId id → 404; `Tank.findOne({ _id: tankId, userId: ctx.userId })` → null → 404 → else `ctx.tank`. Handlers read `ctx.tank`, never re-query by id alone. Child collections are then queried with `{ tankId: ctx.tank.id, userId }` — the second filter is belt-and-braces, cheap because of the index. Entry mutations also filter on `_id`; malformed entry IDs return 404. Entry PATCH checks existence with the same ownership filter before validating its payload, so missing and foreign entries return 404 even with an invalid body. The atomic write repeats the full filter and returns 404 if the entry disappears meanwhile.

**Photo storage.** `app/services/photo_service.ts` signs URLs and calls S3; `photos_controller.ts` keeps the rules:

- The upload URL lasts 5 minutes and signs `content-length` and `content-type`, so S3 refuses any other size or type. The client is created with `requestChecksumCalculation: 'WHEN_REQUIRED'`: the SDK's default would sign the checksum of an empty body and every real upload would fail.
- Confirming checks the key's shape against this Tank; a key that is already the Tank's answers at once. Otherwise it `HEAD`s the object, then swaps it in with one atomic update that returns the previous key. Only a different previous key is deleted. If the Tank vanished meanwhile, the new object is deleted and the answer is 404.
- The API has no list permission, so S3 answers 403 for a missing key. A `HEAD` 403 or 404 is a 422 that changes nothing; a 403 is also logged, because a broken permission looks the same.
- Removing clears `photoKey` first, then deletes the object. A failed delete of an object no Tank points at is logged and never fails the request; it leaves a private, unreachable object, as does an upload never confirmed.
- `photoUrl` is a presigned GET for up to one hour, less if the Lambda role's credentials expire first.

**Cascade delete.** `DeleteObject` on `photoKey` if set (with no bucket configured, skipped and logged), then `deleteMany` on `water_changes` and `water_tests` by `{ tankId, userId }`, then `findOneAndDelete` the Tank, deleting the object of a Photo confirmed meanwhile (a failure there is logged, still 204). The Photo goes first so a storage failure never costs the logs; the Tank goes last so a failure leaves a Tank missing some of its logs, not orphans with no Tank. A failing step throws (500) and stops the sequence; deleting again finishes it. The success status stays 204.

**Date bound.** `water_change_validator.ts` checks exact `YYYY-MM-DD` (regex), a real day (round-trips through a UTC `Date`, so `2023-02-29` and month 13 fail) and `at ≤ UTC today + 1` by string comparison, stopping at the first failure so each field reports one error. "Today" comes from `app/services/clock.ts` (`clock.now()`), the seam tests replace to fix the clock without touching the global `Date` that JWT expiry reads.

## Framework wiring

- AdonisJS 7 `api` starter with Lucid, session, shield and `@adonisjs/auth` removed (ADR-0008, ADR-0009). Passwords use the core `hash` provider (scrypt).
- Mongoose registered as an Adonis provider (`providers/mongo_provider.ts`): one connection opened at boot from `MONGO_URL`, closed on shutdown; models under `app/models/` as Mongoose schemas.
- Auth is one route middleware, `app/middleware/auth_middleware.ts` (ADR-0009), not a guard: reads the `token` cookie, else the `Authorization: Bearer` header (ADR-0006) — only one is tried — verifies HS256 with `jose`, loads the User and rejects if the JWT's `tokenVersion` no longer matches the User's. Sets `ctx.user` and `ctx.userId`. Token and cookie helpers, `UNAUTHORIZED_BODY` and the cookie attributes (explicit, host-only, `secure` in every environment, raw JWT value) live in `app/services/auth_token.ts`.
- Validators under `app/validators/` as Zod schemas, one per request shape (ADR-0007); a `ZodError` becomes a 400 in `app/exceptions/handler.ts`; `readings` validator imports `PARAMETERS`.
- Tank-ownership middleware under `app/middleware/tank_middleware.ts` (named `tank`), registered after `auth` on the `tanks/:tankId` route group (`GET`/`PATCH`/`DELETE tanks/:tankId`, `photo`, `water-changes` and `water-tests`); handlers read `ctx.tank`. It rejects a non-ObjectId `:tankId` with 404 itself, rather than a route matcher — a matcher would 404 before `auth` and so hide the 401. `GET`/`POST tanks` filter on `userId` themselves.
- S3 via `@aws-sdk/client-s3` + `@aws-sdk/s3-request-presigner` in `app/services/photo_service.ts` (rules: Photo storage, above). Bucket, region and credentials come from the environment.
- Runs on Lambda via Lambda Web Adapter (ADR-0004): the same Docker image as local, adapter copied into `/opt/extensions/`, readiness check on `/api/v1/health`. The Mongo connection opened at boot is reused across warm invocations.
- Body parsing is JSON only (`config/bodyparser.ts`): no form or multipart parser, which makes true the JSON-only half of ADR-0006's CSRF defence (ADR-0011). Strings reach each Zod schema exactly as sent — untrimmed, and `''` not turned into `null` — so each schema trims and rejects empties itself (ADR-0011). An empty WaterChange or WaterTest note is valid; a `null` one is not.
- Commands under `app/commands/`, found automatically by ace and imported from tests through the `#commands/*` alias. Shared test helpers (cookie helpers, token signing, the expected 401 body) in `app/tests/helpers/auth.ts`.
- Env validated at boot in `start/env.ts` (`MONGO_URL`, `APP_KEY`, `JWT_SECRET` — at least 32 characters, boot refuses without it — and `PHOTOS_BUCKET`, required in production only). The AWS SDK reads `AWS_REGION` and credentials itself; setting `PHOTOS_BUCKET` locally needs both.
- Tests: Japa. Unit for conversion and readings validation; functional (HTTP) against the MongoDB supplied by `MONGO_URL`, with test collections cleared by suite hooks. CI supplies an isolated MongoDB service and `fishtank_test`; local runs must also supply an isolated test database. Testcontainers adoption is planned in `PLAN.md`. S3 is `app/tests/helpers/s3_stand_in.ts`, an in-memory server on `127.0.0.1:4180` that checks presigned URLs with real SigV4 and answers like the prod bucket (403 for a missing key, the same CORS rule). `bin/test.ts` overwrites the AWS environment with its dummy values before anything reads it, so tests can never use the developer's credentials. Playwright runs the same module as its own process, with the same dummy environment for its API. Both use port 4180, so the API and browser suites cannot run at the same time.
- `web/`: Vite + React + TypeScript, `vite-plugin-pwa`, Tailwind v4 via `@tailwindcss/vite` (CSS-first config, no `tailwind.config.js`), shadcn/ui components as editable source under `web/src/components/ui/` (ADR-0005), `react-router` for the screens below, TanStack Query for server state, Recharts for trends, the shared conversion module and `PARAMETERS` imported (or copied until a shared package exists).

**Styling (`web/src/styles.css`).** The palette is Tailwind theme tokens named as in the approved design: `deep-blue`, `pale-blue`, `ink`, `slate`, `pebble`, `mist`, `water`, `white`, `red`, and five steps per coloured Parameter (`ammonia-1` to `ph-5`, low to high). Tailwind's own palette is removed, so a class such as `bg-gray-100` produces nothing. Reading colours are `@theme static`, because they are picked at run time (`var(--color-nitrate-3)`) and Tailwind would otherwise drop them. A class name built at run time is never generated. Gabarito (`font-heading`, the default for `h1`–`h3`) and Figtree (`font-sans`, the default) are npm variable fonts, declared here with their Latin files only. `Button` has four variants: `primary`, `secondary`, `destructive` (confirms a deletion) and `delete` (opens its confirmation). Icons come from `lucide-react`. `TankScene` is the drawn tank: decorative, sized by `className`, and the only component with colours of its own.

**Screens (`web/`)** — `react-router`; everything but `/login` and `/signup` sits behind a wrapper that redirects to `/login` when `GET me` returns 401 — the token is an httpOnly cookie, so the client cannot read auth state directly (ADR-0006):

| Path                                | Screen                                                        |
| ----------------------------------- | ------------------------------------------------------------- |
| `/login`, `/signup`                 | sign in / sign up                                             |
| `/`                                 | dashboard — tank summaries                                    |
| `/tanks/new`, `/tanks/:tankId/edit` | tank create / edit (name, volume, brand, model, fish, plants) |
| `/tanks/:tankId`                    | tank — Photo, details, trend chart, History                   |
| `/tanks/:tankId/water-change`       | log a water change (`?id=` to edit)                           |
| `/tanks/:tankId/water-test`         | log a water test (`?id=` edits one)                           |
| `/settings`                         | volume unit, temperature unit, User email, sign out           |

Deep links matter: the installed PWA reopens on the last screen, and a tank is shareable as a URL to yourself.

**Server state (`web/`)** — TanStack Query over a thin `fetch` wrapper (`web/src/session.ts`) that sends `credentials: 'include'` (the JWT cookie, ADR-0006), throws on non-2xx, and cancels/clears private queries on a protected-request 401. `GET me` uses `['me']` to resolve the current User before private screens render; a null User redirects to `/login`. Login 401 stays on the form. Network/server failures show unavailable/retry, never invalid credentials. That screen appears only until `me` has first resolved; a later failed recheck keeps the current screen, so an open form keeps its typed values. Confirmed login/logout cancels private queries and replaces the User. Returning to the app always rechecks `me`, however fresh it is, because another tab may have signed in as someone else. A recheck that returns a different User drops the private queries too, and the screens start afresh; failed logout retains the User with unconfirmed feedback. Every request checks its login generation so even a late response that ignores abort cannot affect another login. Query functions must pass their `signal` to `session.request`. Passwords stay only in form memory and clear after a submission; neither credentials nor query data are persisted. Dev runs the API behind a Vite proxy so the cookie stays same-origin. Query owns caching and refetching; the wrapper owns transport and auth.

| Key                                  | Source                               |
| ------------------------------------ | ------------------------------------ |
| `['me']`                             | `GET me` — current User or null      |
| `['tanks']`                          | `GET tanks` — dashboard summaries    |
| `['tanks', tankId]`                  | `GET tanks/:tankId`                  |
| `['tanks', tankId, 'water-changes']` | `GET …/water-changes`                |
| `['tanks', tankId, 'water-tests']`   | `GET …/water-tests`                  |
| `['tanks', tankId, 'photo-upload']`  | none: client-only, see Photo screens |
| `['tank-draft', tankId]`             | none: client-only, see Tank form     |

**Shared layout.** `main.tsx` draws one centred column, 36rem at most (`max-w-xl`) and 60rem on the Dashboard, with the offline message above the screen. There is no header, footer or menu. The Dashboard's heading has a Settings icon link; every other signed-in screen has `BackLink`, which `Title` draws beside the heading, `Loading` beside its message and `TankPhoto` on the Tank banner. It goes to a fixed parent, not through browser history: a Tank's forms go to that Tank ("Back to Tank"), everything else to the Dashboard ("Back to Dashboard"). When the Tank's cached query has ended in a 404, its forms go to the Dashboard too. `BottomBar` holds a screen's main buttons (Save and Cancel on the Tank and log forms, where Save reaches its form through the `form` attribute; the two log links on the Tank screen). It is the last child of a `flex flex-1 flex-col` section: sticky in the column, at the bottom of the screen when the content is short, and after the content when it is long. `styles.css` gives controls a bottom scroll margin on screens with a bar, so focusing one scrolls it clear. `viewport-fit=cover` lets the bar and the column's `gutter` padding clear the home indicator and the notch.

**After a save (`show-tank.ts`).** Browser Back never returns to the form just saved. Every link from a Tank to one of its forms carries `fromTank` in its route state, which the browser keeps with that history entry, also through a reload. `useShowTank` ends every save:

- **Opened from its Tank:** it goes back one entry, to that Tank, and replaces that entry with the same Tank plus the "saved" message in the route state. Replacing the form would list the Tank twice. It then scrolls to the top, because the browser restores the place the User left, which can be past the message.
- **Opened any other way** (Dashboard card, Add Tank, its URL): the Tank replaces the form.
- **Left while saving:** nothing moves, and no message shows.

A new link from a Tank to a form must pass `fromTank`. Deleting a Tank replaces its edit form with the Dashboard; the Tank below it in the history then says "Tank not found". A form left without saving, by its back link or Cancel, stays in the history.

**Tank screens.** The authenticated routes read the current User from the outlet context, with `volumeUnit` for labels and display. Dashboard (`['tanks']`) and Tank detail (`['tanks', tankId]`) each show distinct loading, unavailable/retry and empty states; a 404 from `GET tanks/:tankId` (missing, foreign or malformed id) shows "Tank not found", while network/5xx show unavailable/retry and a 401 goes through the session wrapper's redirect. The detail screen is keyed by `tankId`, so switching Tanks never shows another Tank's data. Loaded detail stays visible through a failed refetch, except a 404: the Tank was deleted, so it shows "Tank not found". A Dashboard card is one link to the Tank (Photo or drawn tank, name, Volume, and "Last water change" and "Last water test" with their dates, or "None yet") above two log links, shown as "Water change" and "Water test" and named for their Tank. Cards fill a grid of columns at least 18rem wide, so they stack on a phone. Add Tank follows the cards, and is offered while the list is loading, unavailable or empty too. Detail shows, top to bottom: the Photo banner (Photo screens, below), messages, the name, Volume and last water change with brand and model when set, the latest water test, Fish (“Neon tetra × 6”) and Plants when set, the Trend, the History, and the bottom bar with Log water change and Log water test. Edit Tank is an icon link on the banner. Both screens use `formatDayAgo`: the day plus “today”, “yesterday” or “N days ago”, counted in calendar days on the User's own clock; a future day (the API's one-day slack) shows the date alone.

**Tank form.** `TankForm` serves `/tanks/new` and `/tanks/:tankId/edit`. It takes a trimmed 1–80 character name, a positive finite Volume converted with `toLitres` at full precision, and an optional brand and model of up to 80 characters (`''` clears). While open, it keeps the volume unit and the Tank values it opened with. Volume and brand share a line. Creating POSTs every field once; success seeds `['tanks', id]` and opens the new Tank. Editing opens only from a Tank fetched since the screen mounted, and follows the WaterChange edit rules below: changed fields only, every field after an unconfirmed save, a synchronous double-click guard, typed values kept. Text is compared trimmed. A Volume counts as changed only when its number differs from the one first shown; otherwise every save, including one that sends every field, carries the original stored litres. A confirmed edit refetches through `refreshTankLogs` and never seeds the cache from the PATCH reply, which lacks the derived dates. An unconfirmed save refreshes the same caches (`['tanks']` alone when creating) before offering the link to check.

What is typed is a draft (`tank-draft.ts`), one for Add Tank and one per Tank, in the query cache under `['tank-draft', tankId]` (`null` when adding). It holds every field and row as typed, the Tank values it started from, whether an earlier save was unconfirmed, and the save in progress; not field errors. Every change writes it, unless the form then matches what it started from and no save was unconfirmed, which removes it. The form shows its own copy, so nothing observes the entry. A reload loses it.

- **Restoring:** Edit Tank still fetches first, then puts the draft over the values it started from. A 404 on opening drops it. A Volume whose text was changed keeps its unit; an untouched one is shown in the unit now chosen in Settings and still counts as unchanged. An unconfirmed save shows its message again.
- **Dropping:** on a confirmed save, Cancel (on both forms, hidden while saving), a confirmed Tank deletion (by the Dashboard, with the Tank's queries), and sign-out or a 401, which empty the cache. Nothing is written once `['me']` is empty.
- **Saving:** `saveTank` runs outside the screen and keeps its promise in the draft, so a form opened again meanwhile shows "Saving…" and follows the same save. It records the outcome in the draft only if the draft still holds that promise, so a save that outlives its User or its Tank changes nothing. Only an open form navigates or shows a rejection.

Fish and Plants are rows (`TankRows`) with their own Add and Remove buttons. A completely blank row is ignored; a half-filled one is an error on its empty control. The two lists are compared by content, and a changed one is sent whole. The API names a bad row by its position in the sent array, so each save remembers the row keys it sent, and the error follows its row even when blank rows were skipped or rows are removed afterwards. Adding focuses the new row's name; removing focuses the Remove button of the row that took its place, else of the last row, else the Add button. Add is disabled at 100 rows.

A Fish count is typed or stepped by the minus and plus beside it, named `Decrease Fish N: <name>` and `Increase Fish N: <name>`. `wholeCount` (`tank-rows.ts`) is the one reading of a typed count, for the buttons and validation: plus on an empty or invalid count gives 1 and is off at 9999; minus is off unless the count is above 1. A button at its limit is `aria-disabled` rather than `disabled`, so the press that reaches the limit keeps the focus; both are `disabled` while saving.

**Delete a Tank.** The edit screen's Delete Tank opens `DeleteDialog`, the modal that `DeleteLogEntry` also wraps (behaviour below), naming the Tank and what goes with it. A confirmed delete or a 404 replaces the form with the Dashboard, with `{ removedTank: { id, message } }` in the route state. The Dashboard shows the message, hides that Tank from its cached list, removes the `['tanks', id]` queries and refreshes `['tanks']` exactly. It does this itself because a mounted Tank screen would refetch a removed query. Any other failure refreshes the Tank and Dashboard, keeps the dialog open and says that the Tank, or some of its logs and Photo, may already be gone.

**Settings.** `/settings` edits `volumeUnit` and `temperatureUnit`, each a native radio group styled as segments, with `PATCH me`, sending both. A confirmed reply replaces the cached `['me']` (after cancelling any recheck in flight), so every screen follows without a reload; stored litres and °C never change. Save is disabled when unchanged, offline or pending, behind the same double-click guard as the logs. A failed or unconfirmed save keeps the choice and says which it was. After an unconfirmed one, `['me']` is refetched and Save stays enabled for any choice, because the cached units may not be the stored ones. Below the units, the screen shows the User's email, Sign out (disabled offline) and, when it fails, that sign-out was not confirmed.

**Latest water test.** `LatestWaterTest` shows the first WaterTest in the log: its date and only the Readings it has. Ammonia, nitrite, nitrate and pH are tiles with their Reading colour; the tiles show no unit, which is only read out. The other Parameters are text with their unit. A loaded, empty log says "No water tests yet."; while the log is loading or unavailable the section is left out, and the History says why.

**History.** `TankHistory` shows a Tank's WaterChanges and WaterTests in one list, below the Trend. `mergeHistory` (`web/src/history.ts`) merges the two existing queries on the client: newest date first, then by `_id`, newest first, which is each log's own order. A WaterChange row shows `N% replaced`, the date, the amount and the note; a WaterTest row shows the date, its Readings and the note. Notes are shown as text. Each row's More button is a disclosure, closed at first, that reveals the row's Edit link and Delete button; all three are named by the entry's type, date, details and note (More leaves out the type). Each log has its own loading and unavailable/retry message above the other log's entries. The empty message appears only when both have loaded with nothing in them. After a deletion its message shows at the top of the History.

`readingStep` (`web/src/reading.ts`) gives a canonical value its colour step, 1 to 5, or none for GH, KH, temperature and salinity. A value on a boundary belongs to the lower step. The colour says nothing about safety and always sits beside the number.

| Parameter        | Up to step 1 | Up to step 2 | Up to step 3 | Up to step 4 | Above  |
| ---------------- | ------------ | ------------ | ------------ | ------------ | ------ |
| Ammonia, nitrite | 0.125        | 0.375        | 0.75         | 1.5          | step 5 |
| Nitrate          | 5            | 15           | 30           | 60           | step 5 |
| pH               | 6.4          | 6.8          | 7.2          | 7.6          | step 5 |

**WaterChange screens.** Detail reads `['tanks', tankId, 'water-changes']` through `waterChangesQuery` and shows it in the History (above). The amount is derived from the Tank's current Volume in the User's unit, never stored, so changing the Volume changes past amounts. `/tanks/:tankId/water-change` loads the Tank (404 → "Tank not found", even over an open form; any other failed refetch keeps the form) and uses `?id=` to edit an entry resolved from its Tank-scoped log. The route is keyed by Tank and entry ID. `EditLogEntry`, shared with WaterTests, always refetches the log on opening and prefills only from a fetch that succeeded after the screen mounted, never from cached values: it shows loading until then and offers retry if the fetch fails, so it does not open offline. Once open, the form keeps its values through later failed refetches and going offline. Edit only explains that an entry is unavailable after a successful load omits it. The form opens with a picture of the Tank (`TankImage`, else `TankScene`), covered in White from the top by the typed percentage. The percentage and the amount, calculated as in the History, sit on a White strip above the tank's outline, which encloses only the picture; while the field is empty or invalid the picture is uncovered and the strip is blank, unpainted and the same height. Quick picks (10, 20, 30, 50%) under the percentage field fill it, and the one equal to its value has `aria-pressed`. The shared form defaults new entries to local calendar today (`localToday`) and prefills edits with the original date, percentage and note. It takes a whole-number 1–100 percentage and a note exactly as typed; create omits an empty note, while edit sends `''` to clear it. Edit PATCHes only changed fields and an unchanged edit cannot submit, until a save is unconfirmed: the first values may then no longer match the server, so every later save from that form sends all three fields. A 400 is a confirmed rejection and does not count. Cancel returns to Tank detail without writing and is hidden while a save is pending. The API enforces the date upper bound and its validation errors appear on the fields. Days display through `formatDay` in UTC.

Save POSTs or PATCHes once and stays disabled while pending or offline; a synchronous guard, also used in `DeleteLogEntry`, stops a double-click sending a second request before the pending state renders. Values remain in memory on failure and reconnecting replays nothing. Confirmed mutations refetch Tank history, detail and Dashboard through `refreshTankLogs` before showing the Tank with "Water change saved." (After a save, above). An unconfirmed outcome also refreshes those caches before linking to the log; validation errors preserve fields without refresh. A mutation 404 refreshes history and explains that the entry is unavailable. Per-entry deletion uses shared `DeleteLogEntry`, a native modal dialog with a contextual date, percentage (plus amount for a WaterChange) and note, initial focus on Cancel, focus trapping and Escape cancellation. Every dismissal goes through the dialog’s own `close()`, which returns focus to the row’s Delete button. Cancel sends no request; pending disables both buttons and Escape (a repeated Escape, which browsers do not let a page prevent, reopens the modal). Focus moves to the completion message, because the deleted row is gone. Confirming DELETE is disabled offline, never retries automatically, and refreshes history and both summaries before displaying completion. A lost deletion response retains the confirmation with an announced unknown-outcome message and a way to check the refreshed log; a 404 closes it and explains that the entry is unavailable. Screens live under `web/src/screens/`, reusable controls under `web/src/components/`.

**WaterTest screens.** Dashboard cards show `lastWaterTestAt`, Tank detail shows the latest water test (above), and both link to the form. `/tanks/:tankId/water-test` loads the Tank first and reuses the missing/unavailable Tank feedback, remounting on Tank or entry switches. `?id=` edits an entry, opened by the same `EditLogEntry` as WaterChanges. The form defaults to local today, renders each Parameter from `web/src/parameters.ts` as one row (name, decimal input with its unit, error below; the unit is also in the accessible name), omits blank Readings and preserves zero. Ammonia, nitrite, nitrate and pH also show their five Reading colours, hidden from assistive technology, with the step `readingStep` gives the typed value outlined; an empty or invalid value outlines none. A Reading is required; each entered value must be finite and at least zero in canonical units. Temperature uses the User's `temperatureUnit`, with a minimum of 0 °C or 32 °F and an error in that unit; only submission converts to Celsius. The form keeps the unit it opened with, so a preference change cannot relabel its numbers. Notes are sent exactly as typed and omitted when empty on create. API date and Reading errors are shown on their fields. Save sends one POST or PATCH with no retry, behind the same synchronous double-click guard, disables inputs while pending and saving while offline, and retains all values on errors. An unconfirmed outcome invalidates/refetches the Tank prefix (including its WaterTest history) and the exact Dashboard key before focusing feedback asking the User to check the log before retrying, so a recently cached log cannot hide a committed write whose response was lost. Validation failures (400) skip that refresh. Confirmed saves refresh the same queries, then prefetch history in case the Dashboard entry point has never loaded it, before returning to Tank detail with “Water test saved.” A history read failure remains independent of a confirmed write.

Editing a WaterTest follows the WaterChange edit rules above (changed fields only, every field after an unconfirmed save, Cancel, missing entries). Prefilled Readings show the stored number at full precision, with Fahrenheit rounded to 12 significant digits to hide floating-point noise. A Reading counts as changed only when its number differs from the one first shown. Because a PATCH replaces the whole map, every unchanged Reading carries its original stored number; only an edited temperature is converted. Clearing an input removes that Reading, and zero stays a Reading.

The Tank's WaterTest log reads `['tanks', tankId, 'water-tests']` through `waterTestsQuery`, and shows it in the History (above), with only the present Readings, at each Parameter's display precision. `DeleteLogEntry` shows the same details with unrounded Readings, because same-day entries can round to the same text. Temperature converts from canonical Celsius into the User's unit. Keying detail and form by Tank ID and including Tank ID in the log query prevents history and form values from crossing Tanks.

**Trends.** `WaterTestTrend` sits above the History and reads the same `waterTestsQuery`; they and the latest water test share one cached read. Recharts draws a responsive line and a visible point per Reading, including a single Reading; empty/loading/unavailable logs have no chart. A native Parameter picker (`.picker` in `styles.css`; its open list is styled where the browser supports `appearance: base-select`, and is the system menu elsewhere) lists only keys present anywhere in the active Tank's log, in `PARAMETERS` order. It defaults to the first key in the newest WaterTest, retains a valid selection (default or explicitly chosen) during query refresh and deletions, and falls back to the newest WaterTest's first key when the selected Parameter disappears. An explicit pick is also remembered in memory for that Tank, so it is still selected after leaving Tank detail, for example to save or cancel an edit; opening another Tank or reloading forgets it. The chart reverses a copy of the newest-first list and filters for the selected Parameter, leaving log/cache order intact. Its time axis runs from the first to the last Reading, with ticks only on days that have one. Same-day Readings share a position and keep creation order; the tooltip lists them all, which Recharts’ own content would not. Points take the Reading’s colour, or Deep blue for uncoloured Parameters, with an Ink outline. Dashed lines mark the days with WaterChanges from the first to the last Reading shown, inclusive, read from `waterChangesQuery`, and a line of text explains them when there are any; while that log is loading or unavailable the Trend has no marks. Nothing in the chart animates. Values convert temperature through `fromCelsius`, then axes, tooltips and accessible point labels use the Parameter's precision and display unit. The unit appears above the chart; each point is labelled with its full date and value. No extra fetch or private persistence is added; [ADR-0014](../adr/0014-trends-from-water-test-list.md) records the boundary.

Mutations invalidate the narrowest prefix that covers what changed: logging, editing or deleting a WaterChange or WaterTest invalidates `['tanks', tankId]` (detail and its log) and `['tanks']` exactly (both last-log dates are derived on read), refetching even inactive queries before showing them. Refetch-on-focus is left on — a phone that sleeps mid-log comes back current.

Offline is out of v1 (`PRD.md` → Not in v1): `vite-plugin-pwa` precaches the shell so the app opens without a connection, but writes are not queued — the log forms disable themselves and show a "no connection" banner instead of accepting an entry that would be lost.

**PWA shell (`web/vite.config.ts`).** `vite-plugin-pwa` in `generateSW` mode writes `manifest.webmanifest` (name, `standalone`, theme and background colours from `web/theme.ts`, which repeats Deep blue and Water from `styles.css`, 192/512 icons plus a separate maskable 512 entry) and `sw.js`. The worker precaches only the built shell — `index.html`, the hashed JS/CSS and fonts (`globPatterns` names `woff2`, which the default leaves out), `registerSW.js`, the manifest and the icons — and has no runtime caching, so API responses, cookies and writes always go to the network and nothing private is stored. Navigations fall back to the precached `index.html` except `/api`, `/api/*` and `/api?…` (`navigateFallbackDenylist`), so an API URL opened in the browser gets the API's own status and JSON, and an unreachable API is a failed request, never a 200 page. Built preview does the same on the server side: its `/api` proxy runs before the SPA fallback. `registerType: 'prompt'`: a new worker waits until the User taps Update, or until every window of the app is closed. `UpdatePrompt` (`web/src/components/update-prompt.tsx`) shows "New version ready" on the Dashboard and Tank detail only, and not while a Tank draft or an unsaved Photo is in memory, so an update never loses an entry. Update activates the waiting worker and reloads that window alone. Returning to the app from the background also checks for a new version, since no page load does it there. A cold offline start opens the shell and, without a reachable `GET me`, shows "Unable to connect" with a retry rather than the sign-in form. The logo is `web/src/logo.svg`, also shown on the sign-in page. `web/scripts/icons.mjs` renders it with Playwright's Chromium into the PNG icons in `web/public/`; rerun it after changing the logo. The maskable icon draws the tank smaller, inside the safe circle. `web/public/favicon.svg` is a simpler drawing for the browser tab, edited by hand.

### Local frontend auth and browser checks

Use Node 24 and `npm ci` from the root. Root commands are listed in [AGENTS.md](../../AGENTS.md#commands). Start MongoDB and the API with the API's local `.env`; run `npm run dev:web` and open `http://localhost:5173`. Vite forwards `/api` to `http://127.0.0.1:3333`; `API_PROXY_TARGET` overrides that target for development or built preview. Keep the browser-facing hostname `localhost` for Chromium's Secure-cookie loopback behavior. This desktop exception does not provide trusted phone access.

For the built frontend, run `npm run build:web` then `npm run preview --workspace web` (`http://localhost:4173`). Both dev and preview proxy API requests before SPA fallback. Preview has a strict port to avoid silently testing another origin. The service worker only exists in the build, so PWA behaviour is checked against preview, never `dev:web`.

Install Chromium once with `npx playwright install chromium` (CI adds `--with-deps`). `npm run test:browser` requires MongoDB and an existing frontend build, starts/stops its own API on port 3334, the S3 stand-in on 4180 (Framework wiring, above), preview on 4173, and a second preview on 4174 whose `/api` proxy points at a closed port (API unreachable while online), and rejects occupied ports. It exclusively resets `fishtank_browser` before/after the suite; never use this name for the User's data. `MONGO_BROWSER_URL` can select another Mongo port/host but must retain that exact database name. Japa must use a distinct disposable database (`fishtank_test`). Cleanup lives alongside API test helpers to reuse Mongoose without adding it to the browser bundle. No preexisting API/preview process is reused. For manually started development or preview commands, stop with Ctrl-C; MongoDB lifecycle remains with the caller.

Specs share one User (sign-up closes after the first). `auth.spec.ts` runs first as its own Playwright project, which the `chromium` project (every other spec) depends on: it is the empty-install journey (signup → add Tank → sign out → sign in → log a WaterChange → log/summary → reload) plus auth error paths; `tanks.spec.ts`, `water-changes.spec.ts`, `water-tests.spec.ts`, `settings.spec.ts`, `tank-edit.spec.ts`, `navigation.spec.ts`, `back.spec.ts`, `photo.spec.ts`, `session-recheck.spec.ts` and `pwa.spec.ts` sign in through `helpers.ts` and cover their own checks; `pwa.spec.ts` checks the manifest and icons and that both fonts are precached, then, once the worker controls the page, that a Tank deep link is the worker-served shell while `/api/*` navigations and fetches return the API's own status and JSON, that no API URL is in any cache, and that offline keeps loaded data visible, makes the API a failed request and cold-opens a deep link to "Unable to connect" rather than sign-in. The auth browser flow uses real HTTP/API persistence, Chromium cookie transport and no certificate bypass/bearer injection. WaterTest checks cover partial and zero Readings, display precision, newest-first history, both summaries, Fahrenheit entry/display and canonical API Readings, client/API field errors, offline retention, pending and unconfirmed saves without retry (including an API-committed POST with a lost response and a previously cached history), Tank switches, missing Tanks, and independent history loading/retry. Trend checks cover the default after a second test, Parameter switching, single/zero Reading points, salinity precision, Fahrenheit tooltips, same-day point order, shared positions and tooltip, spacing by date, point colours, WaterChange marks, valid selection after a visibility-driven refresh, Tank-specific data and reset, empty-log absence and a 320px viewport without horizontal overflow. Photo checks read the stored bytes back from the stand-in (size, rotation, white background), and cover a failure at each step, a lost confirm or delete reply, a double tap, offline, an undecodable file, a confirm answered 504, leaving Tank detail or signing out during an upload, a failed refresh after saving, and a Photo that never loads, whose link expired or that failed while offline. Additional error-path checks may intercept failures, never successful auth. Vitest and Playwright reject empty test runs. The `CI checks` job adds frontend lint/typecheck, unit tests, build and browser checks while retaining the API false-pass preflight and failure-independent doc gates.

### Phone access (trusted local HTTPS)

**Quick route — tunnel (ADR-0012).** Run `brew install cloudflared` once. Then run `npm run db`, `npm run dev` and `npm run phone:tunnel` in three terminals. Open the `https://….trycloudflare.com` URL that cloudflared prints, in Safari on the phone. Nothing needs installing or trusting on the phone. The URL is public while the command runs and changes each run. Ctrl-C ends the tunnel. The LAN route below keeps everything off the internet.

The User's phone uses the **built** PWA from the Mac over the home Wi-Fi, so installing and offline checks exercise the real service worker. `npm run phone` builds, then runs `vite preview --mode phone`: the same preview and `/api` proxy as above, but over HTTPS on every interface (port 4173). The phone's Secure cookie works because the origin is HTTPS; nothing about the cookie changes. No tunnel, no hosting.

The certificate and key are local inputs, never committed (`.certs/` and `*.pem` are gitignored): `PHONE_HTTPS_CERT` and `PHONE_HTTPS_KEY`, paths relative to the repo root or absolute, defaulting to `.certs/phone.pem` and `.certs/phone-key.pem`. They come from [mkcert](https://github.com/FiloSottile/mkcert), whose local certificate authority (CA) the User trusts on the phone by hand. Nothing here installs trust anywhere; a phone that shows a certificate warning is not set up, and tapping through it does not count as a check.

**Once, on the Mac** (`brew install mkcert` if missing). `mkcert -install` is not needed — it only makes the Mac's own browsers trust the CA. Regenerate the certificate whenever the Mac's Wi-Fi address changes.

```sh
mkdir -p .certs
mkcert -cert-file .certs/phone.pem -key-file .certs/phone-key.pem \
  "$(scutil --get LocalHostName).local" "$(ipconfig getifaddr en0)" localhost
open "$(mkcert -CAROOT)"   # rootCA.pem goes to the phone; rootCA-key.pem never leaves the Mac
```

**Run** — three terminals from the repo root; the phone uses the API's own `.env` and development database:

```sh
npm run db      # MongoDB (docker compose)
npm run dev     # API on 3333
npm run phone   # build + HTTPS preview; prints the Network URL
```

Open `https://<LocalHostName>.local:4173` (or the printed `https://<ip>:4173`) on the phone. If macOS asks whether `node` may accept incoming connections, allow it. **Stop** with Ctrl-C in the `phone` and `dev` terminals, then `docker compose stop`.

**iPhone (Safari).**

1. Trust the CA: AirDrop `rootCA.pem` to the iPhone (or mail it to yourself and open it in Mail) → "Profile Downloaded". Settings → General → VPN & Device Management → the mkcert profile → Install. Then Settings → General → About → Certificate Trust Settings → turn on full trust for the mkcert root.
2. Open the URL in Safari; it must load with no warning. Sign in.
3. Install: Share → Add to Home Screen (keep "Open as Web App" on) → Add. Open it from the Home Screen: it runs standalone, without Safari's bars. It may keep its storage separate from Safari and ask you to sign in again.
4. Reopen after closing it from the app switcher; turn on Airplane Mode (Wi-Fi off) and open it again for the offline checks.

**Android (Chrome).** Copy `rootCA.pem` to the phone; Settings → Security → Encryption & credentials → Install a certificate → CA certificate (menu names vary by maker). Open the URL in Chrome, then ⋮ → Install app (or Add to Home screen).

**Removing trust.** iPhone: Settings → General → VPN & Device Management → the mkcert profile → Remove Profile. Android: Encryption & credentials → Trusted credentials → User → the mkcert CA → Remove. Mac: `rm -rf .certs`; to destroy the CA itself, `mkcert -uninstall` (only if `-install` was ever run) then delete the `mkcert -CAROOT` folder. Delete the Home Screen app like any app.

**Photo pipeline (`web/src/photo.ts`)** — the picked file is re-encoded before it is uploaded, never sent as-is:

```
file  = <input type="file" accept="image/*">       // no `capture`: it would force the camera and hide the library
image = <img> on an object URL; await image.decode()   // rejects a format the browser cannot decode
canvas = white, then the image scaled to at most 1600px on its long side   // never enlarged
blob  = canvas.toBlob('image/jpeg', 0.85)          // null counts as undecodable; ~400 KB from a ~5 MB original
POST …/photo { contentType: 'image/jpeg', size } → PUT blob to uploadUrl → PUT …/photo { key }
```

An `<img>` applies the EXIF rotation, in its natural size and when drawn, so the JPEG is stored upright. The white canvas keeps transparent areas from turning black. The upload is a plain `fetch` with `credentials: 'omit'` and `Content-Type: image/jpeg`: the URL is the permission, and the bucket's CORS rule allows no other header.

Two problems, one solution. **Size**: a phone photo is 3–8 MB, the dashboard shows it as a tile, and the presigned GET's 1-hour TTL changes the URL often enough that the browser cache keeps missing — so the full original would be re-downloaded repeatedly. **HEIC**: iPhones shoot HEIC, Safari can decode and display it, Chrome and Firefox cannot. iOS often transcodes HEIC to JPEG on upload, but not reliably, so a HEIC that slipped through would render on the keeper's phone and break on a laptop.

Re-encoding fixes size everywhere and makes HEIC a visible failure at pick time (`decode()` rejects → "Choose a JPEG or PNG picture instead", nothing uploaded) instead of a broken `<img>` weeks later. `heic` is therefore **not** in the allowlist: nothing but JPEG ever reaches S3. A WASM HEIC decoder (`heic2any`, libheif) would make Chrome work too, at a few hundred KB in a mobile-first bundle — rejected for v1.

**Photo screens (`web/src/components/tank-photo.tsx`).** A Dashboard card shows the Photo cropped to 16:9 (`TankImage`). `TankPhoto` is the Tank screen's banner: the Photo cropped to 5:3 across the column, inside a button, "View Photo of <Tank name>", that opens it whole in a native dialog. The dialog keeps the URL it opened with, closes if that picture fails to load, and returns focus to the button, or to the banner's other Photo button if the picture failed or has gone meanwhile. With no Photo the banner has Add Photo; with one, even one that cannot be loaded, "Photo options" reveals Replace Photo and Delete Photo below it. Messages and outcomes follow the banner. `useTankImage` serves these and the water change form, with the alternative text "Photo of <Tank name>". With no Photo, or one that fails to load, all show the drawn tank (`TankScene`), and the Tank screen says when it couldn't be loaded. A failure refetches the Tank, or the Dashboard's list, once. Each completed read is tried afresh, even at the same URL (links signed within one second are identical), but there is no further refetch until a picture has loaded: a missing object would otherwise loop. No refetch is sent while offline; reconnecting allows one more.

- A Tank's upload (its step, its last outcome, and the JPEG and key to try again) lives in the query cache under `['tanks', tankId, 'photo-upload']`, not in the component, so it carries on when the keeper leaves Tank detail and is there on return. One Tank has at most one pending upload. The JPEG is dropped once saved; the whole entry goes with the Tank's other queries on deletion, sign-out or a 401, and an upload that finds its entry gone stops before confirming. A reload loses it.
- The current Photo stays on screen until the confirm, whose `photoUrl` is put in the cached Tank before the caches are refreshed, so a failed refresh cannot show the old one. The step is announced while pending; the buttons are disabled while pending or offline.
- "Try again" carries on from the step that failed, without re-encoding. A failed link or upload, or a confirm refused with a 4xx, starts again with a new link and key. Any other confirm failure may have been recorded: the message says so, and trying again confirms the same key. Picking an unreadable file leaves an earlier upload's message and retry in place.
- Every outcome but an undecodable file refreshes the Tank and Dashboard through `refreshTankLogs`.
- Deleting asks first in `DeleteDialog`. A completed delete clears any earlier upload message, so a stale retry cannot follow it.

## Prod runbook

Prod setup, from [ADR-0012](../adr/0012-prod-first-laptop-deploy.md) and `tickets/prod-deploy/spec.md`. Run from the repo root with the AWS CLI logged in to account `107014414355`.

### Infra layout

One flat Terraform root, `infra/prod/main.tf` (ADR-0012): no modules until staging gives them a second user. Region `eu-west-2`. State in the bucket from step 1 below, key `prod/terraform.tfstate`, locked by the S3 lock file. The provider lock file `infra/prod/.terraform.lock.hcl` is committed; `.terraform/`, state and `*.tfvars` are gitignored.

| Resource              | Shape                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| ECR `fishtank-api`    | tags `MUTABLE` (re-deploying a commit re-pushes its tag); lifecycle keeps the last 10 images                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Lambda `fishtank-api` | the ECR image at `:<full commit SHA>` (`image_tag` variable), `arm64`, 1024 MB, 15 s, no reserved concurrency (ADR-0004)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Log group             | `/aws/lambda/fishtank-api`, 14 days; the execution role can only write to it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Function URL          | auth `NONE`, plus two explicit `aws_lambda_permission`s (statement IDs `PublicFunctionUrl`: `lambda:InvokeFunctionUrl`; `PublicInvokeViaFunctionUrl`: `lambda:InvokeFunction` with `InvokedViaFunctionUrl` = true, never without it, or any account can call Invoke directly), both for `*`. They sit beside the provider's own statements (≥ 6.28) so they are tracked in state                                                                                                                                                                                                                                                                                                                                                                     |
| PWA bucket            | `fishtank-pwa-107014414355`, private, public access blocked; its policy lets only this distribution read (OAC). A file a later deploy deleted comes back as **403**, not 404 (no `ListBucket`): accepted, the service worker updates on the next cold open                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| CloudFront            | default `*.cloudfront.net` certificate, HTTP → HTTPS redirect, `PriceClass_100`, `default_root_object = index.html`. Default behaviour → PWA bucket, managed CachingOptimized, GET/HEAD, CloudFront Function `fishtank-spa-rewrite` (viewer request: a path with no file extension becomes `/index.html`). `/api/*` → function URL host (HTTPS only), managed CachingDisabled + AllViewerExceptHostHeader (Cookie and query forwarded, not `Host`, which the function URL rejects; a Bearer header through CloudFront on GET is not verified), all methods. **No custom error responses**: they apply to every behaviour and would turn the API's 401/404 JSON into HTML. Not a security boundary: the function URL stays public (ADR-0012)          |
| Backup bucket         | `fishtank-backups-107014414355`, private, public access blocked, SSE-S3 by default, no versioning; lifecycle expires objects after 30 days and aborts incomplete multipart uploads after 1 day (ADR-0013)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Photo bucket          | `fishtank-photos-107014414355`, private, public access blocked, SSE-S3, no versioning, no `force_destroy`. CORS: PUT with header `content-type` from `https://<CloudFront domain>` only. The Lambda role may put, get and delete `tanks/*` objects, never list. Not in the nightly backup                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| GitHub OIDC provider  | `token.actions.githubusercontent.com`, audience `sts.amazonaws.com` (ADR-0013); a later deploy role may reuse it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Backup role           | `fishtank-backup`, assumed by web identity from that provider only with `sub` = `repo:alexalikhani95@44570800/fish-tank-manager@1380354722:ref:refs/heads/main` and `aud` = `sts.amazonaws.com` (`StringEquals`), so any workflow on `main`, never a fork, PR or `environment:` job. Policy: `s3:PutObject` on the backup bucket's objects only when the request carries `If-None-Match` (`Null` on `s3:if-none-match`), so S3 refuses an overwrite; `ssm:GetParameter` on `/fishtank/prod/MONGO_URL` only. No `kms:Decrypt` (the parameter uses the AWS-managed `alias/aws/ssm` key), no Get, List or Delete on S3. It cannot change infra. The upload must stay a single `s3api put-object --if-none-match '*'`: multipart (`aws s3 cp`) is denied |
| Outputs               | `ecr_repository_url`, `function_name`, `function_url`, `cloudfront_url`, `distribution_id`, `pwa_bucket`, `photos_bucket`, `backup_bucket`, `backup_role_arn`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

**Lambda environment.** Plain: `NODE_ENV=production`, `HOST=0.0.0.0`, `PORT=8080`, `LOG_LEVEL=info`, `TZ=UTC`, `AWS_LWA_READINESS_CHECK_PATH=/api/v1/health`, and `APP_URL=https://localhost` — `start/env.ts` requires it but nothing reads it, and the real URL would make a Terraform cycle; and `PHOTOS_BUCKET`, without which the API refuses to boot in production. Lambda supplies `AWS_REGION` and the role's credentials itself; `AWS_REGION` is a reserved name, so never set it here. Secret: `MONGO_URL`, `APP_KEY`, `JWT_SECRET`, read by `aws_ssm_parameter` data sources from `/fishtank/prod/<NAME>` (step 3 below) and copied into the environment. Plan shows the whole env map as `(sensitive value)`, so a plain-var change is invisible too; the values sit in the state file and the Lambda console (ADR-0012). The parameters must exist before any full plan or apply. `HOST=0.0.0.0` is also the address Lambda Web Adapter dials (deprecated unprefixed `HOST`); Adonis needs it, so do not change it to a specific IP.

**Terraform ≥ 1.10** (for `use_lockfile`). Homebrew's own `terraform` formula is frozen at 1.5.7: `brew install hashicorp/tap/terraform`.

### One-off setup

**1. Terraform state bucket** (`eu-west-2`; Terraform cannot create its own state bucket). The name carries the account id so it is globally unique.

```sh
B=fishtank-tfstate-107014414355; R=eu-west-2
aws s3api create-bucket --bucket $B --region $R \
  --create-bucket-configuration LocationConstraint=$R
aws s3api put-bucket-versioning --bucket $B --region $R --versioning-configuration Status=Enabled
aws s3api put-bucket-encryption --bucket $B --region $R --server-side-encryption-configuration \
  '{"Rules":[{"ApplyServerSideEncryptionByDefault":{"SSEAlgorithm":"AES256"}}]}'
aws s3api put-public-access-block --bucket $B --region $R --public-access-block-configuration \
  BlockPublicAcls=true,IgnorePublicAcls=true,BlockPublicPolicy=true,RestrictPublicBuckets=true
```

Check:

```sh
aws s3api get-bucket-versioning --bucket fishtank-tfstate-107014414355 --region eu-west-2     # Enabled
aws s3api get-public-access-block --bucket fishtank-tfstate-107014414355 --region eu-west-2   # all four true
aws s3api get-bucket-encryption --bucket fishtank-tfstate-107014414355 --region eu-west-2     # AES256
```

Locking uses the S3 lock file (`use_lockfile`), no DynamoDB table.

**2. Atlas M0 cluster** (by hand, in the Atlas web console).

1. Create a project and a **M0 (free)** cluster on AWS in `eu-west-2` (London). If M0 is not offered there, use the nearest region that has it (e.g. `eu-west-1`) and note it in the ticket.
2. Database Access: add a user with password auth and a custom role of **read and write on database `fishtank_prod` only** (no other database, no admin role). Use a long random password without special characters (`openssl rand -hex 24`), so the URL needs no escaping.
3. Network Access: add `0.0.0.0/0` (Lambda has no fixed IP; ADR-0004).
4. Connect → Drivers → copy the connection string. Replace `<db_password>` (angle brackets included) with the password, and put `fishtank_prod` between the `/` and the `?` that are already there (no extra `/`). The trailing `appName=…` is harmless:

```
mongodb+srv://<user>:<password>@<cluster>.<id>.mongodb.net/fishtank_prod?retryWrites=true&w=majority
```

**3. Secrets in SSM** (`SecureString`, `eu-west-2`). Terraform only reads these. The values are never printed or written to a file: `read -rs` takes the Atlas string without echoing it, and the two generated ones go straight from the generator into the command.

`APP_KEY` is Adonis's encryption key (`node ace generate:key --show` prints `APP_KEY = <value>`). `JWT_SECRET` signs the login token and the app will not boot if it is under 32 characters; `openssl rand -base64 48` gives 64.

Run the `read` line **on its own** first (paste it, press Enter, paste the connection string, press Enter), then paste the rest. It is zsh; in bash use `read -rsp "Atlas connection string: " MONGO_URL`.

```sh
read -rs "MONGO_URL?Atlas connection string: "
```

```sh
aws ssm put-parameter --region eu-west-2 --type SecureString --name /fishtank/prod/MONGO_URL --value="$MONGO_URL"
unset MONGO_URL

aws ssm put-parameter --region eu-west-2 --type SecureString --name /fishtank/prod/APP_KEY \
  --value="$(cd app && node ace generate:key --show 2>/dev/null | sed -n 's/^APP_KEY = //p')"

aws ssm put-parameter --region eu-west-2 --type SecureString --name /fishtank/prod/JWT_SECRET \
  --value="$(openssl rand -base64 48)"
```

`--value=` (with `=`) matters: a generated `APP_KEY` can start with `-`, which the CLI would otherwise read as a flag.

Check (names only, no values): `aws ssm get-parameters-by-path --region eu-west-2 --path /fishtank/prod --query 'Parameters[].Name'` lists all three. Without `--region eu-west-2` it looks in your default region and shows `[]`. Do not use `--with-decryption` on screen. To change one later, rerun its command with `--overwrite` (for `MONGO_URL`, rerun the `read` line first: the variable was unset); without `--overwrite` a rerun fails with `ParameterAlreadyExists` and changes nothing. Then deploy (Terraform copies the new value into the Lambda). Rotating `APP_KEY` or `JWT_SECRET` signs the User out.

**4. `terraform init`** — `terraform -chdir=infra/prod init`. The deploy runs it every time, so this is only needed to plan by hand.

### Deploy

`npm run deploy` from a clean tree (it refuses uncommitted changes; the image tag is the full commit SHA):

1. `terraform init`.
2. `terraform apply -target=aws_ecr_repository.api -auto-approve` (the Lambda cannot exist before its image; the `-target` warning is expected), `docker login` to ECR, then an arm64 build and push (the exact `buildx` flags: `scripts/deploy.sh`; Lambda rejects OCI indexes).
3. `npm run build:web`, then the full `terraform apply -var image_tag=<sha>`, **interactive**: read the plan, type `yes`. The first one creates the distribution and waits for it to finish rolling out (several minutes).
4. Uploads `web/dist` to the PWA bucket: `assets/` (content-hashed) with `public, max-age=31536000, immutable`; everything else (`index.html`, `sw.js`, `registerSW.js`, the manifest, icons) with `no-cache`; files no longer in the build are deleted after the new ones are up.
5. Invalidates `/*` and waits for it.
6. **Smoke check** through the CloudFront URL; any miss fails the command: `/api/v1/health` 200 JSON with `"database":"connected"` (retried for a cold start), a second call `Miss from cloudfront` (`x-cache`); `/api/v1/me` 401 JSON without a cookie and with `Cookie: token=garbage`; `POST /api/v1/auth/logout` 204 with a `token=` `Set-Cookie` (POST and Set-Cookie pass through; cookie forwarding itself is proven only by the keeper's phone sign-in); `/` and `/tanks/x` 200 HTML; `/manifest.webmanifest` is `application/manifest+json` (the script uploads it with that type); `/index.html` and `/sw.js` carry `no-cache`; the Photo bucket accepts a PUT preflight from the CloudFront origin.
7. Prints `✓ deployed <sha>: <CloudFront URL>`.

Running it again on the same commit re-pushes the tag and Terraform shows no changes.

**First deploy: sign up on your phone straight away.** Open the printed URL on the phone, sign up, then install it (Add to Home Screen). Sign-up closes once a User exists ([ADR-0010](../adr/0010-sign-up-closes-automatically.md)), so the address is open to anyone until you do.

**Lost the race** (sign-up says it is closed and you never signed up): in Atlas → Browse Collections → `fishtank_prod`, delete that User from `users` and every document whose `userId` is its `_id` (`tanks`, `waterchanges`), then sign up again. `node ace user:set-password` only resets an existing User's password; running it against prod from the laptop needs every variable `start/env.ts` validates, not just `MONGO_URL`.

**Rollback** = deploy an earlier commit. From the repo root:

```sh
git worktree add /tmp/fishtank-rollback <earlier-sha>
cd /tmp/fishtank-rollback && npm ci && npm run deploy
cd - && git worktree remove /tmp/fishtank-rollback
```

It rebuilds the image and the PWA from that commit and runs the same smoke check. To go forward again, run `npm run deploy` from the branch head. Deploy from `main` after merge, so the live SHA is on `main`. Infra changes since that commit are rolled back too: read the plan. Roll back only to the squash commit of PR #12 (or later) on `main`; if the plan destroys `aws_cloudfront_distribution.app`, `aws_s3_bucket.pwa` or `aws_s3_bucket.photos`, answer no. After the first deploy that includes `aws_s3_bucket.photos`, roll back only to commits that also have it.

**Troubleshooting.** A 5xx through CloudFront on `/api/*` is usually the Lambda failing to boot: its init is capped at 10 s and Mongo connects at boot, so a wrong `MONGO_URL` or Atlas access list shows up here (Mongo connect waits 30 s, longer than the limits). Read the log group `/aws/lambda/fishtank-api`: `aws logs tail /aws/lambda/fishtank-api --region eu-west-2 --since 1h` (add `--follow` to watch a retry). A 403 on `/api/*` means the function URL permissions (Infra layout above); a 403 on a page means the file is not in the bucket.

### Nightly backup

`.github/workflows/backup.yml` runs `scripts/backup.sh` every night at 03:17 UTC and on demand. It logs in to AWS through the `fishtank-backup` role (Infra layout above), then the script dumps prod, proves the copy restores, and uploads it as `fishtank_prod/<UTC timestamp>.gz` to the backup bucket. Copies expire per Infra layout → Backup bucket. The role ARN and bucket name are written into the workflow as plain values: change them there if the Terraform outputs change. Run it by hand with `gh workflow run backup.yml --ref main`; it only works from `main`, since the role trusts nothing else. Each run checks out `main`, so a merged change to `scripts/backup.sh` applies from the next run, with no deploy.

**Restore from the newest copy.** With your own AWS credentials (the backup role cannot list or read), find the newest key, download it, then restore with the command under Manual backup → Restore, using the downloaded file as `<file>` (mind its `--drop` warning):

```sh
B=$(terraform -chdir=infra/prod output -raw backup_bucket)
KEY=$(aws s3api list-objects-v2 --bucket "$B" --prefix fishtank_prod/ --query 'sort_by(Contents,&Key)[-1].Key' --output text)
aws s3 cp "s3://$B/$KEY" .
```

Keys sort by time, so the last one is the newest. No key, or `None`, means no copies are left: see the 60-day trap.

**The 60-day trap.** GitHub disables scheduled workflows in a public repo after 60 days without commits, and emails a warning first. Re-enable it from the Actions tab within 30 days of the last good copy, or every copy will have expired.

**Failure email, one-time check.** A failed run emails the account that last edited the cron line, only if GitHub → Settings → Notifications → Actions has email on. Check it once.

### Manual backup

Atlas M0 has no automated backups. The nightly job (Nightly backup, above) covers the routine; dump prod by hand before any risky change. The Mongo tools run from the `mongo:8` Docker image (the one CI uses), so nothing needs installing; `brew install mongodb-database-tools` is an optional alternative.

**Dump.** `scripts/backup.sh` with `BACKUP_BUCKET` unset and `OUT` set. It reads `MONGO_URL` from SSM without printing it, dumps, restores the copy into a throwaway `mongo:8` container, checks every collection came back whole, and only then copies the archive to `OUT`:

```sh
OUT=~/fishtank_prod-$(date +%F).gz bash scripts/backup.sh
```

It prints the collection names and restored counts, and fails if `users` is missing or empty, if any collection restores a different count from the one dumped, or if the restored collection set differs from the dumped one. `tanks`, `waterchanges` and `water_tests` may be empty or absent ([ADR-0015](../adr/0015-back-up-empty-water-change-logs.md), [ADR-0016](../adr/0016-back-up-without-tanks.md)); deleting the final Tank or WaterChange must not stop backups. Every collection present in the dump, including an empty one, must restore with the same count. Keep `REQUIRED` limited to `users`.

Other knobs: `SOURCE_URI` dumps another database instead of prod (for example the dev one through `mongodb://host.docker.internal:27017/fishtank_dev`), and `ARCHIVE=<file>` only re-checks an existing archive. Archive-only mode retains the single-database and required collection checks, but has no original dump counts to compare and never uploads. Run the disposable MongoDB/archive regression checks with `node --test scripts/backup.test.mjs`; Docker must be available. The suite blocks AWS calls and uses no production data.

The archive holds every User's data and the password hash: keep it out of the repo (outside the working tree, or under a gitignored path) and delete it when no longer needed.

**Restore.** Fetch `MONGO_URL` from SSM into the shell without printing it (`--with-decryption` is needed because it is a `SecureString`), pass it to the container by name with `-e`, and have `mongorestore` read it from a config file inside the container, so it is never in any process's arguments, then unset it. Run from the directory that holds the archive:

```sh
MONGO_URL="$(aws ssm get-parameter --region eu-west-2 --name /fishtank/prod/MONGO_URL --with-decryption --query Parameter.Value --output text)"
docker run --rm -e MONGO_URL -v "$PWD:/backup" mongo:8 \
  sh -c 'umask 077; printf "uri: '\''%s'\''\n" "$MONGO_URL" > /tmp/uri.yaml
    mongorestore --config=/tmp/uri.yaml --archive=/backup/<file> --gzip'
unset MONGO_URL
```

A URI holding `'` breaks that YAML (and the parse error may echo it), so handle such a URI by hand. With Homebrew's tools instead: `mongorestore --uri "$MONGO_URL" --archive=<file> --gzip`, which puts the URI in the arguments of a process on your Mac, visible to local `ps` while it runs. It adds documents and skips ones whose `_id` already exists, so restoring over live data needs `--drop`, which wipes each collection first: only with a backup of what you are about to overwrite.

# Patterns

Things built once that will be built again. Copy the files, change what's listed.

## Route that needs a logged-in User

- **Copy:** the `tanks` group in `app/start/routes.ts` (`.use(middleware.auth())`) and `app/tests/functional/tanks.spec.ts`.
- **Change:** the routes and controller. Scope every query by `ctx.userId`; another User's record is a 404.
- **Tests:** `createLoggedInUser` and the expected 401 body `unauthorized` from `app/tests/helpers/auth.ts`. Use a valid-looking 24-hex id in no-token tests, or the route's `.where` 404s first.

## Ace command with in-process tests

- **Copy:** `app/commands/set_password.ts` and `app/tests/functional/set_password.spec.ts`. Commands are found automatically; import them in tests through `#commands/*`.
- **Change:** `commandName`, args, prompts and the work.
- **Tests:** trap every prompt by its exact label; the spec's `createCommand` makes an untrapped prompt throw. Check `command.error` as well as `assertFailed()`, since `exec()` never rethrows.

## PR checks with failure-independent doc gates

- **Copy:** `.github/workflows/ci.yml` for a job wrapping existing validation commands.
- **Change:** runtime, service, disposable boot values and required-check name for the target repo.
- **Keep:** `!cancelled()` plus a successful install outcome on each doc gate, so an earlier failed validation cannot skip either gate. Verify with a failed validation run and a final successful PR run; read back branch protection against the emitted job name.

- **Application tests:** use `scripts/ci-test.sh` to expose assembler import failures and require a positive passed-test count; a successful process exit alone does not prove tests executed.

## Checking the log after an unconfirmed write

- **Copy:** the mutation in `web/src/screens/log-water-test.tsx` and the committed-but-unconfirmed case in `web/tests/browser/water-tests.spec.ts`.
- **Keep:** one POST without automatic retry. For an unknown outcome, await invalidation and refetch of the affected Tank prefix (including inactive log queries) and the exact Dashboard key before offering the log check. A fresh cached log can otherwise hide a committed write and encourage a duplicate. Validation errors skip this refresh.
- **Tests:** prime the history through app navigation, forward the POST to the real API, then lose only its response. Following the log link must show the committed entry and refreshed summaries with one POST. Aborting before the API receives the write does not cover this case.

## Deleting something behind a confirmation

- **Copy:** a `DeleteDialog` call: `web/src/components/tank-photo.tsx` when the screen stays, `web/src/screens/tank-form.tsx` when it goes away.
- **Change:** `path`, `label`, the warning, what `refresh` refetches and what `onComplete` shows.
- **Keep:** the `unconfirmed` text must say what may already be gone. Never refetch something just deleted; leave the screen first, then drop its queries, as `web/src/screens/dashboard.tsx` does.

## Showing a Reading with its colour

- **Copy:** the `dl` in `web/src/screens/tank-history.tsx`, with `tested`, `readingStep` and `formatReading` from `web/src/reading.ts`.
- **Change:** the marker's size and shape.
- **Keep:** pass the canonical value, not the displayed one. Set the colour with `style` (`var(--color-nitrate-3)`), since a class name built at run time is never generated. Always show the number beside it; the marker is hidden from assistive technology.

## Edit form that sends only what changed

- **Copy:** `web/src/screens/tank-form.tsx` and `web/src/tank-draft.ts` (`changes`, `tankPatch`, `unconfirmed`) and the exact-body tests in `web/tests/browser/tank-edit.spec.ts`.
- **Change:** `values` and the fields. A list needs its own rows, as in `web/src/components/tank-rows.tsx`.
- **Keep:** open only from a fetch since mount; send every field after an unconfirmed save; keep the exact stored number when a converted one was not touched.

## Form that keeps what was typed

- **Copy:** `web/src/tank-draft.ts`, its use in `web/src/screens/tank-form.tsx`, and the draft tests at the end of `web/tests/browser/tank-edit.spec.ts`.
- **Change:** the draft's fields, `tankValues` and the request.
- **Keep:** `gcTime: Infinity`, since an entry without an observer expires; a key outside `['tanks', tankId]`, whose refresh would try to fetch it, dropped by hand on deletion; no write once `['me']` is empty; and the check that the draft still holds this save's promise before recording how it ended.

## Work that must outlive its screen

- **Copy:** `photoUploadQuery` and `savePhoto` in `web/src/photo.ts`, and the leave-and-return and sign-out tests in `web/tests/browser/photo.spec.ts`.
- **Change:** the state's shape and the steps. Keep the key under `['tanks', tankId]`, so deletion and sign-out clear it.
- **Keep:** `skipToken` and `gcTime: Infinity`, and the check that the entry is still there before each step.

## Testing against S3

- **Copy:** `app/tests/helpers/s3_stand_in.ts`, used by `app/tests/functional/photos.spec.ts` in-process and by `web/playwright.config.ts` as a `webServer`.
- **Change:** the CORS rule, to match `infra/prod/main.tf`.
- **Keep:** `s3StandInEnv` on every API process under test, or it inherits the developer's AWS account. `intercept` works in-process only; in the browser use `page.route`.

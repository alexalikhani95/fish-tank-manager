# Review 06: Tank banner, details and log buttons

Commit 5067034. Read-only review of the source and tests; nothing was built or run.

No blocker or important findings.

## 1. minor: keyboard focus on the banner's controls can vanish against the Photo

`web/src/components/tank-photo.tsx:159` (Photo options), the Add Photo `Button`, and the two `IconLink`s (ring from `web/src/styles.css`, `a:focus-visible`). Their only focus mark is a Deep blue ring 4px outside the white control, so it is drawn on the Photo itself. The View Photo button was given two colours for exactly this reason; these were not.

Seen when: a keyboard User tabs to Back, Photo options or Edit Tank over a dark or blue Photo, which is common for an aquarium. The ring has little or no contrast. Spec story 8 asks for every control to be visibly focused.

Fix: on the banner's controls, draw the ring inside the white shape with a negative outline offset (for example `focus-visible:-outline-offset-4`).

## 2. minor: opening the Photo before it has loaded can leave a broken picture in the dialog

`web/src/components/tank-photo.tsx:122` and `:191`. The comment and the LLD say the URL opened "has loaded", but the View Photo button is there while the picture is still loading.

Seen when: the Tank comes from the cache with an expired Photo URL and the User taps the banner on a slow connection before the load fails. The banner then refetches and recovers, but the dialog keeps the expired URL and shows a broken picture until closed and opened again.

Fix: close the dialog when its own picture fails (`onError` on the dialog's `<img>`), which returns the User to the banner, where the retry and message are. Correct the comment and the LLD sentence.

## Old tests: nothing lost

Compared the changed assertions with the version before. The Photo tests keep their assertions and only open Photo options first; replacing now goes through the real Replace Photo button. The Fish and Plants "omitted" check moved from one list to the whole page, which is stricter. The reconnect test is byte-for-byte unchanged.

## The one-off failure of "a picture that failed offline is tried again on reconnecting"

**Conclusion: cause not established. The source shows no way for the app to miss this refetch, and no ordering race in the test's own steps. It is not a regression from this commit.**

**Where it failed.** Only `photo.spec.ts:754` expects 5 reads (`expect.poll(() => reads).toBe(5)`). That is after `page.reload()` while online, not after a reconnection. Read 4 is the reloaded list; read 5 should follow from its picture failing.

**App, in order, after the reload.**

1. New document, so `failedAt` is unset and `refetched` is false.
2. Read 4 completes. The query becomes idle with a new `dataUpdatedAt`, and the picture is rendered for the first time.
3. React attaches the error listener before setting `src`, so the failure cannot arrive unheard. It sets `failedAt = readAt`, the render gives `failed = true`, and the effect calls `refetch`.
4. `cancelRefetch: false` joins a fetch already running instead of starting one. None is running here: the picture exists only once read 4 has ended, and nothing else starts a list read (fresh for 30s; `networkMode: "always"` turns off TanStack's own refetch on reconnect).
5. If `navigator.onLine` were briefly false, the later `online` event would rerun the effect, with `failed` still true.

**Test, in order.** `works = false` is set before the reload and not changed until line 759, so the new page's picture must fail. Line 748 can pass before the third picture has loaded (`toBeVisible` checks size, not loading), but that page is then discarded, and any extra read from it would raise the count, not lower it.

**What could still give 4**, none provable from the source:

- The reads were slower than the poll's default 5 seconds.
- Read 5 was sent but not counted. `reads` counts only what `page.route` intercepts, after the real reply. The config does not block the app's service worker in these tests, and Playwright warns that routing can miss requests when one is active.

**Before the commit.** `TankImage` held the same state, ref, effect, handlers and dependencies. Now it calls `useTankImage`, in the same component on the Dashboard, so event and render order there are the same.

**Separate, by design and also unchanged:** if the one refetch on reconnecting itself fails (network not really back), the drawn tank stays until the next successful read or the next drop and reconnection. In this test that would fail at line 748 or 761, not as 4 against 5.

**To settle it if it returns:** log `page.on("request")` for the list and the picture beside `reads`. A fifth list request with `reads` at 4 means slow or uncounted; none means the app or the browser.

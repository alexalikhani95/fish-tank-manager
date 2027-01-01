# PR review 2: ui-refresh (PR #26)

Commits 64720d1 and 90d3cd5. Read from the source, the tests and the installed React Router, React DOM and TanStack Query code. Nothing was built or run, and no phone was used, so the timing described in both findings is reasoned, not reproduced.

No blocker or important findings. Two minor.

## Findings

### 1. minor: a log form can be sent again between its save and the move to the Tank

`web/src/screens/log-water-change.tsx:182` and `:235`, the same code in `web/src/screens/log-water-test.tsx:250` and `:295`, with `web/src/show-tank.ts:46`.

`showTank` ends with `navigate(-1)`, which only asks the browser to go back; the form stays until `popstate`. TanStack Query marks the mutation successful as soon as `onSettled` returns, so `isPending` turns false, and the `mutate` callback sets `sending.current = false`. Until `popstate`, Save is enabled again with the typed values still there. Before 64720d1 the history entry changed at once and only a render remained; the wait for the browser is new.

Seen when: the User taps Save for a new WaterChange opened from its Tank, and taps again just as the first save ends. A second POST goes out. The form then closes, so the entry is logged twice and nothing says so. The Tank form is not affected: it keeps `form.saving` after success.

Fix: in both forms, release the guard only on failure: `onError` instead of `onSettled` in the `mutate` options. The guard is a ref in a form that is about to go, so nothing else needs to reset it.

### 2. minor: the `popstate` listener puts the Tank on whatever entry it lands on

`web/src/show-tank.ts:39-45`. `arrive` runs on the next `popstate`, without checking that it is the one `navigate(-1)` asked for, or that the entry is the Tank.

Seen when: Dashboard → Tank → log form → Save, and the User also presses the browser's Back in the moment before the move. If the browser joins the two moves into one (Chromium counts a Back from the move already under way), the only `popstate` is at the Dashboard. `arrive` then replaces the Dashboard's entry with the Tank. The Dashboard is gone from below, so the next Back leaves the app if that was the first screen. If the two moves stay separate, all is well: the Tank gets its message, then the Dashboard shows, as the User asked.

Fix: in `arrive`, call `show()` and scroll only if `window.location.pathname` is `/tanks/${tankId}`. The listener is still used up either way.

## Judged: leaving a log form while it saves no longer pulls the User to the Tank

Right to change. The old move could take the User out of another form and lose what was typed there. It was an open finding (`tickets/log-corrections/checks/review-02.md`, 5), and the spec already asks for the same on the Tank form ("the User is not moved"). The cost is that no "saved" message shows. The caches are still refreshed, so the entry appears in the Tank's History. A log save that fails after leaving is silent, but it was before too.

## Checked, with nothing to report

- **Right place:** every link from a Tank to its forms passes `fromTank`; the Dashboard card links and Add Tank do not. A typed URL or a new tab has no state, so the Tank replaces the form.
- **Reload:** the state is stored with the history entry, and the Tank and form entries still belong together, so `popstate` fires.
- **React Router order:** its own `popstate` listener was added first, so its index is right when `arrive` replaces the entry. React may draw the Tank once without the message in between; the Tank is not mounted twice. `navigate` still works from the closed form, because its path is absolute.
- **Listener left behind:** only if no `popstate` follows. With `fromTank` there is always an entry below in the same app, so I found no way to reach that.
- **One message:** replacing the Tank's entry replaces its state, so an earlier message goes. A message that survives a reload is naive-user F6, not this change.
- **Sign-out, 401 or another User during a save:** the request is rejected, so `showTank` is not called. If the 401 comes during the refresh after the save, the move can still start, but it ends at sign-in.
- **Drafts:** a Tank save followed from a form reopened during that save goes back to the right Tank. The effect does not run twice, so it cannot go back twice.
- **Leaving during a save by the back link:** the form left behind stays in the history, as before and as the LLD says. Back shows it empty.
- **Deleting a Tank:** replaces the form. The gone Tank below says "Tank not found", as documented.
- **iPhone Back swipe:** nothing in the code depends on how Back is pressed, but a swipe under way when a save ends, and the scroll to the top, need the phone check that `docs/status.md` lists as pending.
- **pr-review-1:** all four are fixed. `lastWaterTestAt` and `status.md` are corrected. The Photo test fails the picture with the dialog open and checks the focus. `me` is rechecked however fresh it is, and the session test is stricter without its clock. The recheck follows the page becoming visible, so two windows side by side are still not covered, as before.
- **Tests:** none deleted or weakened.

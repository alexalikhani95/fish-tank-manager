# 03: Edit or delete a WaterTest from its log

Status: ready-for-agent
Blocked by: 02
Label: new design (retain canonical Readings during edits; reuse WaterChange confirmation and the existing WaterTest form)
Risky: yes — owned destructive mutations, full Reading replacement and canonical temperature precision.
Test seams: Japa HTTP with real MongoDB; Chromium against built PWA and real API.

## What to build

On a Tank's WaterTest log, the keeper can correct an entry or remove it. Its Trend and latest test date reflect the corrected history. Follow the [spec](../spec.md) and reuse ticket 02's confirmation behavior.

## Acceptance criteria

- [x] Add nested PATCH and DELETE with the same ownership, identity, status, ordering and optional-field behavior as WaterChanges. A supplied Readings object replaces the previous map. Test removal, zero, an empty or unknown Reading set, invalid values, note clearing and untouched fields. Cover both auth transports and verify unrelated entries survive.
- [x] Prefill the edit form from the Tank's stored log and show the existing units. The keeper can add, change or clear a Reading while keeping at least one. Preserve the canonical number for each untouched Reading even when submitting a revised Reading map. Convert edited temperature input only. Test Fahrenheit and precision.
- [x] Match ticket 02's missing/loading states, edit cancellation, disabled unchanged/offline/pending save, scoped confirmation, single request, failure feedback, and lost-response refresh. Confirmed edits return to Tank detail with confirmation.
- [x] Refresh WaterTest history, the Tank and Dashboard after corrections. The Trend reflects the refreshed query, retains a selection that is still valid, falls back when the selected Parameter disappears, and disappears when the log is empty.
- [x] Browser-check edit, canceled and confirmed deletion, Reading removal, Trend fallback, latest-date fallback and the empty state. Add a focused browser assertion for unchanged Fahrenheit precision when another Reading is changed.
- [x] Update living design and relevant roadmap entries. Run the full verification suite. Real-phone verification through the deployed CloudFront app follows deployment.

## Comments

- Implementation complete; awaiting parent review. Status remains `ready-for-agent` until the merge step. Check results: `docs/status.md` → Log corrections. Real-phone verification follows deployment.
- The create form did log a WaterTest twice on a double-click (browser test seen failing with two entries before the fix).
- The edit loader moved out of `log-water-change.tsx` into shared `EditLogEntry`, and the deletion message into `DeletedMessage`, so both logs use one copy.
- Review 03 findings 1, 2, 3 and 5 fixed: an explicit Trend pick survives an edit, the delete confirmation shows unrounded Readings, the two form safeguards have tests, and the checks were rerun on Node 24.11.1. Finding 4 (`main.tsx`) is left for the User to decide.

# 02: Edit or delete a WaterChange from its log

Status: ready-for-agent
Blocked by: 01
Label: new design (first per-entry edit and delete flow; existing Tank-scoped API and log form patterns)
Risky: yes — new persistent mutations, ownership and destructive confirmation.
Test seams: Japa HTTP with real MongoDB; Chromium against built PWA and real API.

## What to build

On a Tank's WaterChange log, the keeper can correct a date, percentage or note, or remove the entry after confirming. Deliver the API and phone flow together, following the [spec](../spec.md).

## Acceptance criteria

- [x] Add nested PATCH and DELETE using the existing auth-then-Tank middleware. Each mutation targets the entry, Tank and User together. Match the 200/204/401/404 contract in the spec, including malformed/missing/other-Tank/foreign entries and repeated deletion. Test cookie and bearer auth, ownership forgery, and unchanged unrelated entries.
- [x] Validate supplied fields with existing create rules, reject empty or unknown-only patches, keep omitted values, accept an empty note to clear it, and preserve entry ID and original creation order. Test invalid fields, changed dates, unchanged fields and final-entry deletion.
- [x] Reuse the WaterChange form for a direct edit link, with values prefilled. Scope form state by Tank and entry. Show loading, retry and confirmed-missing states. A changed date, percentage or note can be saved; an unchanged form cannot submit. Cancel makes no write.
- [x] Add labelled per-entry controls and a confirmation that identifies the WaterChange even when entries share a date. Cancel makes no request. Use an accessible confirmation that ticket 03 can reuse.
- [x] Disable submitting while offline or pending and send no automatic retries. Keep edits on failure; after a lost response, refresh stale cached history and summaries before asking the keeper to check the log. Refresh when an entry is already gone. Confirmed edits return to Tank detail with confirmation.
- [x] Browser-check edit and delete, including cancellation, validation, an offline attempt, a committed mutation with a lost response and preloaded history, and latest-date fallback/empty summaries on Tank detail and Dashboard. Preserve create and list flows.
- [x] Update the living design for the WaterChange mutation and phone flow.

## Comments

- Implementation complete; awaiting parent review. Status remains `ready-for-agent` until the merge step. Check results: `docs/status.md` → Log corrections.
- For ticket 03: reuse `DeleteLogEntry` (`web/src/components/delete-log-entry.tsx`), `focusOnMount` for the completion message, and `refreshTankLogs` (`web/src/client.ts`), which already covers both logs and both summaries. Dismiss the dialog only through its `close()`: unmounting it while open loses focus, and a repeated Escape closes it natively even while a delete is pending.
- For ticket 03: compare edits with the values first shown (`original`), not the live query entry, and compare numbers rather than input text so `030` is not a change. Hide Cancel while saving, because the pending save still navigates when it settles.
- Review 02 findings 1–4 fixed. For ticket 03, also copy from `log-water-change.tsx`: after an unconfirmed save send every field, not a partial patch (`unconfirmed`); guard submit synchronously (`sending`), since a double-click on Save logged a WaterChange twice and the WaterTest form has the same code; open the edit form only from a log fetched successfully since the screen mounted, and keep it open after that (`refetchOnMount: "always"` plus the `opened` latch in `EditWaterChange`).

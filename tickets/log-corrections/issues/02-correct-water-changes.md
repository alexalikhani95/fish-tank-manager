# 02: Edit or delete a WaterChange from its log

Status: ready-for-agent
Blocked by: 01
Label: new design (first per-entry edit and delete flow; existing Tank-scoped API and log form patterns)
Risky: yes — new persistent mutations, ownership and destructive confirmation.
Test seams: Japa HTTP with real MongoDB; Chromium against built PWA and real API.

## What to build

On a Tank's WaterChange log, the keeper can correct a date, percentage or note, or remove the entry after confirming. Deliver the API and phone flow together, following the [spec](../spec.md).

## Acceptance criteria

- [ ] Add nested PATCH and DELETE using the existing auth-then-Tank middleware. Each mutation targets the entry, Tank and User together. Match the 200/204/401/404 contract in the spec, including malformed/missing/other-Tank/foreign entries and repeated deletion. Test cookie and bearer auth, ownership forgery, and unchanged unrelated entries.
- [ ] Validate supplied fields with existing create rules, reject empty or unknown-only patches, keep omitted values, accept an empty note to clear it, and preserve entry ID and original creation order. Test invalid fields, changed dates, unchanged fields and final-entry deletion.
- [ ] Reuse the WaterChange form for a direct edit link, with values prefilled. Scope form state by Tank and entry. Show loading, retry and confirmed-missing states. A changed date, percentage or note can be saved; an unchanged form cannot submit. Cancel makes no write.
- [ ] Add labelled per-entry controls and a confirmation that identifies the WaterChange even when entries share a date. Cancel makes no request. Use an accessible confirmation that ticket 03 can reuse.
- [ ] Disable submitting while offline or pending and send no automatic retries. Keep edits on failure; after a lost response, refresh stale cached history and summaries before asking the keeper to check the log. Refresh when an entry is already gone. Confirmed edits return to Tank detail with confirmation.
- [ ] Browser-check edit and delete, including cancellation, validation, an offline attempt, a committed mutation with a lost response and preloaded history, and latest-date fallback/empty summaries on Tank detail and Dashboard. Preserve create and list flows.
- [ ] Update the living design for the WaterChange mutation and phone flow.

## Comments

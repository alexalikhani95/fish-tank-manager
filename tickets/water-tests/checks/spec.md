# Spec check

- **Minor — temperature validation uses two domains.** Story 8 rejects negative input, while the API requires stored °C ≥ 0 and the form accepts °F. An entered 20 °F is nonnegative but converts to negative °C; an entered −1 °F is rejected before conversion. Define the accepted temperature range in display units and its field error so frontend and API agree.

- **Minor — chart ordering is unspecified.** The API supplies descending dates and creation order; the old Trend endpoint supplied ascending dates. The chart decision gives only “X axis: date.” State that points run oldest to newest, including the tie order for same-day Readings, so consuming the list directly cannot reverse the Trend.

- **Minor — backup runbook retains the opposite instruction.** `docs/design/lld.md` → Manual backup says adding WaterTests means adding it to `REQUIRED`; the spec explicitly leaves that list unchanged. Include updating that runbook sentence with the backup decision, otherwise following the documented operation can break backups on databases without WaterTests.

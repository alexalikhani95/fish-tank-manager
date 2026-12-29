# 01: Save and read WaterTests through the API

Status: ready-for-agent
Blocked by: none
Label: pattern (WaterChange model, validator, controller and functional tests)
Risky: yes — new API contract, Tank ownership and cascade delete.
Test seams: Japa HTTP requests with real MongoDB and the existing controlled clock.

## What to build

Add authenticated WaterTest create and list routes, expose the latest test date on Tank reads, and delete a Tank's WaterTests with it. Use the contract and Parameter table linked in the [spec](../spec.md).

## Acceptance criteria

- [ ] Add the `water_tests` collection, index, timestamps and schema whitelist. Store only known Parameter keys with numeric values and derive owner IDs from the authenticated User and loaded Tank.
- [ ] Wire GET and POST behind the existing auth-then-Tank middleware. Verify unauthenticated requests return 401 before Tank lookup, authenticated malformed/missing/foreign IDs return 404, cookie auth works, and bearer fallback works.
- [ ] POST returns 201 with the WaterTest, including a JSON object for `readings`. Test an omitted Parameter versus a zero Reading, empty and unknown keys (name the unknown key in the 400), nonnumeric, negative and non-finite values, date boundaries and invalid calendar dates, and optional notes including empty text, whitespace and invalid types. Preserve note text exactly.
- [ ] GET returns the full owned log with 200, sorted by date and then creation order descending. Test empty logs, same-day ordering and separation between Tanks. Requests cannot forge ownership fields.
- [ ] Tank list and detail expose nullable `lastWaterTestAt`, derived on read without changing the existing list order or WaterChange summary. Use one grouped query for the list and one sorted lookup for detail. Verify null and populated values.
- [ ] Tank DELETE removes owned WaterTests before removing the Tank. Test that unrelated logs survive and clean up the new collection in test fixtures where needed.
- [ ] Update the living design for the implemented model, create/list contract, summary and cascade. Update the backup runbook to say the archive and restore check cover WaterTests when present. Keep the backup script's required-collection list as it is.

## Comments

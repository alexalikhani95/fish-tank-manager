import { expect, test } from "vitest";
import { mergeHistory } from "./history";

const change = (_id: string, at: string) => ({ _id, at, percent: 20 });
const waterTest = (_id: string, at: string) => ({ _id, at, readings: {} });

test("History is newest date first, then newest entry first across both logs", () => {
  const merged = mergeHistory(
    [
      change("a5", "2026-11-02"),
      change("a2", "2026-11-02"),
      // Logged last, for an earlier day.
      change("a9", "2026-10-01"),
    ],
    [
      waterTest("a1", "2026-12-01"),
      waterTest("a6", "2026-11-02"),
      waterTest("a4", "2026-11-02"),
      waterTest("a3", "2026-09-30"),
    ],
  );
  expect(merged.map(({ type, _id }) => [type, _id])).toEqual([
    ["water test", "a1"],
    ["water test", "a6"],
    ["water change", "a5"],
    ["water test", "a4"],
    ["water change", "a2"],
    ["water change", "a9"],
    ["water test", "a3"],
  ]);
});

test("one log alone is History while the other is missing", () => {
  expect(mergeHistory([change("a1", "2026-11-02")], undefined)).toHaveLength(1);
  expect(mergeHistory(undefined, [waterTest("a1", "2026-11-02")])).toHaveLength(
    1,
  );
});

import type { WaterChange, WaterTest } from "./client";

export type HistoryEntry =
  | ({ type: "water change" } & WaterChange)
  | ({ type: "water test" } & WaterTest);

/** Both logs as one list: newest date first, then newest entry (`_id`) first. */
export function mergeHistory(
  changes: WaterChange[] = [],
  tests: WaterTest[] = [],
): HistoryEntry[] {
  const key = ({ at, _id }: HistoryEntry) => `${at} ${_id}`;
  return [
    ...changes.map((entry) => ({ type: "water change" as const, ...entry })),
    ...tests.map((entry) => ({ type: "water test" as const, ...entry })),
  ].sort((a, b) => (key(a) < key(b) ? 1 : -1));
}

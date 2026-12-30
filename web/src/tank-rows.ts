/** One Fish or Plant as typed. `key` stays with the row while others come and go. */
export type TankRow = { key: number; name: string; count: string };

let lastKey = 0;
export const newRow = (name = "", count = ""): TankRow => ({
  key: ++lastKey,
  name,
  count,
});

/** Element id of one control in a row. */
export const rowId = (
  kind: "fish" | "plants",
  key: number,
  part: "name" | "count" | "remove",
) => `tank-${kind}-${key}-${part}`;

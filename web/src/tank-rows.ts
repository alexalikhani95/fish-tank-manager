/** One Fish or Plant as typed. `key` stays with the row while others come and go. */
export type TankRow = { key: number; name: string; count: string };

let lastKey = 0;
export const newRow = (name = "", count = ""): TankRow => ({
  key: ++lastKey,
  name,
  count,
});

/** A Fish count as typed, if it is a whole number from 1 to 9999. */
export const wholeCount = (text: string) =>
  /^0*[1-9]\d{0,3}$/.test(text.trim()) ? Number(text) : undefined;

/** Element id of one control in a row. */
export const rowId = (
  kind: "fish" | "plants",
  key: number,
  part: "name" | "count" | "remove",
) => `tank-${kind}-${key}-${part}`;

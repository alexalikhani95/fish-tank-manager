import { expect, test } from "vitest";
import { readingStep } from "./reading";

test.each([
  ["ammonia", [0.125, 0.375, 0.75, 1.5]],
  ["nitrite", [0.125, 0.375, 0.75, 1.5]],
  ["nitrate", [5, 15, 30, 60]],
  ["ph", [6.4, 6.8, 7.2, 7.6]],
] as const)("%s: a boundary belongs to the lower step", (parameter, limits) => {
  expect(readingStep(parameter, 0)).toBe(1);
  expect(limits.map((limit) => readingStep(parameter, limit))).toEqual([
    1, 2, 3, 4,
  ]);
  expect(limits.map((limit) => readingStep(parameter, limit + 0.001))).toEqual([
    2, 3, 4, 5,
  ]);
  expect(readingStep(parameter, 1000)).toBe(5);
});

test("GH, KH, temperature and salinity have no step", () => {
  for (const parameter of ["gh", "kh", "temperature", "salinity"] as const)
    for (const value of [0, 7, 1000])
      expect(readingStep(parameter, value)).toBeUndefined();
});

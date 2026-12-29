import { expect, test } from "vitest";
import { toCelsius, fromCelsius, formatTemperature } from "./temperature";

test("temperature converts known points and retains round-trip precision", () => {
  expect(toCelsius(32, "F")).toBe(0);
  expect(toCelsius(77, "F")).toBe(25);
  expect(fromCelsius(100, "F")).toBe(212);
  for (const unit of ["C", "F"] as const)
    expect(fromCelsius(toCelsius(78.123456, unit), unit)).toBeCloseTo(
      78.123456,
      10,
    );
});

test("temperature display rounds only at the edge", () => {
  expect(formatTemperature(25.1234, "C")).toBe("25.1 °C");
  expect(formatTemperature(25.1234, "F")).toBe("77.2 °F");
  expect(formatTemperature(toCelsius(78.26, "F"), "F")).toBe("78.3 °F");
});

test("finite temperatures avoid overflow in intermediate conversion steps", () => {
  expect(toCelsius(1e308, "F")).toBeGreaterThan(5e307);
  expect(Number.isFinite(toCelsius(1e308, "F"))).toBe(true);
  expect(fromCelsius(5e307, "F")).toBe(9e307);
});

import { expect, test } from "vitest";
import {
  formatAmount,
  formatVolume,
  fromLitres,
  toLitres,
  volumeText,
} from "./volume";

test("volume uses exact, distinct gallon factors and retains round-trip precision", () => {
  expect(toLitres(12.5, "L")).toBe(12.5);
  expect(toLitres(10, "usGal")).toBeCloseTo(37.85411784, 10);
  expect(toLitres(10, "ukGal")).toBeCloseTo(45.4609, 10);
  expect(fromLitres(37.85411784, "usGal")).toBeCloseTo(10, 10);
  expect(fromLitres(45.4609, "ukGal")).toBeCloseTo(10, 10);
  for (const unit of ["L", "usGal", "ukGal"] as const) {
    expect(fromLitres(toLitres(12.3456789, unit), unit)).toBeCloseTo(
      12.3456789,
      12,
    );
  }
});

test("display rounds to whole units and never conflates the two gallons", () => {
  expect(formatVolume(80.25, "L")).toBe("80 L");
  expect(formatVolume(100, "usGal")).toBe("26 US gal");
  expect(formatVolume(100, "ukGal")).toBe("22 UK gal");
  expect(formatVolume(toLitres(10.25, "ukGal"), "ukGal")).toBe("10 UK gal");
});

test("a form's text keeps the volume to 12 significant digits", () => {
  expect(volumeText(80.25, "L")).toBe("80.25");
  expect(volumeText(37.85411784, "usGal")).toBe("10");
  expect(volumeText(100, "usGal")).toBe("26.4172052358");
  expect(volumeText(100, "ukGal")).toBe("21.9969248299");
});

test("amounts keep one decimal below 10 and never read as nothing", () => {
  expect(formatAmount(0.04, "L")).toBe("less than 0.1 L");
  expect(formatAmount(0.05, "L")).toBe("0.1 L");
  expect(formatAmount(8, "L")).toBe("8.0 L");
  expect(formatAmount(9.94, "L")).toBe("9.9 L");
  expect(formatAmount(9.96, "L")).toBe("10 L");
  expect(formatAmount(10.4, "L")).toBe("10 L");
  expect(formatAmount(toLitres(2.5, "usGal"), "usGal")).toBe("2.5 US gal");
  expect(formatAmount(toLitres(12.4, "ukGal"), "ukGal")).toBe("12 UK gal");
});

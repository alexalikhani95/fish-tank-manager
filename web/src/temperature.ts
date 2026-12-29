import type { User } from "./session";

type TemperatureUnit = User["temperatureUnit"];
export const toCelsius = (value: number, unit: TemperatureUnit) =>
  unit === "F" ? ((value - 32) / 9) * 5 : value;
export const fromCelsius = (value: number, unit: TemperatureUnit) =>
  unit === "F" ? (value / 5) * 9 + 32 : value;
/** The stored temperature as exact text; °F drops floating-point noise. */
export const temperatureText = (celsius: number, unit: TemperatureUnit) =>
  String(
    unit === "F" ? Number(fromCelsius(celsius, unit).toPrecision(12)) : celsius,
  );
export const formatTemperature = (celsius: number, unit: TemperatureUnit) =>
  `${fromCelsius(celsius, unit).toFixed(1)} °${unit}`;

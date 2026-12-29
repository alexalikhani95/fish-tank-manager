import type { User } from "./session";

type TemperatureUnit = User["temperatureUnit"];
export const toCelsius = (value: number, unit: TemperatureUnit) =>
  unit === "F" ? ((value - 32) / 9) * 5 : value;
export const fromCelsius = (value: number, unit: TemperatureUnit) =>
  unit === "F" ? (value / 5) * 9 + 32 : value;
export const formatTemperature = (celsius: number, unit: TemperatureUnit) =>
  `${fromCelsius(celsius, unit).toFixed(1)} °${unit}`;

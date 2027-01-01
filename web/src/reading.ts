import type { WaterTest } from "./client";
import { PARAMETERS, parameterKeys, type Parameter } from "./parameters";
import type { User } from "./session";
import { formatTemperature } from "./temperature";

// The highest value of steps 1 to 4; anything above is step 5.
const nitrogen = [0.125, 0.375, 0.75, 1.5];
const limits: Partial<Record<Parameter, number[]>> = {
  ammonia: nitrogen,
  nitrite: nitrogen,
  nitrate: [5, 15, 30, 60],
  ph: [6.4, 6.8, 7.2, 7.6],
};

/**
 * The colour step of a canonical value, 1 (low) to 5 (high), or undefined for a
 * Parameter without colours. The colour is `var(--color-<parameter>-<step>)`.
 */
export function readingStep(parameter: Parameter, value: number) {
  const steps = limits[parameter];
  return steps && steps.filter((limit) => value > limit).length + 1;
}

/** The Readings a WaterTest has, in the Parameters' order. */
export const tested = (readings: WaterTest["readings"]) =>
  parameterKeys.flatMap((key) => {
    const value = readings[key];
    return value === undefined ? [] : [{ key, value }];
  });

/** A canonical value as shown: rounded, with its unit. */
export const formatReading = (
  parameter: Parameter,
  value: number,
  temperatureUnit: User["temperatureUnit"],
) =>
  parameter === "temperature"
    ? formatTemperature(value, temperatureUnit)
    : `${value.toFixed(PARAMETERS[parameter].decimals)} ${PARAMETERS[parameter].unit}`;

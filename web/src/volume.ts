import type { User } from "./session";

type VolumeUnit = User["volumeUnit"];
const litresPerUnit = { L: 1, usGal: 3.785411784, ukGal: 4.54609 };
export const volumeLabels = { L: "L", usGal: "US gal", ukGal: "UK gal" };
export const toLitres = (volume: number, unit: VolumeUnit) =>
  volume * litresPerUnit[unit];
export const fromLitres = (volume: number, unit: VolumeUnit) =>
  volume / litresPerUnit[unit];
/** Stored litres as input text, exact but for floating-point noise. */
export const volumeText = (litres: number, unit: VolumeUnit) =>
  String(Number(fromLitres(litres, unit).toPrecision(12)));
// Only display rounds (lld.md → Unit conversion); stored litres keep full precision.
export const formatVolume = (litres: number, unit: VolumeUnit) =>
  `${Math.round(fromLitres(litres, unit))} ${volumeLabels[unit]}`;
/** An amount of water, such as what a WaterChange replaced: finer than a Volume. */
export function formatAmount(litres: number, unit: VolumeUnit) {
  const amount = fromLitres(litres, unit);
  const tenths = Math.round(amount * 10) / 10;
  const shown =
    tenths === 0
      ? "less than 0.1"
      : tenths < 10
        ? tenths.toFixed(1)
        : Math.round(amount);
  return `${shown} ${volumeLabels[unit]}`;
}

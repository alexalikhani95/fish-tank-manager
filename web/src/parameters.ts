export const PARAMETERS = {
  ammonia: { label: "Ammonia", unit: "ppm", decimals: 2 },
  nitrite: { label: "Nitrite", unit: "ppm", decimals: 2 },
  nitrate: { label: "Nitrate", unit: "ppm", decimals: 0 },
  ph: { label: "pH", unit: "—", decimals: 1 },
  gh: { label: "GH", unit: "°dH", decimals: 0 },
  kh: { label: "KH", unit: "°dH", decimals: 0 },
  temperature: { label: "Temperature", unit: "°C", decimals: 1 },
  salinity: { label: "Salinity", unit: "SG", decimals: 3 },
} as const;

export type Parameter = keyof typeof PARAMETERS;
export const parameterKeys = Object.keys(PARAMETERS) as Parameter[];

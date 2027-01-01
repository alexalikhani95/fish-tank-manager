import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { waterTestsQuery, type WaterTest } from "../client";
import { formatDay } from "../day";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import type { User } from "../session";
import { fromCelsius } from "../temperature";

// The Parameter last picked on a Trend, kept while an edit form replaces Tank
// detail. Opening another Tank forgets it.
let picked: { tankId: string; parameter: Parameter } | undefined;

/** Nothing until the log has loaded with a WaterTest: History says why. */
export function WaterTestTrend({
  tankId,
  temperatureUnit,
}: {
  tankId: string;
  temperatureUnit: User["temperatureUnit"];
}) {
  const { data: tests } = useQuery(waterTestsQuery(tankId));
  useEffect(() => {
    if (picked?.tankId !== tankId) picked = undefined;
  }, [tankId]);
  if (!tests?.length) return null;
  return (
    <TrendChart
      tests={tests}
      temperatureUnit={temperatureUnit}
      initial={picked?.tankId === tankId ? picked.parameter : undefined}
      onPick={(parameter) => {
        picked = { tankId, parameter };
      }}
    />
  );
}

function TrendChart({
  tests,
  temperatureUnit,
  initial,
  onPick,
}: {
  tests: WaterTest[];
  temperatureUnit: User["temperatureUnit"];
  /** The Parameter to open on, if it still has Readings. */
  initial?: Parameter;
  onPick: (parameter: Parameter) => void;
}) {
  const available = parameterKeys.filter((key) =>
    tests.some((test) => test.readings[key] !== undefined),
  );
  const [selection, setSelection] = useState<Parameter | undefined>(() =>
    initial && available.includes(initial)
      ? initial
      : parameterKeys.find((key) => tests[0]?.readings[key] !== undefined),
  );
  const parameter =
    selection && available.includes(selection)
      ? selection
      : parameterKeys.find((key) => tests[0]?.readings[key] !== undefined);
  if (!parameter) return null;

  const { label, decimals } = PARAMETERS[parameter];
  const unit =
    parameter === "temperature"
      ? `°${temperatureUnit}`
      : PARAMETERS[parameter].unit;
  const formatValue = (value: number) => value.toFixed(decimals);
  // The shared list is newest first, including creation order on the same day.
  const points = tests
    .slice()
    .reverse()
    .filter((test) => test.readings[parameter] !== undefined)
    .map((test) => ({
      at: test.at,
      value:
        parameter === "temperature"
          ? fromCelsius(test.readings[parameter]!, temperatureUnit)
          : test.readings[parameter]!,
    }));

  return (
    <section aria-label="Water test trend" className="mt-8 min-w-0">
      <h2 className="mb-4 text-xl font-semibold">Water test trend</h2>
      <label htmlFor="trend-parameter" className="mb-1 block font-medium">
        Parameter
      </label>
      <select
        id="trend-parameter"
        value={parameter}
        onChange={(event) => {
          const parameter = event.target.value as Parameter;
          setSelection(parameter);
          onPick(parameter);
        }}
        className="mb-4 min-h-11 w-full rounded-md border border-pebble bg-white px-3 text-base focus-visible:outline-2 focus-visible:outline-deep-blue"
      >
        {available.map((key) => (
          <option key={key} value={key}>
            {PARAMETERS[key].label}
          </option>
        ))}
      </select>
      <p className="mb-2 text-sm text-slate">
        {label} ({unit})
      </p>
      <ResponsiveContainer width="100%" height={280} minWidth={0}>
        <LineChart data={points} margin={{ top: 12, right: 16, bottom: 8 }}>
          <CartesianGrid stroke="var(--color-mist)" strokeDasharray="3 3" />
          <XAxis
            dataKey="at"
            tickFormatter={formatDay}
            minTickGap={24}
            padding={{ left: 12, right: 12 }}
            tick={{ fontSize: 12 }}
          />
          <YAxis
            tickFormatter={formatValue}
            width={64}
            tick={{ fontSize: 12 }}
          />
          <Tooltip
            labelFormatter={(value) => formatDay(String(value))}
            formatter={(value) => [
              `${formatValue(Number(value))} ${unit}`,
              label,
            ]}
          />
          <Line
            dataKey="value"
            name={label}
            type="linear"
            stroke="var(--color-ink)"
            strokeWidth={2}
            isAnimationActive={false}
            dot={({ cx, cy, payload }) => (
              <circle
                key={`${payload.at}-${cx}`}
                cx={cx}
                cy={cy}
                r={5}
                fill="var(--color-deep-blue)"
                role="img"
                aria-label={`${formatDay(payload.at)}: ${formatValue(payload.value)} ${unit}`}
              />
            )}
          />
        </LineChart>
      </ResponsiveContainer>
    </section>
  );
}

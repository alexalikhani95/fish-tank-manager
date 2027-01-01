import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { ChevronDown } from "lucide-react";
import { waterChangesQuery, waterTestsQuery, type WaterTest } from "../client";
import { formatDay } from "../day";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import { readingStep } from "../reading";
import type { User } from "../session";
import { fromCelsius } from "../temperature";

// The Parameter last picked on a Trend, kept while an edit form replaces Tank
// detail. Opening another Tank forgets it.
let picked: { tankId: string; parameter: Parameter } | undefined;

/** The chart's times are the UTC midnights of calendar days. */
const formatTime = (time: number) =>
  formatDay(new Date(time).toISOString().slice(0, 10));

/** Nothing until the log has loaded with a WaterTest: History says why. */
export function WaterTestTrend({
  tankId,
  temperatureUnit,
}: {
  tankId: string;
  temperatureUnit: User["temperatureUnit"];
}) {
  const { data: tests } = useQuery(waterTestsQuery(tankId));
  const { data: changes = [] } = useQuery(waterChangesQuery(tankId));
  useEffect(() => {
    if (picked?.tankId !== tankId) picked = undefined;
  }, [tankId]);
  if (!tests?.length) return null;
  return (
    <TrendChart
      tankId={tankId}
      tests={tests}
      changeDays={[...new Set(changes.map(({ at }) => at))]}
      temperatureUnit={temperatureUnit}
    />
  );
}

function TrendChart({
  tankId,
  tests,
  changeDays,
  temperatureUnit,
}: {
  tankId: string;
  tests: WaterTest[];
  /** The days with a WaterChange, each once. */
  changeDays: string[];
  temperatureUnit: User["temperatureUnit"];
}) {
  const available = parameterKeys.filter((key) =>
    tests.some((test) => test.readings[key] !== undefined),
  );
  const newest = parameterKeys.find(
    (key) => tests[0]?.readings[key] !== undefined,
  );
  const [selection, setSelection] = useState<Parameter | undefined>(() => {
    const last = picked?.tankId === tankId ? picked.parameter : undefined;
    return last && available.includes(last) ? last : newest;
  });
  const parameter =
    selection && available.includes(selection) ? selection : newest;
  if (!parameter) return null;

  const { label, decimals } = PARAMETERS[parameter];
  const unit =
    parameter === "temperature"
      ? `°${temperatureUnit}`
      : PARAMETERS[parameter].unit;
  const formatValue = (value: number) => value.toFixed(decimals);
  // pH has no unit: its dash is noise where it is seen.
  const shownUnit = unit === "—" ? "" : unit;
  // The shared list is newest first, including creation order on the same day.
  const points = tests
    .slice()
    .reverse()
    .flatMap(({ _id, at, readings }) => {
      const stored = readings[parameter];
      if (stored === undefined) return [];
      const step = readingStep(parameter, stored);
      return {
        _id,
        at,
        time: Date.parse(at),
        value:
          parameter === "temperature"
            ? fromCelsius(stored, temperatureUnit)
            : stored,
        color: step
          ? `var(--color-${parameter}-${step})`
          : "var(--color-deep-blue)",
      };
    });
  const markers = changeDays.filter(
    (at) => at >= points[0].at && at <= points[points.length - 1].at,
  );
  const axis = {
    stroke: "var(--color-slate)",
    tick: { fontSize: 12, fill: "var(--color-slate)" },
  };

  return (
    <section
      aria-label="Water test trend"
      className="mt-8 min-w-0 rounded-2xl bg-white p-4"
    >
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">Trend</h2>
        <div className="relative min-w-0">
          <select
            aria-label="Parameter"
            value={parameter}
            onChange={(event) => {
              const parameter = event.target.value as Parameter;
              setSelection(parameter);
              picked = { tankId, parameter };
            }}
            className="picker min-h-11 w-full cursor-pointer rounded-full bg-pale-blue pr-10 pl-4 text-base font-semibold text-deep-blue hover:bg-pale-blue/70 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-deep-blue"
          >
            {available.map((key) => (
              <option key={key} value={key}>
                {PARAMETERS[key].label}
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden
            className="pointer-events-none absolute top-1/2 right-3.5 size-4 -translate-y-1/2 text-deep-blue"
          />
        </div>
      </div>
      <p className="mb-2 text-sm text-slate">
        {shownUnit ? `${label} (${shownUnit})` : label}
      </p>
      <ResponsiveContainer width="100%" height={240} minWidth={0}>
        <LineChart data={points} margin={{ top: 12, right: 16 }}>
          <CartesianGrid stroke="var(--color-mist)" vertical={false} />
          <XAxis
            {...axis}
            dataKey="time"
            type="number"
            scale="time"
            domain={["dataMin", "dataMax"]}
            ticks={[...new Set(points.map(({ time }) => time))]}
            tickFormatter={formatTime}
            interval="preserveStartEnd"
            minTickGap={24}
            padding={{ left: 12, right: 12 }}
          />
          <YAxis {...axis} tickFormatter={formatValue} width={48} />
          {markers.map((at) => (
            <ReferenceLine
              key={at}
              x={Date.parse(at)}
              stroke="var(--color-deep-blue)"
              strokeWidth={2}
              strokeDasharray="5 4"
            />
          ))}
          <Tooltip
            isAnimationActive={false}
            cursor={false}
            // Same-day Readings share a position, so the default content would
            // show only one of them.
            content={({ active, label: time }) =>
              active && (
                <div className="rounded-md border border-mist bg-white px-3 py-2 text-sm">
                  <p className="text-slate">{formatTime(Number(time))}</p>
                  {points
                    .filter((point) => point.time === time)
                    .map(({ _id, value }) => (
                      <p key={_id} className="font-semibold">
                        {`${formatValue(value)} ${shownUnit}`.trim()}
                      </p>
                    ))}
                </div>
              )
            }
          />
          <Line
            dataKey="value"
            name={label}
            type="linear"
            stroke="var(--color-ink)"
            strokeWidth={2}
            isAnimationActive={false}
            // The default hover dot would cover the Reading's colour.
            activeDot={false}
            dot={({ cx, cy, payload }) => (
              <circle
                key={payload._id}
                cx={cx}
                cy={cy}
                r={5}
                fill={payload.color}
                stroke="var(--color-ink)"
                strokeWidth={2}
                role="img"
                aria-label={`${formatDay(payload.at)}: ${formatValue(payload.value)} ${unit}`}
              />
            )}
          />
        </LineChart>
      </ResponsiveContainer>
      {markers.length > 0 && (
        <p className="mt-2 text-sm text-slate">
          Dashed lines are water changes.
        </p>
      )}
    </section>
  );
}

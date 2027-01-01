import { useQuery } from "@tanstack/react-query";
import { waterTestsQuery } from "../client";
import { formatDayAgo } from "../day";
import { PARAMETERS } from "../parameters";
import { formatReading, readingStep, tested } from "../reading";
import type { User } from "../session";

/** The newest WaterTest's Readings. Nothing until the log loads: History says why. */
export function LatestWaterTest({
  tankId,
  temperatureUnit,
}: {
  tankId: string;
  temperatureUnit: User["temperatureUnit"];
}) {
  const { data: tests } = useQuery(waterTestsQuery(tankId));
  if (!tests) return null;
  const latest = tests[0];
  const readings = latest
    ? tested(latest.readings).map(({ key, value }) => ({
        key,
        label: PARAMETERS[key].label,
        text: formatReading(key, value, temperatureUnit),
        step: readingStep(key, value),
      }))
    : [];
  const tiles = readings.filter(({ step }) => step);
  const plain = readings.filter(({ step }) => !step);
  return (
    <section aria-labelledby="latest-water-test" className="mb-6">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
        <h2 id="latest-water-test" className="text-xl font-semibold">
          Latest water test
        </h2>
        {latest && (
          <p className="text-sm text-slate">{formatDayAgo(latest.at)}</p>
        )}
      </div>
      {!latest && (
        <p className="rounded-md bg-white p-4">No water tests yet.</p>
      )}
      {tiles.length > 0 && (
        <dl className="grid grid-cols-[repeat(auto-fill,minmax(4.75rem,1fr))] gap-2">
          {tiles.map(({ key, label, text, step }) => {
            const [value, unit] = text.split(" ");
            return (
              <div
                key={key}
                className="flex flex-col-reverse justify-end overflow-hidden rounded-2xl bg-white pb-2"
              >
                <dt className="px-2.5 text-sm text-slate">{label}</dt>
                <dd className="font-heading text-xl font-semibold">
                  <span
                    aria-hidden
                    className="mb-1.5 block h-6"
                    style={{ background: `var(--color-${key}-${step})` }}
                  />
                  <span className="px-2.5">{value}</span>
                  {/* Seen in the History; there is no room for it here. */}
                  {unit !== "—" && <span className="sr-only"> {unit}</span>}
                </dd>
              </div>
            );
          })}
        </dl>
      )}
      {plain.length > 0 && (
        <dl className="mt-2.5 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {plain.map(({ key, label, text }) => (
            <div key={key} className="flex gap-1">
              <dt className="text-slate">{label}</dt>
              <dd className="font-semibold">{text}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}

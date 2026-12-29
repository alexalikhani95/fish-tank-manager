import { useQuery } from "@tanstack/react-query";
import { useOutletContext } from "react-router";
import { waterTestsQuery } from "../client";
import type { User } from "../session";
import { PARAMETERS, parameterKeys } from "../parameters";
import { formatTemperature } from "../temperature";
import { formatDay } from "../day";
import { Unavailable } from "../components/unavailable";
import { WaterTestTrend } from "./water-test-trend";

export function WaterTestLog({ tankId }: { tankId: string }) {
  const user = useOutletContext<User>();
  const log = useQuery(waterTestsQuery(tankId));
  if (!log.data) {
    if (log.isPending) return <p role="status">Loading water tests…</p>;
    return (
      <Unavailable what="the water tests" retry={() => void log.refetch()} />
    );
  }
  if (log.data.length === 0)
    return (
      <div className="rounded-md bg-muted p-4">
        <p className="font-semibold">No water tests yet.</p>
        <p>Use “Log water test” to record the first one.</p>
      </div>
    );
  return (
    <>
      <ul aria-label="Water test log" className="space-y-3">
        {log.data.map((test) => (
          <li
            key={test._id}
            className="rounded-md border border-input bg-white p-4"
          >
            <p className="font-semibold">{formatDay(test.at)}</p>
            <dl className="mt-2 space-y-1">
              {parameterKeys
                .filter((key) => test.readings[key] !== undefined)
                .map((key) => {
                  const value = test.readings[key]!;
                  return (
                    <div key={key} className="flex flex-wrap gap-x-1">
                      <dt>{PARAMETERS[key].label}: </dt>
                      <dd>
                        {key === "temperature"
                          ? formatTemperature(value, user.temperatureUnit)
                          : `${value.toFixed(PARAMETERS[key].decimals)} ${PARAMETERS[key].unit}`}
                      </dd>
                    </div>
                  );
                })}
            </dl>
            {test.note && (
              <p className="mt-1 break-words whitespace-pre-wrap text-muted-foreground">
                {test.note}
              </p>
            )}
          </li>
        ))}
      </ul>
      <WaterTestTrend tests={log.data} temperatureUnit={user.temperatureUnit} />
    </>
  );
}

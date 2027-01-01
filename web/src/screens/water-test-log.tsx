import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link, useOutletContext } from "react-router";
import { waterTestsQuery, type WaterTest } from "../client";
import type { User } from "../session";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import { formatTemperature, temperatureText } from "../temperature";
import { formatDay } from "../day";
import { Unavailable } from "../components/unavailable";
import { DeletedMessage, DeleteLogEntry } from "../components/delete-log-entry";
import { Button } from "../components/ui/button";
import { WaterTestTrend } from "./water-test-trend";

// The Parameter last picked on a Trend, kept while an edit form replaces Tank
// detail. Opening another Tank forgets it.
let picked: { tankId: string; parameter: Parameter } | undefined;

export function WaterTestLog({ tankId }: { tankId: string }) {
  const user = useOutletContext<User>();
  const log = useQuery(waterTestsQuery(tankId));
  const [selected, setSelected] = useState<WaterTest | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (picked?.tankId !== tankId) picked = undefined;
  }, [tankId]);
  if (!log.data) {
    if (log.isPending) return <p role="status">Loading water tests…</p>;
    return (
      <Unavailable what="the water tests" retry={() => void log.refetch()} />
    );
  }
  const tested = (test: WaterTest) =>
    parameterKeys.filter((key) => test.readings[key] !== undefined);
  const format = (test: WaterTest, key: Parameter) => {
    const value = test.readings[key]!;
    return key === "temperature"
      ? formatTemperature(value, user.temperatureUnit)
      : `${value.toFixed(PARAMETERS[key].decimals)} ${PARAMETERS[key].unit}`;
  };
  // Same-day entries can round to the same text; exact values tell them apart.
  const formatExact = (test: WaterTest, key: Parameter) => {
    const value = test.readings[key]!;
    return key === "temperature"
      ? `${temperatureText(value, user.temperatureUnit)} °${user.temperatureUnit}`
      : `${value} ${PARAMETERS[key].unit}`;
  };
  const summary = (test: WaterTest, formatReading = format) =>
    tested(test)
      .map((key) => `${PARAMETERS[key].label} ${formatReading(test, key)}`)
      .join(", ");
  return (
    <>
      {message && <DeletedMessage>{message}</DeletedMessage>}
      {log.data.length === 0 ? (
        <div className="rounded-md bg-white p-4">
          <p className="font-semibold">No water tests yet.</p>
          <p>Use “Log water test” to record the first one.</p>
        </div>
      ) : (
        <>
          <ul aria-label="Water test log" className="space-y-3">
            {log.data.map((test) => {
              const context = `${formatDay(test.at)}, ${summary(test)}${test.note ? `, ${test.note}` : ""}`;
              return (
                <li
                  key={test._id}
                  className="rounded-md border border-mist bg-white p-4"
                >
                  <p className="font-semibold">{formatDay(test.at)}</p>
                  <dl className="mt-2 space-y-1">
                    {tested(test).map((key) => (
                      <div key={key} className="flex flex-wrap gap-x-1">
                        <dt>{PARAMETERS[key].label}: </dt>
                        <dd>{format(test, key)}</dd>
                      </div>
                    ))}
                  </dl>
                  {test.note && (
                    <p className="mt-1 break-words whitespace-pre-wrap text-slate">
                      {test.note}
                    </p>
                  )}
                  <div className="mt-3 flex flex-wrap gap-4">
                    <Link
                      to={`/tanks/${tankId}/water-test?id=${test._id}`}
                      aria-label={`Edit water test: ${context}`}
                      className="inline-flex min-h-11 items-center"
                    >
                      Edit
                    </Link>
                    <Button
                      type="button"
                      variant="delete"
                      aria-label={`Delete water test: ${context}`}
                      onClick={() => {
                        setMessage("");
                        setSelected(test);
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
          <WaterTestTrend
            tests={log.data}
            temperatureUnit={user.temperatureUnit}
            initial={picked?.tankId === tankId ? picked.parameter : undefined}
            onPick={(parameter) => {
              picked = { tankId, parameter };
            }}
          />
        </>
      )}
      {selected && (
        <DeleteLogEntry
          tankId={tankId}
          path={`tanks/${tankId}/water-tests/${selected._id}`}
          label="water test"
          onClose={() => setSelected(null)}
          onComplete={(message) => {
            setSelected(null);
            setMessage(message);
          }}
        >
          <p>
            {formatDay(selected.at)} — {summary(selected, formatExact)}
          </p>
          {selected.note && <p>{selected.note}</p>}
        </DeleteLogEntry>
      )}
    </>
  );
}

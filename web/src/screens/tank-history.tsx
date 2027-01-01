import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Droplet, Ellipsis, TestTube } from "lucide-react";
import { Link, useOutletContext } from "react-router";
import { waterChangesQuery, waterTestsQuery } from "../client";
import type { User } from "../session";
import { mergeHistory, type HistoryEntry } from "../history";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import { formatReading, readingStep } from "../reading";
import { temperatureText } from "../temperature";
import { formatDay } from "../day";
import { formatAmount } from "../volume";
import { Unavailable } from "../components/unavailable";
import { DeletedMessage, DeleteLogEntry } from "../components/delete-log-entry";
import { Button } from "../components/ui/button";
import { buttonClass } from "../components/ui/button-class";

/** The Readings a WaterTest has, in the Parameters' order. */
const tested = ({ readings }: HistoryEntry & { type: "water test" }) =>
  parameterKeys.flatMap((key) => {
    const value = readings[key];
    return value === undefined ? [] : [{ key, value }];
  });

/** A Tank's WaterChanges and WaterTests in one list. */
export function TankHistory({
  tankId,
  volumeLitres,
}: {
  tankId: string;
  volumeLitres: number;
}) {
  const user = useOutletContext<User>();
  const changes = useQuery(waterChangesQuery(tankId));
  const tests = useQuery(waterTestsQuery(tankId));
  const [selected, setSelected] = useState<HistoryEntry | null>(null);
  const [message, setMessage] = useState("");
  const entries = mergeHistory(changes.data, tests.data);
  // Derived from the Tank's current Volume, never stored.
  const amount = (percent: number) =>
    formatAmount((volumeLitres * percent) / 100, user.volumeUnit);
  const details = (entry: HistoryEntry) => {
    if (entry.type === "water change")
      return `${formatDay(entry.at)} — ${entry.percent}% replaced (${amount(entry.percent)})`;
    // Same-day entries can round to the same text; exact values tell them apart.
    const exact = (key: Parameter, value: number) =>
      key === "temperature"
        ? `${temperatureText(value, user.temperatureUnit)} °${user.temperatureUnit}`
        : `${value} ${PARAMETERS[key].unit}`;
    return `${formatDay(entry.at)} — ${tested(entry)
      .map(({ key, value }) => `${PARAMETERS[key].label} ${exact(key, value)}`)
      .join(", ")}`;
  };
  return (
    <section className="mt-8">
      <h2 id="history" className="mb-2 text-xl font-semibold">
        History
      </h2>
      {message && <DeletedMessage>{message}</DeletedMessage>}
      <div className="space-y-3">
        {[
          { log: changes, name: "water changes" },
          { log: tests, name: "water tests" },
        ].map(({ log, name }) =>
          log.data ? null : log.isPending ? (
            <p key={name} role="status" className="rounded-md bg-white p-4">
              Loading {name}…
            </p>
          ) : (
            <Unavailable
              key={name}
              what={`the ${name}`}
              retry={() => void log.refetch()}
            />
          ),
        )}
        {entries.length > 0 ? (
          <ul
            aria-labelledby="history"
            className="divide-y divide-mist rounded-2xl bg-white"
          >
            {entries.map((entry) => (
              <Entry
                key={entry._id}
                tankId={tankId}
                entry={entry}
                amount={amount}
                temperatureUnit={user.temperatureUnit}
                onDelete={() => {
                  setMessage("");
                  setSelected(entry);
                }}
              />
            ))}
          </ul>
        ) : (
          changes.data &&
          tests.data && (
            <p className="rounded-md bg-white p-4">
              No water changes or water tests yet.
            </p>
          )
        )}
      </div>
      {selected && (
        <DeleteLogEntry
          tankId={tankId}
          path={`tanks/${tankId}/${selected.type.replace(" ", "-")}s/${selected._id}`}
          label={selected.type}
          onClose={() => setSelected(null)}
          onComplete={(message) => {
            setSelected(null);
            setMessage(message);
          }}
        >
          <p>{details(selected)}</p>
          {selected.note && <p>{selected.note}</p>}
        </DeleteLogEntry>
      )}
    </section>
  );
}

function Entry({
  tankId,
  entry,
  amount,
  temperatureUnit,
  onDelete,
}: {
  tankId: string;
  entry: HistoryEntry;
  amount: (percent: number) => string;
  temperatureUnit: User["temperatureUnit"];
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const day = formatDay(entry.at);
  const isChange = entry.type === "water change";
  const summary = isChange
    ? `${entry.percent}% replaced`
    : tested(entry)
        .map(
          ({ key, value }) =>
            `${PARAMETERS[key].label} ${formatReading(key, value, temperatureUnit)}`,
        )
        .join(", ");
  const context = `${day}, ${summary}${entry.note ? `, ${entry.note}` : ""}`;
  const Icon = isChange ? Droplet : TestTube;
  return (
    <li className="grid grid-cols-[2.25rem_minmax(0,1fr)_2.75rem] gap-x-3 p-3.5">
      <span className="grid size-9 place-items-center rounded-xl bg-pale-blue text-deep-blue">
        <Icon aria-hidden size={19} />
      </span>
      <div>
        <p className="font-semibold">{isChange ? summary : "Water test"}</p>
        <p className="text-sm text-slate">
          <span>{day}</span>
          {isChange && `, ${amount(entry.percent)}`}
        </p>
        {!isChange && (
          <dl className="mt-1 flex flex-wrap gap-x-3 gap-y-1 text-sm">
            {tested(entry).map(({ key, value }) => {
              const step = readingStep(key, value);
              return (
                <div key={key} className="flex items-center gap-1">
                  {step && (
                    <span
                      aria-hidden
                      className="size-3 shrink-0 rounded-sm"
                      style={{ background: `var(--color-${key}-${step})` }}
                    />
                  )}
                  <dt>{PARAMETERS[key].label}: </dt>
                  {/* pH has no unit: its dash is noise here. */}
                  <dd>
                    {formatReading(key, value, temperatureUnit).replace(
                      " —",
                      "",
                    )}
                  </dd>
                </div>
              );
            })}
          </dl>
        )}
        {entry.note && (
          <p className="mt-1 break-words whitespace-pre-wrap">{entry.note}</p>
        )}
      </div>
      <button
        type="button"
        aria-label={`More for ${context}`}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="-mt-1 grid size-11 place-items-center rounded-full text-slate focus-visible:outline-2 focus-visible:outline-deep-blue"
      >
        <Ellipsis aria-hidden size={20} />
      </button>
      {open && (
        <div className="col-span-2 col-start-2 mt-3 flex flex-wrap gap-3">
          <Link
            to={`/tanks/${tankId}/${entry.type.replace(" ", "-")}?id=${entry._id}`}
            aria-label={`Edit ${entry.type}: ${context}`}
            className={buttonClass("secondary")}
          >
            Edit
          </Link>
          <Button
            type="button"
            variant="delete"
            aria-label={`Delete ${entry.type}: ${context}`}
            onClick={onDelete}
          >
            Delete
          </Button>
        </div>
      )}
    </li>
  );
}

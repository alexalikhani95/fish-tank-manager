import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { waterChangesQuery, type WaterChange } from "../client";
import { formatDay } from "../day";
import { Unavailable } from "../components/unavailable";
import { DeleteLogEntry } from "../components/delete-log-entry";
import { Button } from "../components/ui/button";

// The deleted row held focus, so its confirmation takes it over.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

export function WaterChangeLog({ tankId }: { tankId: string }) {
  const log = useQuery(waterChangesQuery(tankId));
  const [selected, setSelected] = useState<WaterChange | null>(null);
  const [message, setMessage] = useState("");
  if (!log.data) {
    if (log.isPending) return <p role="status">Loading water changes…</p>;
    return (
      <Unavailable what="the water changes" retry={() => void log.refetch()} />
    );
  }
  return (
    <>
      {message && (
        <p
          ref={focusOnMount}
          tabIndex={-1}
          role="status"
          className="mb-4 rounded-md bg-muted p-4"
        >
          {message}
        </p>
      )}
      {log.data.length === 0 ? (
        <div className="rounded-md bg-muted p-4">
          <p className="font-semibold">No water changes yet.</p>
          <p>Use “Log water change” to record the first one.</p>
        </div>
      ) : (
        <ul aria-label="Water change log" className="space-y-3">
          {log.data.map((change) => {
            const context = `${formatDay(change.at)}, ${change.percent}% replaced${change.note ? `, ${change.note}` : ""}`;
            return (
              <li
                key={change._id}
                className="rounded-md border border-input bg-white p-4"
              >
                <p className="flex flex-wrap justify-between gap-x-4">
                  <span className="font-semibold">{formatDay(change.at)}</span>
                  <span>{change.percent}% replaced</span>
                </p>
                {change.note && (
                  <p className="mt-1 break-words whitespace-pre-wrap text-muted-foreground">
                    {change.note}
                  </p>
                )}
                <div className="mt-3 flex flex-wrap gap-4">
                  <Link
                    to={`/tanks/${tankId}/water-change?id=${change._id}`}
                    aria-label={`Edit water change: ${context}`}
                    className="inline-flex min-h-11 items-center"
                  >
                    Edit
                  </Link>
                  <Button
                    type="button"
                    aria-label={`Delete water change: ${context}`}
                    onClick={() => {
                      setMessage("");
                      setSelected(change);
                    }}
                  >
                    Delete
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {selected && (
        <DeleteLogEntry
          tankId={tankId}
          path={`tanks/${tankId}/water-changes/${selected._id}`}
          label="water change"
          onClose={() => setSelected(null)}
          onComplete={(message) => {
            setSelected(null);
            setMessage(message);
          }}
        >
          <p>
            {formatDay(selected.at)} — {selected.percent}% replaced
          </p>
          {selected.note && <p>{selected.note}</p>}
        </DeleteLogEntry>
      )}
    </>
  );
}

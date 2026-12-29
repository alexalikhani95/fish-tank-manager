import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useParams, useSearchParams } from "react-router";
import {
  session,
  tankQuery,
  waterChangesQuery,
  refreshTankLogs,
  useOnline,
  type WaterChange,
} from "../client";
import { ApiError } from "../session";
import { localToday } from "../day";
import { Button } from "../components/ui/button";
import { Field } from "../components/field";
import { TankError } from "../components/tank-error";
import { Unavailable } from "../components/unavailable";
import { Title } from "../components/title";

export function LogWaterChangeRoute() {
  const { tankId = "" } = useParams();
  const [search] = useSearchParams();
  const entryId = search.get("id");
  return (
    <LogWaterChange
      key={`${tankId}:${entryId ?? "new"}`}
      tankId={tankId}
      entryId={entryId}
    />
  );
}

function LogWaterChange({
  tankId,
  entryId,
}: {
  tankId: string;
  entryId: string | null;
}) {
  const tank = useQuery(tankQuery(tankId));
  if (tank.data)
    return entryId !== null ? (
      <EditWaterChange
        tankId={tankId}
        name={tank.data.name}
        entryId={entryId}
      />
    ) : (
      <WaterChangeForm tankId={tankId} name={tank.data.name} />
    );
  if (tank.isPending) return <p role="status">Loading Tank…</p>;
  return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
}

function EditWaterChange({
  tankId,
  name,
  entryId,
}: {
  tankId: string;
  name: string;
  entryId: string;
}) {
  // Open the form only from a log fetched since this screen mounted: a cached one
  // may hold old values, or lack the entry. Once open, it stays open through later
  // failed refetches. isFetchedAfterMount alone is also true after a failed fetch.
  const log = useQuery({
    ...waterChangesQuery(tankId),
    refetchOnMount: "always",
  });
  const [opened, setOpened] = useState(false);
  if (!opened && log.isFetchedAfterMount && log.isSuccess) setOpened(true);
  const entry = log.data?.find((change) => change._id === entryId);
  if (opened && entry)
    return <WaterChangeForm tankId={tankId} name={name} entry={entry} />;
  if (log.isFetching) return <p role="status">Loading water changes…</p>;
  if (log.isError)
    return (
      <Unavailable what="the water changes" retry={() => void log.refetch()} />
    );
  return (
    <section>
      <Title>Water change unavailable</Title>
      <p>This water change is no longer available.</p>
      <Link to={`/tanks/${tankId}`}>Back to Tank</Link>
    </section>
  );
}

function WaterChangeForm({
  tankId,
  name,
  entry,
}: {
  tankId: string;
  name: string;
  entry?: WaterChange;
}) {
  const online = useOnline();
  const navigate = useNavigate();
  // Values live only in this form's memory: kept on failure and while offline,
  // never persisted or replayed (lld.md → Server state).
  const [at, setAt] = useState(entry?.at ?? localToday);
  const [percent, setPercent] = useState(entry ? String(entry.percent) : "");
  const [note, setNote] = useState(entry?.note ?? "");
  const [checked, setChecked] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  // Compare with the values first shown, not a later background refetch.
  const [original] = useState(entry);
  // Once a save may have been recorded, the first values no longer tell us what
  // the server holds: send every field, and never go back to a partial patch.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const sendAll = !original || unconfirmed;
  const patch = {
    ...(sendAll || at !== original.at ? { at } : {}),
    ...(sendAll || Number(percent) !== original.percent
      ? { percent: Number(percent) }
      : {}),
    // Creating omits an empty note; editing sends "" to clear one.
    ...((original && unconfirmed) || note !== (original?.note ?? "")
      ? { note }
      : {}),
  };
  const changed = sendAll || Object.keys(patch).length > 0;
  // isPending renders too late to stop the second click of a double-click.
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: () =>
      session.request<WaterChange>(
        `tanks/${tankId}/water-changes${original ? `/${original._id}` : ""}`,
        {
          method: original ? "PATCH" : "POST",
          body: JSON.stringify(patch),
        },
      ),
    onSettled: async (_change, error) => {
      if (error instanceof ApiError && error.status === 400) return;
      if (error) setUnconfirmed(true);
      await refreshTankLogs(tankId);
      if (error) return;
      void navigate(`/tanks/${tankId}`, { state: { saved: true } });
    },
  });
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const error = mutation.error;
  const gone = !!original && error instanceof ApiError && error.status === 404;
  const serverErrors =
    error instanceof ApiError && error.status === 400 ? error.errors : [];
  const atInvalid = !/^\d{4}-\d{2}-\d{2}$/.test(at);
  const percentInvalid =
    !/^\d+$/.test(percent) || Number(percent) < 1 || Number(percent) > 100;
  const fieldError = (field: string, local: string | false) =>
    (checked && local) ||
    serverErrors
      .filter((e) => e.field === field)
      .map((e) => e.message)
      .join(". ");
  const atError = fieldError(
    "at",
    atInvalid && "Enter the date of the change.",
  );
  const percentError = fieldError(
    "percent",
    percentInvalid && "Enter a whole number from 1 to 100.",
  );
  const noteError = fieldError("note", false);
  return (
    <section>
      <Title>{original ? "Edit water change" : "Log water change"}</Title>
      <p className="-mt-4 mb-6 break-words text-muted-foreground">{name}</p>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // Render the errors before focusing, so the field announces its error.
          flushSync(() => setChecked(true));
          if (atInvalid || percentInvalid)
            document
              .getElementById(atInvalid ? "change-at" : "change-percent")
              ?.focus();
          else if (
            online &&
            !mutation.isPending &&
            changed &&
            !sending.current
          ) {
            sending.current = true;
            mutation.mutate(undefined, {
              onSettled: () => {
                sending.current = false;
              },
            });
          }
        }}
        className="space-y-5"
      >
        {error && (
          <div
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="rounded-md border border-destructive p-4 text-destructive"
          >
            {serverErrors.length ? (
              "Check the highlighted fields."
            ) : gone ? (
              <>
                This water change is no longer available.{" "}
                <Link to={`/tanks/${tankId}`}>Check the log</Link>.
              </>
            ) : (
              <>
                Your water change was not confirmed as saved. It may or may not
                have been recorded. Before trying again,{" "}
                <Link to={`/tanks/${tankId}`}>check the log</Link>
                {original ? "." : " so it isn’t logged twice."}
              </>
            )}
          </div>
        )}
        <Field
          id="change-at"
          label="Date"
          type="date"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          disabled={mutation.isPending}
          error={atError}
        />
        <Field
          id="change-percent"
          label="Percentage replaced (%)"
          inputMode="numeric"
          value={percent}
          onChange={(e) => setPercent(e.target.value)}
          disabled={mutation.isPending}
          error={percentError}
        />
        <Field
          id="change-note"
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={mutation.isPending}
          error={noteError}
        />
        <Button
          type="submit"
          disabled={!online || mutation.isPending || !changed || gone}
          className="min-h-12 w-full"
        >
          {mutation.isPending ? "Saving…" : "Save water change"}
        </Button>
      </form>
      {original && !mutation.isPending && (
        <Link
          to={`/tanks/${tankId}`}
          className="mt-4 inline-flex min-h-11 items-center"
        >
          Cancel
        </Link>
      )}
    </section>
  );
}

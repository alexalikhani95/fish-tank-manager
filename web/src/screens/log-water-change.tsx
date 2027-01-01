import { useEffect, useRef, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import {
  Link,
  useOutletContext,
  useParams,
  useSearchParams,
} from "react-router";
import {
  session,
  tankQuery,
  waterChangesQuery,
  refreshTankLogs,
  useOnline,
  type Tank,
  type WaterChange,
} from "../client";
import { ApiError, isGone, type User } from "../session";
import { localToday } from "../day";
import { useShowTank } from "../show-tank";
import { formatAmount } from "../volume";
import { Button } from "../components/ui/button";
import { buttonClass } from "../components/ui/button-class";
import { BottomBar } from "../components/bottom-bar";
import { Field } from "../components/field";
import { TankError } from "../components/tank-error";
import { TankImage } from "../components/tank-photo";
import { TankScene } from "../components/tank-scene";
import { EditLogEntry } from "../components/edit-log-entry";
import { Loading } from "../components/loading";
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
  // An open form survives a failed refetch, unless the Tank has since been deleted.
  const gone = isGone(tank.error);
  if (tank.data && !gone) {
    const form = (entry?: WaterChange) => (
      <WaterChangeForm
        tank={tank.data}
        picture={
          <TankImage
            tank={tank.data}
            readAt={tank.dataUpdatedAt}
            refetch={() => void tank.refetch({ cancelRefetch: false })}
            className="size-full object-cover"
            fallback={<TankScene className="size-full" />}
          />
        }
        entry={entry}
      />
    );
    return entryId !== null ? (
      <EditLogEntry
        entryId={entryId}
        query={waterChangesQuery(tankId)}
        label="water change"
      >
        {form}
      </EditLogEntry>
    ) : (
      form()
    );
  }
  if (tank.isPending) return <Loading>Loading Tank…</Loading>;
  return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
}

/** The Tank, emptied from the top by a valid percentage; full without one. */
function DrainingTank({
  percent,
  amount,
  children,
}: {
  percent?: number;
  amount: string;
  children: ReactNode;
}) {
  return (
    <div>
      {/* Outside the outline, which holds only the picture. Keeps its height
          when empty, so a first value moves nothing. */}
      <p
        className={`mb-2 flex min-h-14 flex-wrap items-center justify-between gap-x-3 rounded-md px-3.5 font-heading ${percent ? "bg-white" : ""}`}
      >
        {percent && (
          <>
            <span className="text-3xl font-bold">{percent}%</span>{" "}
            <span className="text-xl font-semibold">{amount} out</span>
          </>
        )}
      </p>
      <div className="overflow-hidden rounded-b-2xl border-3 border-t-0 border-ink bg-white">
        <div className="relative aspect-2/1">
          {children}
          {percent && (
            <div
              data-drained
              className="absolute inset-x-0 top-0 bg-white"
              style={{ height: `${percent}%` }}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function WaterChangeForm({
  tank,
  picture,
  entry,
}: {
  tank: Tank;
  picture: ReactNode;
  entry?: WaterChange;
}) {
  const { _id: tankId, name } = tank;
  const { volumeUnit } = useOutletContext<User>();
  const online = useOnline();
  const showTank = useShowTank();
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
  const changed = Object.keys(patch).length > 0;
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
      showTank(tankId, { saved: true });
    },
  });
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const error = mutation.error;
  const gone = !!original && isGone(error);
  const serverErrors =
    error instanceof ApiError && error.status === 400 ? error.errors : [];
  const atInvalid = !/^\d{4}-\d{2}-\d{2}$/.test(at);
  const percentInvalid =
    !/^\d+$/.test(percent) || Number(percent) < 1 || Number(percent) > 100;
  const replaced = percentInvalid ? undefined : Number(percent);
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
    <section className="flex flex-1 flex-col">
      <Title>{original ? "Edit water change" : "Log water change"}</Title>
      <p className="-mt-2 mb-5 break-words text-slate">{name}</p>
      <form
        id="change-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // Render the errors before focusing, so the field announces its error.
          flushSync(() => setChecked(true));
          if (percentInvalid || atInvalid)
            document
              .getElementById(percentInvalid ? "change-percent" : "change-at")
              ?.focus();
          else if (
            online &&
            !mutation.isPending &&
            changed &&
            !sending.current
          ) {
            sending.current = true;
            mutation.mutate(undefined, {
              // After a success this form is on its way out, and stays shut.
              onError: () => {
                sending.current = false;
              },
            });
          }
        }}
        className="mb-6 space-y-5"
      >
        {error && (
          <div
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="rounded-md border border-red p-4 text-red"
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
        <DrainingTank
          percent={replaced}
          amount={formatAmount(
            (tank.volumeLitres * (replaced ?? 0)) / 100,
            volumeUnit,
          )}
        >
          {picture}
        </DrainingTank>
        <div className="space-y-2">
          <Field
            id="change-percent"
            label="Percentage replaced (%)"
            inputMode="numeric"
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
            disabled={mutation.isPending}
            error={percentError}
          />
          <div
            role="group"
            aria-label="Quick picks"
            className="flex rounded-md bg-mist p-1"
          >
            {[10, 20, 30, 50].map((pick) => (
              <button
                key={pick}
                type="button"
                aria-pressed={pick === replaced}
                disabled={mutation.isPending}
                onClick={() => setPercent(String(pick))}
                className="min-h-11 flex-1 rounded-md text-sm font-medium focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-deep-blue disabled:opacity-50 aria-pressed:border aria-pressed:border-pebble aria-pressed:bg-white aria-pressed:font-semibold"
              >
                {pick}%
              </button>
            ))}
          </div>
        </div>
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
          id="change-note"
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={mutation.isPending}
          error={noteError}
        />
      </form>
      <BottomBar>
        {original && !mutation.isPending && (
          <Link
            to={`/tanks/${tankId}`}
            className={buttonClass("secondary", "min-h-12")}
          >
            Cancel
          </Link>
        )}
        <Button
          type="submit"
          form="change-form"
          disabled={!online || mutation.isPending || !changed || gone}
          className="min-h-12 flex-1"
        >
          {mutation.isPending ? "Saving…" : "Save water change"}
        </Button>
      </BottomBar>
    </section>
  );
}

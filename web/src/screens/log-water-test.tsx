import { useEffect, useRef, useState, type ComponentProps } from "react";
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
  waterTestsQuery,
  refreshTankLogs,
  useOnline,
  type WaterTest,
} from "../client";
import { ApiError, isGone, type User } from "../session";
import { localToday } from "../day";
import { useShowTank } from "../show-tank";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import { readingStep } from "../reading";
import { temperatureText, toCelsius } from "../temperature";
import { Button } from "../components/ui/button";
import { buttonClass } from "../components/ui/button-class";
import { BottomBar } from "../components/bottom-bar";
import { Field } from "../components/field";
import { EditLogEntry } from "../components/edit-log-entry";
import { TankError } from "../components/tank-error";
import { Loading } from "../components/loading";
import { Title } from "../components/title";
import { Input } from "../components/ui/input";
import { Label } from "../components/ui/label";

export function LogWaterTestRoute() {
  const { tankId = "" } = useParams();
  const [search] = useSearchParams();
  const entryId = search.get("id");
  return (
    <LogWaterTest
      key={`${tankId}:${entryId ?? "new"}`}
      tankId={tankId}
      entryId={entryId}
    />
  );
}

function LogWaterTest({
  tankId,
  entryId,
}: {
  tankId: string;
  entryId: string | null;
}) {
  const tank = useQuery(tankQuery(tankId));
  // An open form survives a failed refetch, unless the Tank has since been deleted.
  const gone = isGone(tank.error);
  if (tank.data && !gone)
    return entryId !== null ? (
      <EditLogEntry
        entryId={entryId}
        query={waterTestsQuery(tankId)}
        label="water test"
      >
        {(entry) => (
          <WaterTestForm tankId={tankId} name={tank.data.name} entry={entry} />
        )}
      </EditLogEntry>
    ) : (
      <WaterTestForm tankId={tankId} name={tank.data.name} />
    );
  if (tank.isPending) return <Loading>Loading Tank…</Loading>;
  return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
}

/** Stored Readings as input text, at full precision. */
function readingInputs(
  readings: WaterTest["readings"],
  temperatureUnit: User["temperatureUnit"],
): Partial<Record<Parameter, string>> {
  return Object.fromEntries(
    Object.entries(readings).map(([key, value]) => [
      key,
      key === "temperature"
        ? temperatureText(value, temperatureUnit)
        : String(value),
    ]),
  );
}

/** A test card's five colours, with the step matching `value` outlined. */
function Scale({ parameter, value }: { parameter: Parameter; value?: number }) {
  const match = value === undefined ? undefined : readingStep(parameter, value);
  return (
    <div aria-hidden data-scale className="mt-1.5 flex gap-1">
      {[1, 2, 3, 4, 5].map((step) => (
        <span
          key={step}
          className={`h-3.5 flex-1 rounded-sm ${step === match ? "outline-2 outline-offset-1 outline-ink" : ""}`}
          style={{ background: `var(--color-${parameter}-${step})` }}
        />
      ))}
    </div>
  );
}

/** One Parameter: its name and colours, its number field, and its error below. */
function ReadingRow({
  parameter,
  unit,
  invalid,
  error,
  value,
  ...props
}: ComponentProps<"input"> & {
  parameter: Parameter;
  unit: string;
  invalid: boolean;
  error: string;
  value: string;
}) {
  const id = `test-${parameter}`;
  return (
    <div className="grid grid-cols-[1fr_7.5rem] items-center gap-x-3 py-2.5">
      <div>
        <Label htmlFor={id} className="text-base">
          {PARAMETERS[parameter].label}
          <span className="sr-only"> ({unit})</span>
        </Label>
        {readingStep(parameter, 0) && (
          <Scale
            parameter={parameter}
            value={value.trim() === "" || invalid ? undefined : Number(value)}
          />
        )}
      </div>
      <div className="relative">
        <Input
          id={id}
          autoComplete="off"
          inputMode="decimal"
          aria-invalid={!!error}
          aria-describedby={`${id}-error`}
          className={unit === "—" ? "" : "pr-12"}
          value={value}
          {...props}
        />
        {unit !== "—" && (
          <span
            aria-hidden
            className="pointer-events-none absolute inset-y-0 right-3 flex items-center text-sm text-slate"
          >
            {unit}
          </span>
        )}
      </div>
      <p
        id={`${id}-error`}
        className="col-span-2 mt-1.5 text-sm text-red empty:mt-0"
      >
        {error}
      </p>
    </div>
  );
}

function WaterTestForm({
  tankId,
  name,
  entry,
}: {
  tankId: string;
  name: string;
  entry?: WaterTest;
}) {
  const user = useOutletContext<User>();
  // Typed and prefilled numbers keep their unit if the preference changes meanwhile.
  const [temperatureUnit] = useState(user.temperatureUnit);
  const online = useOnline();
  const showTank = useShowTank();
  const [at, setAt] = useState(entry?.at ?? localToday);
  // Compare with the values first shown, not a later background refetch.
  const [original] = useState(entry);
  const [shown] = useState(() =>
    readingInputs(entry?.readings ?? {}, temperatureUnit),
  );
  const [values, setValues] = useState(shown);
  const [note, setNote] = useState(entry?.note ?? "");
  const [checked, setChecked] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const minimum = (key: Parameter) =>
    key === "temperature" && temperatureUnit === "F" ? 32 : 0;
  const unit = (key: Parameter) =>
    key === "temperature" ? `°${temperatureUnit}` : PARAMETERS[key].unit;
  const entered = parameterKeys.filter(
    (key) => (values[key] ?? "").trim() !== "",
  );
  const invalid = entered.filter((key) => {
    const value = Number(values[key]);
    return !Number.isFinite(value) || value < minimum(key);
  });
  const untouched = (key: Parameter) =>
    shown[key] !== undefined && Number(values[key]) === Number(shown[key]);
  const readings = Object.fromEntries(
    entered.map((key) => [
      key,
      // Converting an untouched Fahrenheit value back could change what is stored.
      untouched(key)
        ? original!.readings[key]
        : key === "temperature"
          ? toCelsius(Number(values[key]), temperatureUnit)
          : Number(values[key]),
    ]),
  );
  const readingsChanged =
    entered.length !== Object.keys(shown).length || !entered.every(untouched);
  // Once a save may have been recorded, the first values no longer tell us what
  // the server holds: send every field, and never go back to a partial patch.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const sendAll = !original || unconfirmed;
  const patch = {
    ...(sendAll || at !== original.at ? { at } : {}),
    ...(sendAll || readingsChanged ? { readings } : {}),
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
      session.request<WaterTest>(
        `tanks/${tankId}/water-tests${original ? `/${original._id}` : ""}`,
        {
          method: original ? "PATCH" : "POST",
          body: JSON.stringify(patch),
        },
      ),
    onSettled: async (_test, error) => {
      // Validation errors did not write. An unknown outcome may have committed,
      // so refresh cached logs and summaries before offering “check the log”.
      if (error instanceof ApiError && error.status === 400) return;
      if (error) setUnconfirmed(true);
      await refreshTankLogs(tankId);
      if (error) return;
      // The Dashboard entry point may not have loaded a history query yet.
      await session.client.prefetchQuery(waterTestsQuery(tankId));
      showTank(tankId, { waterTestSaved: true });
    },
  });
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const error = mutation.error;
  const gone = !!original && isGone(error);
  const serverErrors =
    error instanceof ApiError && error.status === 400 ? error.errors : [];
  const fieldError = (field: string, local: string | false) =>
    (checked && local) ||
    serverErrors
      .filter((e) => e.field === field)
      .map((e) => e.message)
      .join(". ");
  const atInvalid = !/^\d{4}-\d{2}-\d{2}$/.test(at);
  return (
    <section className="flex flex-1 flex-col">
      <Title>{original ? "Edit water test" : "Log water test"}</Title>
      <p className="-mt-2 mb-5 break-words text-slate">{name}</p>
      <form
        id="test-form"
        noValidate
        className="mb-6 space-y-5"
        onSubmit={(event) => {
          event.preventDefault();
          flushSync(() => setChecked(true));
          const firstInvalid = atInvalid
            ? "test-at"
            : invalid.length
              ? `test-${invalid[0]}`
              : entered.length === 0
                ? "test-ammonia"
                : null;
          if (firstInvalid) document.getElementById(firstInvalid)?.focus();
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
                This water test is no longer available.{" "}
                <Link to={`/tanks/${tankId}`}>Check the log</Link>.
              </>
            ) : (
              <>
                Your water test was not confirmed as saved. It may or may not
                have been recorded. Before trying again,{" "}
                <Link to={`/tanks/${tankId}`}>check the log</Link>
                {original ? "." : " so it isn’t logged twice."}
              </>
            )}
          </div>
        )}
        <Field
          id="test-at"
          label="Date"
          type="date"
          value={at}
          onChange={(e) => setAt(e.target.value)}
          disabled={mutation.isPending}
          error={fieldError("at", atInvalid && "Enter the date of the test.")}
        />
        <fieldset>
          <legend className="mb-2 font-semibold">
            Readings (enter at least one)
          </legend>
          <p
            id="test-readings-error"
            className="mb-2 text-sm text-red empty:mb-0"
          >
            {fieldError(
              "readings",
              entered.length === 0 && "Enter at least one Reading.",
            )}
          </p>
          <div className="divide-y divide-mist rounded-2xl bg-white px-3.5">
            {parameterKeys.map((key) => (
              <ReadingRow
                key={key}
                parameter={key}
                unit={unit(key)}
                invalid={invalid.includes(key)}
                value={values[key] ?? ""}
                onChange={(e) =>
                  setValues({ ...values, [key]: e.target.value })
                }
                disabled={mutation.isPending}
                error={
                  fieldError(
                    `readings.${key}`,
                    invalid.includes(key) &&
                      `Enter a number of at least ${minimum(key)} ${unit(key)}.`,
                  ) ||
                  (checked && entered.length === 0 && key === "ammonia"
                    ? "Enter at least one Reading."
                    : "")
                }
              />
            ))}
          </div>
        </fieldset>
        <Field
          id="test-note"
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={mutation.isPending}
          error={fieldError("note", false)}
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
          form="test-form"
          disabled={!online || mutation.isPending || !changed || gone}
          className="min-h-12 flex-1"
        >
          {mutation.isPending ? "Saving…" : "Save water test"}
        </Button>
      </BottomBar>
    </section>
  );
}

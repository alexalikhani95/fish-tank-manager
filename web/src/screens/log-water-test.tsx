import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import {
  session,
  tankQuery,
  waterTestsQuery,
  useOnline,
  type WaterTest,
} from "../client";
import { ApiError, type User } from "../session";
import { localToday } from "../day";
import { PARAMETERS, parameterKeys, type Parameter } from "../parameters";
import { toCelsius } from "../temperature";
import { Button } from "../components/ui/button";
import { Field } from "../components/field";
import { TankError } from "../components/tank-error";
import { Title } from "../components/title";

export function LogWaterTestRoute() {
  const { tankId = "" } = useParams();
  return <LogWaterTest key={tankId} tankId={tankId} />;
}

function LogWaterTest({ tankId }: { tankId: string }) {
  const tank = useQuery(tankQuery(tankId));
  if (tank.data) return <WaterTestForm tankId={tankId} name={tank.data.name} />;
  if (tank.isPending) return <p role="status">Loading Tank…</p>;
  return <TankError error={tank.error!} retry={() => void tank.refetch()} />;
}

function WaterTestForm({ tankId, name }: { tankId: string; name: string }) {
  const user = useOutletContext<User>();
  const online = useOnline();
  const navigate = useNavigate();
  const [at, setAt] = useState(localToday);
  const [values, setValues] = useState<Partial<Record<Parameter, string>>>({});
  const [note, setNote] = useState("");
  const [checked, setChecked] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const minimum = (key: Parameter) =>
    key === "temperature" && user.temperatureUnit === "F" ? 32 : 0;
  const unit = (key: Parameter) =>
    key === "temperature" ? `°${user.temperatureUnit}` : PARAMETERS[key].unit;
  const entered = parameterKeys.filter(
    (key) => (values[key] ?? "").trim() !== "",
  );
  const invalid = entered.filter((key) => {
    const value = Number(values[key]);
    return !Number.isFinite(value) || value < minimum(key);
  });
  const readings = Object.fromEntries(
    entered.map((key) => [
      key,
      key === "temperature"
        ? toCelsius(Number(values[key]), user.temperatureUnit)
        : Number(values[key]),
    ]),
  );
  const mutation = useMutation({
    mutationFn: () =>
      session.request<WaterTest>(`tanks/${tankId}/water-tests`, {
        method: "POST",
        body: JSON.stringify({ at, readings, ...(note && { note }) }),
      }),
    onSettled: async (_test, error) => {
      // Validation errors did not write. An unknown outcome may have committed,
      // so refresh cached logs and summaries before offering “check the log”.
      if (error instanceof ApiError && error.status === 400) return;
      await Promise.all([
        session.client.invalidateQueries({
          queryKey: ["tanks", tankId],
          refetchType: "all",
        }),
        session.client.invalidateQueries({
          queryKey: ["tanks"],
          exact: true,
          refetchType: "all",
        }),
      ]);
      if (error) return;
      // The Dashboard entry point may not have loaded a history query yet.
      await session.client.prefetchQuery(waterTestsQuery(tankId));
      void navigate(`/tanks/${tankId}`, { state: { waterTestSaved: true } });
    },
  });
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const error = mutation.error;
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
    <section>
      <Title>Log water test</Title>
      <p className="-mt-4 mb-6 break-words text-muted-foreground">{name}</p>
      <form
        noValidate
        className="space-y-5"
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
          else if (online && !mutation.isPending) mutation.mutate();
        }}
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
            ) : (
              <>
                Your water test was not confirmed as saved. It may or may not
                have been recorded. Before trying again,{" "}
                <Link to={`/tanks/${tankId}`}>check the log</Link> so it isn’t
                logged twice.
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
        <fieldset className="space-y-5">
          <legend className="mb-3 font-semibold">
            Readings (enter at least one)
          </legend>
          <p id="test-readings-error" className="text-sm text-destructive">
            {fieldError(
              "readings",
              entered.length === 0 && "Enter at least one Reading.",
            )}
          </p>
          {parameterKeys.map((key) => (
            <Field
              key={key}
              id={`test-${key}`}
              label={`${PARAMETERS[key].label} (${unit(key)})`}
              inputMode="decimal"
              value={values[key] ?? ""}
              onChange={(e) => setValues({ ...values, [key]: e.target.value })}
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
        </fieldset>
        <Field
          id="test-note"
          label="Note (optional)"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          disabled={mutation.isPending}
          error={fieldError("note", false)}
        />
        <Button
          type="submit"
          disabled={!online || mutation.isPending}
          className="min-h-12 w-full"
        >
          {mutation.isPending ? "Saving…" : "Save water test"}
        </Button>
      </form>
    </section>
  );
}

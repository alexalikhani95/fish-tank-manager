import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useMutation, useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import {
  session,
  tankQuery,
  refreshTankLogs,
  refreshTanks,
  useOnline,
  type Tank,
} from "../client";
import { ApiError, isGone, type User } from "../session";
import { newRow, rowId, wholeCount, type TankRow } from "../tank-rows";
import { toLitres, volumeLabels, volumeText } from "../volume";
import { Button } from "../components/ui/button";
import { buttonClass } from "../components/ui/button-class";
import { BottomBar } from "../components/bottom-bar";
import { DeleteDialog } from "../components/delete-dialog";
import { Field } from "../components/field";
import { TankRows } from "../components/tank-rows";
import { TankError } from "../components/tank-error";
import { Loading } from "../components/loading";
import { Title } from "../components/title";

export function EditTankRoute() {
  const { tankId = "" } = useParams();
  return <EditTank key={tankId} tankId={tankId} />;
}

function EditTank({ tankId }: { tankId: string }) {
  // Open the form only from a Tank fetched since this screen mounted: a cached one
  // may hold old values. Once open, it stays open through later failed refetches.
  // isFetchedAfterMount alone is also true after a failed fetch.
  const tank = useQuery({ ...tankQuery(tankId), refetchOnMount: "always" });
  const [opened, setOpened] = useState(false);
  if (!opened && tank.isFetchedAfterMount && tank.isSuccess) setOpened(true);
  if (opened && tank.data) return <TankForm tank={tank.data} />;
  if (tank.isFetching || !tank.error) return <Loading>Loading Tank…</Loading>;
  return <TankError error={tank.error} retry={() => void tank.refetch()} />;
}

/** A completely blank row is ignored; a half-filled one is sent to validation. */
const filled = (row: TankRow) => !!(row.name.trim() || row.count.trim());

/** Creates a Tank, or edits the one given. */
export function TankForm({ tank }: { tank?: Tank }) {
  const user = useOutletContext<User>();
  const online = useOnline();
  const navigate = useNavigate();
  // Typed and prefilled numbers keep their unit if the preference changes meanwhile.
  const [volumeUnit] = useState(user.volumeUnit);
  const unit = volumeLabels[volumeUnit];
  // Compare with the values first shown, not a later background refetch.
  const [original] = useState(tank);
  const [shownVolume] = useState(() =>
    original ? volumeText(original.volumeLitres, volumeUnit) : "",
  );
  const [name, setName] = useState(original?.name ?? "");
  const [volume, setVolume] = useState(shownVolume);
  const [brand, setBrand] = useState(original?.brand ?? "");
  const [model, setModel] = useState(original?.model ?? "");
  const [fish, setFish] = useState(() =>
    (original?.fish ?? []).map((row) => newRow(row.name, String(row.count))),
  );
  const [plants, setPlants] = useState(() =>
    (original?.plants ?? []).map((row) => newRow(row.name)),
  );
  const [checked, setChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  // The amount is in the form's volumeUnit; full-precision litres are stored, only display rounds.
  const amount = Number(volume); // "" is 0, so it fails the same check.
  // Converting an untouched Volume back could change what is stored.
  const litres =
    original && amount === Number(shownVolume)
      ? original.volumeLitres
      : toLitres(amount, volumeUnit);
  const values = {
    name: name.trim(),
    volumeLitres: litres,
    brand: brand.trim(),
    model: model.trim(),
    fish: fish.filter(filled).map((row) => ({
      name: row.name.trim(),
      count: Number(row.count),
    })),
    plants: plants.filter(filled).map((row) => ({ name: row.name.trim() })),
  };
  // By content: an array is never `===` another. Rows are rebuilt with the keys
  // in one order, so that only their values can differ.
  const same = (key: keyof typeof values) => {
    if (!original) return false;
    const before = {
      ...original,
      fish: original.fish.map(({ name, count }) => ({ name, count })),
      plants: original.plants.map(({ name }) => ({ name })),
    };
    return JSON.stringify(values[key]) === JSON.stringify(before[key]);
  };
  // Once a save may have been recorded, the first values no longer tell us what
  // the server holds: send every field, and never go back to a partial patch.
  const [unconfirmed, setUnconfirmed] = useState(false);
  const patch =
    !original || unconfirmed
      ? values
      : Object.fromEntries(
          Object.entries(values).filter(
            ([key]) => !same(key as keyof typeof values),
          ),
        );
  const changed = Object.keys(patch).length > 0;
  // isPending renders too late to stop the second click of a double-click.
  const sending = useRef(false);
  const mutation = useMutation({
    // `fish` and `plants` are the row keys in the order sent. The API names a bad
    // row by its position there, which skips blank rows; the error must find its
    // row, even after others are added or removed.
    mutationFn: ({
      body,
    }: {
      body: Partial<typeof values>;
      fish: number[];
      plants: number[];
    }) =>
      session.request<Tank>(original ? `tanks/${original._id}` : "tanks", {
        method: original ? "PATCH" : "POST",
        body: JSON.stringify(body),
      }),
    onSettled: async (saved, error) => {
      // Validation errors did not write. Any other failure may have.
      if (error instanceof ApiError && error.status === 400) return;
      if (error) setUnconfirmed(true);
      if (original) await refreshTankLogs(original._id);
      else await refreshTanks();
      if (!saved) return;
      if (!original) session.client.setQueryData(["tanks", saved._id], saved);
      void navigate(`/tanks/${saved._id}`, {
        state: original && { tankSaved: true },
      });
    },
  });
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const error = mutation.error;
  const gone = !!original && isGone(error);
  const serverErrors =
    error instanceof ApiError && error.status === 400 ? error.errors : [];
  // A finite amount can still overflow in litres, e.g. 1e308 UK gal.
  const volumeInvalid = !(amount > 0) || !Number.isFinite(litres);
  // Keyed by element id, in screen order: the first invalid one gets the focus.
  const invalid: Record<string, string | false> = {
    "tank-name":
      (values.name.length < 1 || values.name.length > 80) &&
      "Enter a name of 1–80 characters.",
    "tank-volume":
      volumeInvalid && `Enter a volume above zero in ${unit}, like 80 or 80.5.`,
    "tank-brand":
      values.brand.length > 80 && "Enter a brand of up to 80 characters.",
    "tank-model":
      values.model.length > 80 && "Enter a model of up to 80 characters.",
  };
  for (const [kind, rows] of [
    ["fish", fish],
    ["plants", plants],
  ] as const)
    for (const row of rows.filter(filled)) {
      const length = row.name.trim().length;
      invalid[rowId(kind, row.key, "name")] =
        (length < 1 || length > 80) && "Enter a name of 1–80 characters.";
      if (kind === "fish")
        invalid[rowId(kind, row.key, "count")] =
          wholeCount(row.count) === undefined &&
          "Enter a whole number from 1 to 9999.";
    }
  const firstInvalid = Object.entries(invalid).find(([, message]) => message);
  const fieldError = (field: string, id: string) =>
    (checked && invalid[id]) ||
    serverErrors
      .filter((e) => e.field === field)
      .map((e) => e.message)
      .join(". ");
  const rowError =
    (kind: "fish" | "plants") => (row: TankRow, part: "name" | "count") =>
      fieldError(
        `${kind}.${mutation.variables?.[kind].indexOf(row.key)}.${part}`,
        rowId(kind, row.key, part),
      );
  return (
    <section className="flex flex-1 flex-col">
      <Title>{original ? "Edit Tank" : "Add Tank"}</Title>
      <form
        id="tank-form"
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          // Render the errors before focusing, so the field announces its error.
          flushSync(() => setChecked(true));
          if (firstInvalid) document.getElementById(firstInvalid[0])?.focus();
          else if (online && changed && !sending.current) {
            sending.current = true;
            const sent = {
              body: patch,
              fish: fish.filter(filled).map((row) => row.key),
              plants: plants.filter(filled).map((row) => row.key),
            };
            // Not after a success: the form is about to be left.
            mutation.mutate(sent, {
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
                This Tank is no longer available.{" "}
                <Link to="/">Check your Tanks</Link>.
              </>
            ) : original ? (
              <>
                Your Tank was not confirmed as saved. Your changes may or may
                not have been recorded. Before trying again,{" "}
                <Link to={`/tanks/${original._id}`}>check the Tank</Link>.
              </>
            ) : (
              <>
                Your Tank was not confirmed as saved. Before trying again,{" "}
                <Link to="/">check your Tanks</Link> so it isn’t added twice.
              </>
            )}
          </div>
        )}
        <Field
          id="tank-name"
          label="Name"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={mutation.isPending}
          error={fieldError("name", "tank-name")}
        />
        <div className="grid grid-cols-2 items-start gap-2.5">
          <Field
            id="tank-volume"
            label={`Volume (${unit})`}
            inputMode="decimal"
            value={volume}
            onChange={(e) => setVolume(e.target.value)}
            disabled={mutation.isPending}
            error={fieldError("volumeLitres", "tank-volume")}
          />
          <Field
            id="tank-brand"
            label="Brand (optional)"
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            disabled={mutation.isPending}
            error={fieldError("brand", "tank-brand")}
          />
        </div>
        <Field
          id="tank-model"
          label="Model (optional)"
          value={model}
          onChange={(e) => setModel(e.target.value)}
          disabled={mutation.isPending}
          error={fieldError("model", "tank-model")}
        />
        <TankRows
          kind="fish"
          rows={fish}
          onChange={setFish}
          disabled={mutation.isPending}
          error={fieldError("fish", "tank-fish")}
          rowError={rowError("fish")}
        />
        <TankRows
          kind="plants"
          rows={plants}
          onChange={setPlants}
          disabled={mutation.isPending}
          error={fieldError("plants", "tank-plants")}
          rowError={rowError("plants")}
        />
      </form>
      {tank && !mutation.isPending && (
        <Button
          type="button"
          variant="delete"
          className="mb-6 min-h-12"
          onClick={() => setDeleting(true)}
        >
          Delete Tank
        </Button>
      )}
      {tank && deleting && (
        <DeleteDialog
          path={`tanks/${tank._id}`}
          label="Tank"
          // Once removed, the Dashboard drops its queries: refetching would only 404.
          refresh={(removed) =>
            removed ? undefined : refreshTankLogs(tank._id)
          }
          unconfirmed={
            <>
              Deletion was not confirmed. The Tank, or some of its logs and
              Photo, may already be gone. <Link to="/">Check your Tanks</Link>,
              then delete again to finish.
            </>
          }
          onClose={() => setDeleting(false)}
          onComplete={(alreadyGone) =>
            void navigate("/", {
              state: {
                removedTank: {
                  id: tank._id,
                  message: alreadyGone
                    ? `${tank.name} is no longer available.`
                    : `${tank.name} deleted.`,
                },
              },
            })
          }
        >
          <p className="font-semibold">{tank.name}</p>
          <p className="mt-3">
            This permanently deletes the Tank with all its water changes, water
            tests and Photo. It cannot be undone.
          </p>
        </DeleteDialog>
      )}
      <BottomBar>
        {tank && !mutation.isPending && (
          <Link
            to={`/tanks/${tank._id}`}
            className={buttonClass("secondary", "min-h-12")}
          >
            Cancel
          </Link>
        )}
        <Button
          type="submit"
          form="tank-form"
          disabled={!online || mutation.isPending || !changed || gone}
          className="min-h-12 flex-1"
        >
          {mutation.isPending
            ? "Saving…"
            : original
              ? "Save Tank"
              : "Create Tank"}
        </Button>
      </BottomBar>
    </section>
  );
}

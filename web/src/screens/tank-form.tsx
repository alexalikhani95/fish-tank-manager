import { useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import { useQuery } from "@tanstack/react-query";
import { Link, useNavigate, useOutletContext, useParams } from "react-router";
import { tankQuery, refreshTankLogs, useOnline, type Tank } from "../client";
import { ApiError, isGone, type User } from "../session";
import { useOnScreen, useShowTank } from "../show-tank";
import {
  dropDraft,
  filled,
  keepDraft,
  openDraft,
  saveTank,
  tankPatch,
  tankValues,
  type SaveResult,
  type TankDraft,
} from "../tank-draft";
import { rowId, wholeCount, type TankRow } from "../tank-rows";
import { volumeLabels } from "../volume";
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
  const gone = !opened && isGone(tank.error);
  useEffect(() => {
    if (gone) dropDraft(tankId);
  }, [gone, tankId]);
  if (opened && tank.data) return <TankForm tank={tank.data} />;
  if (tank.isFetching || !tank.error) return <Loading>Loading Tank…</Loading>;
  return <TankError error={tank.error} retry={() => void tank.refetch()} />;
}

/** Creates a Tank, or edits the one given. What is typed outlasts the screen. */
export function TankForm({ tank }: { tank?: Tank }) {
  const user = useOutletContext<User>();
  const online = useOnline();
  const navigate = useNavigate();
  const showTank = useShowTank();
  const onScreen = useOnScreen();
  // Kept beyond this screen by keepDraft and saveTank; its unit and its original
  // stay as they were on opening, whatever is refetched meanwhile.
  const [form, setForm] = useState(() => openDraft(tank, user.volumeUnit));
  const { original, fish, plants } = form;
  const unit = volumeLabels[form.volumeUnit];
  const edit = (change: Partial<TankDraft>) => {
    const next = { ...form, ...change };
    setForm(next);
    keepDraft(next);
  };
  const [checked, setChecked] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const feedback = useRef<HTMLDivElement>(null);
  const values = tankValues(form);
  const changed = Object.keys(tankPatch(form)).length > 0;
  const pending = !!form.saving;
  const [failure, setFailure] = useState<SaveResult>();
  // Also picks up a save started before the User left and came back.
  useEffect(() => {
    let open = true;
    void form.saving?.then((result) => {
      if (!open || !result) return;
      const { saved, unconfirmed } = result;
      if (saved) showTank(saved._id, original && { tankSaved: true });
      else {
        setForm((form) => ({ ...form, unconfirmed, saving: undefined }));
        setFailure(result);
      }
    });
    return () => {
      open = false;
    };
  }, [form.saving, original, showTank]);
  useEffect(() => {
    if (failure) feedback.current?.focus();
  }, [failure]);
  const error = failure?.error;
  const gone = !!original && isGone(error);
  const serverErrors =
    error instanceof ApiError && error.status === 400 ? error.errors : [];
  // A finite amount can still overflow in litres, e.g. 1e308 UK gal.
  const volumeInvalid = !(
    values.volumeLitres > 0 && Number.isFinite(values.volumeLitres)
  );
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
        `${kind}.${failure?.sent[kind].indexOf(row.key)}.${part}`,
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
          else if (online && changed && !pending) {
            setFailure(undefined);
            setForm(saveTank(form));
          }
        }}
        className="mb-6 space-y-5"
      >
        {!pending && (failure || form.unconfirmed) && (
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
          value={form.name}
          onChange={(e) => edit({ name: e.target.value })}
          disabled={pending}
          error={fieldError("name", "tank-name")}
        />
        <div className="grid grid-cols-2 items-start gap-2.5">
          <Field
            id="tank-volume"
            label={`Volume (${unit})`}
            inputMode="decimal"
            value={form.volume}
            onChange={(e) => edit({ volume: e.target.value })}
            disabled={pending}
            error={fieldError("volumeLitres", "tank-volume")}
          />
          <Field
            id="tank-brand"
            label="Brand (optional)"
            value={form.brand}
            onChange={(e) => edit({ brand: e.target.value })}
            disabled={pending}
            error={fieldError("brand", "tank-brand")}
          />
        </div>
        <Field
          id="tank-model"
          label="Model (optional)"
          value={form.model}
          onChange={(e) => edit({ model: e.target.value })}
          disabled={pending}
          error={fieldError("model", "tank-model")}
        />
        <TankRows
          kind="fish"
          rows={fish}
          onChange={(fish) => edit({ fish })}
          disabled={pending}
          error={fieldError("fish", "tank-fish")}
          rowError={rowError("fish")}
        />
        <TankRows
          kind="plants"
          rows={plants}
          onChange={(plants) => edit({ plants })}
          disabled={pending}
          error={fieldError("plants", "tank-plants")}
          rowError={rowError("plants")}
        />
      </form>
      {tank && !pending && (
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
              // Back must not reopen this form. If the User already left it, the
              // entry now shown is another screen's: keep that.
              replace: onScreen(),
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
        {!pending && (
          <Link
            to={tank ? `/tanks/${tank._id}` : "/"}
            onClick={() => dropDraft(tank?._id)}
            className={buttonClass("secondary", "min-h-12")}
          >
            Cancel
          </Link>
        )}
        <Button
          type="submit"
          form="tank-form"
          disabled={!online || pending || !changed || gone}
          className="min-h-12 flex-1"
        >
          {pending ? "Saving…" : original ? "Save Tank" : "Create Tank"}
        </Button>
      </BottomBar>
    </section>
  );
}

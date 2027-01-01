import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { Camera, Pencil } from "lucide-react";
import { refreshTankLogs, session, useOnline, type Tank } from "../client";
import {
  dismissPhotoOutcome,
  photoUploadQuery,
  savePhoto,
  type PhotoUpload,
} from "../photo";
import { fromTank } from "../show-tank";
import { BackLink } from "./back-link";
import { DeleteDialog } from "./delete-dialog";
import { DeletedMessage } from "./delete-log-entry";
import { IconLink } from "./icon-link";
import { TankScene } from "./tank-scene";
import { Button } from "./ui/button";

type ImageProps = {
  tank: Tank;
  /** When `tank` was last read, as the query's `dataUpdatedAt`. */
  readAt: number;
  refetch: () => void;
  className: string;
};

/** The Tank's Photo, or `fallback` when there is none or it fails to load. */
export function TankImage({
  fallback,
  ...props
}: ImageProps & { fallback: ReactNode }) {
  return useTankImage(props) ?? fallback;
}

/**
 * The Tank's Photo, or null when there is none or it fails to load. Its URL
 * expires, so a failure refetches the Tank once, or when back online. Whatever
 * is read next is tried afresh, even at the same URL.
 */
function useTankImage({ tank, readAt, refetch, className }: ImageProps) {
  const [failedAt, setFailedAt] = useState<number>();
  // Until a picture loads or the connection drops: a Photo that never loads must
  // not refetch forever.
  const refetched = useRef(false);
  const online = useOnline();
  const failed = readAt === failedAt;
  useEffect(() => {
    if (!online) refetched.current = false;
    else if (failed && !refetched.current) {
      refetched.current = true;
      refetch();
    }
  }, [online, failed, refetch]);
  if (!tank.photoUrl || failed) return null;
  return (
    <img
      src={tank.photoUrl}
      alt={`Photo of ${tank.name}`}
      className={className}
      onLoad={() => {
        refetched.current = false;
      }}
      onError={() => setFailedAt(readAt)}
    />
  );
}

/** The whole Photo, over the screen. Native modal supplies Escape. */
function PhotoDialog({
  url,
  name,
  onClose,
}: {
  url: string;
  name: string;
  /** `failed` when it closed because the picture could not be loaded. */
  onClose: (failed: boolean) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      aria-label={`Photo of ${name}`}
      className="m-auto max-h-[calc(100dvh-1.5rem)] max-w-[calc(100%-1.5rem)] overflow-y-auto rounded-2xl bg-white p-3 backdrop:bg-ink/50"
      onClose={() => onClose(dialog.current?.returnValue === "failed")}
    >
      <img
        src={url}
        alt={`Photo of ${name}`}
        className="mx-auto block max-h-[calc(100dvh-7rem)] max-w-full rounded-md"
        // Back to the banner, which retries and says what happened.
        onError={() => dialog.current?.close("failed")}
      />
      <Button
        type="button"
        variant="secondary"
        className="mt-3 w-full"
        onClick={() => dialog.current?.close()}
      >
        Close
      </Button>
    </dialog>
  );
}

/**
 * The Tank screen's banner: the Photo, which it shows whole, adds, replaces or
 * deletes, with the screen's back and Edit links. Messages go below it.
 */
export function TankPhoto({
  tank,
  readAt,
  refetch,
}: {
  tank: Tank;
  readAt: number;
  refetch: () => void;
}) {
  const online = useOnline();
  const picker = useRef<HTMLInputElement>(null);
  const view = useRef<HTMLButtonElement>(null);
  const add = useRef<HTMLButtonElement>(null);
  const options = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  // The URL as opened, whatever is read later. It may still be loading: the
  // dialog closes if it fails.
  const [viewing, setViewing] = useState<string>();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  const { data: upload = {} } = useQuery(photoUploadQuery(tank._id));
  const pending = !!upload.step;
  const unreadable = upload.outcome === "unreadable";
  const failed = !pending && !!upload.jpeg;
  const wasPending = useRef(pending);
  useEffect(() => {
    if (wasPending.current && !pending) feedback.current?.focus();
    wasPending.current = pending;
  }, [pending]);
  // Once seen, an outcome is not shown again on returning.
  useEffect(() => () => dismissPhotoOutcome(tank._id), [tank._id]);
  const save = (file?: File) => {
    setDeleted(false);
    void savePhoto(tank._id, file);
  };
  const disabled = !online || pending;
  const image = useTankImage({
    tank,
    readAt,
    refetch,
    className: "size-full object-cover",
  });
  return (
    <div className="mb-5 space-y-3">
      <div className="relative isolate -mx-gutter aspect-5/3 overflow-hidden sm:rounded-b-md">
        {/* Focus rings inside the white shapes: outside, they are on the Photo. */}
        <div className="absolute inset-x-gutter top-4 z-10 flex justify-between [&_a:focus-visible]:-outline-offset-4">
          <BackLink />
          <div className="flex gap-2">
            {tank.photoUrl ? (
              <button
                ref={options}
                type="button"
                aria-label="Photo options"
                aria-expanded={open}
                onClick={() => setOpen(!open)}
                className="grid size-11 place-items-center rounded-full bg-white text-ink focus-visible:outline-2 focus-visible:-outline-offset-4 focus-visible:outline-deep-blue"
              >
                <Camera aria-hidden size={20} />
              </button>
            ) : (
              <Button
                ref={add}
                type="button"
                // Solid when disabled too: the drawing would show through.
                className="gap-2 rounded-full bg-white px-4 text-ink hover:bg-white focus-visible:-outline-offset-4 disabled:text-slate disabled:opacity-100"
                disabled={disabled}
                onClick={() => picker.current?.click()}
              >
                <Camera aria-hidden size={20} />
                Add Photo
              </Button>
            )}
            <IconLink
              to={`/tanks/${tank._id}/edit`}
              state={fromTank}
              label="Edit Tank"
              icon={Pencil}
            />
          </div>
        </div>
        {image ? (
          <button
            ref={view}
            type="button"
            aria-label={`View Photo of ${tank.name}`}
            onClick={() => setViewing(tank.photoUrl!)}
            // Two colours, so that one of them shows on any Photo.
            className="relative block size-full outline-none focus-visible:after:absolute focus-visible:after:inset-0 focus-visible:after:border-4 focus-visible:after:border-deep-blue focus-visible:after:outline-2 focus-visible:after:-outline-offset-6 focus-visible:after:outline-white"
          >
            {image}
          </button>
        ) : (
          <TankScene className="size-full" />
        )}
      </div>
      {tank.photoUrl && open && (
        <div className="flex flex-wrap gap-3">
          <Button
            type="button"
            variant="secondary"
            className="px-4"
            disabled={disabled}
            onClick={() => picker.current?.click()}
          >
            Replace Photo
          </Button>
          <Button
            type="button"
            variant="delete"
            className="px-4"
            disabled={disabled}
            onClick={() => setDeleting(true)}
          >
            Delete Photo
          </Button>
        </div>
      )}
      {tank.photoUrl && !image && (
        <p className="text-slate">The Photo couldn’t be loaded.</p>
      )}
      {pending && <p role="status">{upload.step}</p>}
      {upload.outcome === "saved" && (
        <div
          ref={feedback}
          tabIndex={-1}
          role="status"
          className="rounded-md bg-pale-blue p-4"
        >
          Photo saved.
        </div>
      )}
      {deleted && <DeletedMessage>Photo deleted.</DeletedMessage>}
      {(unreadable || failed) && (
        <div className="rounded-md border border-red p-4">
          <div
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="space-y-3 text-red"
          >
            {unreadable && (
              <p>
                This file can’t be opened as a picture here. Choose a JPEG or
                PNG picture instead.
              </p>
            )}
            {failed && (
              <p>
                {unreadable ? "Your earlier picture" : "Your Photo"}{" "}
                {upload.key
                  ? "was not confirmed as saved. It may or may not have changed. Try again to finish."
                  : "was not saved. Please try again."}
              </p>
            )}
          </div>
          {failed && (
            <Button
              type="button"
              className="mt-3"
              disabled={disabled}
              onClick={() => save()}
            >
              Try again
            </Button>
          )}
        </div>
      )}
      {/* No `capture`: it would force the camera and hide the library. */}
      <input
        ref={picker}
        type="file"
        accept="image/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          // Otherwise picking the same file again would not count as a change.
          event.target.value = "";
          if (file) save(file);
        }}
      />
      {viewing && (
        <PhotoDialog
          url={viewing}
          name={tank.name}
          onClose={(failed) => {
            setViewing(undefined);
            // The Photo may have gone behind the dialog. One that failed can
            // still have its button, but is about to lose it.
            (
              (failed ? null : view.current) ??
              options.current ??
              add.current
            )?.focus();
          }}
        />
      )}
      {deleting && (
        <DeleteDialog
          path={`tanks/${tank._id}/photo`}
          label="Photo"
          refresh={() => refreshTankLogs(tank._id)}
          unconfirmed="Deletion was not confirmed. The Photo may or may not have been removed. Delete again to be sure."
          onClose={() => {
            setDeleting(false);
            // An unconfirmed delete may have taken the button that opened this.
            if (!tank.photoUrl) {
              setOpen(false);
              add.current?.focus();
            }
          }}
          onComplete={() => {
            setDeleting(false);
            setOpen(false);
            setDeleted(true);
            // An earlier upload's message or retry no longer applies.
            // A deletion that ends late must leave a newer upload pending.
            session.client.setQueryData<PhotoUpload>(
              photoUploadQuery(tank._id).queryKey,
              (upload) => (upload?.step ? upload : {}),
            );
          }}
        >
          <p>This permanently removes the Photo of {tank.name}.</p>
        </DeleteDialog>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { refreshTankLogs, useOnline, type Tank } from "../client";
import { savePhoto, UndecodableError, type PhotoUpload } from "../photo";
import { DeleteDialog } from "./delete-dialog";
import { DeletedMessage } from "./delete-log-entry";
import { Button } from "./ui/button";

/**
 * The Tank's Photo, or `fallback` when there is none or it fails to load. Its URL
 * expires, so a failure refetches the Tank once; a new URL is tried afresh.
 */
export function TankImage({
  tank,
  refetch,
  className,
  fallback,
}: {
  tank: Tank;
  refetch: () => void;
  className: string;
  fallback?: ReactNode;
}) {
  const [failedUrl, setFailedUrl] = useState<string>();
  // Until a picture loads again: a Photo that never loads must not refetch forever,
  // as every refetch brings a new URL.
  const refetched = useRef(false);
  const url = tank.photoUrl;
  if (!url) return null;
  if (url === failedUrl) return fallback;
  return (
    <img
      src={url}
      alt={`Photo of ${tank.name}`}
      className={className}
      onLoad={() => {
        refetched.current = false;
      }}
      onError={() => {
        setFailedUrl(url);
        if (refetched.current || !navigator.onLine) return;
        refetched.current = true;
        refetch();
      }}
    />
  );
}

/** Shows the Tank's Photo, and adds, replaces or deletes it. */
export function TankPhoto({
  tank,
  refetch,
}: {
  tank: Tank;
  refetch: () => void;
}) {
  const online = useOnline();
  const picker = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const [step, setStep] = useState("");
  const [deleting, setDeleting] = useState(false);
  const [deleted, setDeleted] = useState(false);
  // isPending renders too late to stop the second click of a double-click.
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: (upload: PhotoUpload) => savePhoto(tank._id, upload, setStep),
    onSettled: async (_result, error) => {
      // Nothing was sent, so nothing can have changed.
      if (error instanceof UndecodableError) return;
      await refreshTankLogs(tank._id);
    },
  });
  useEffect(() => {
    if (mutation.isError || mutation.isSuccess) feedback.current?.focus();
  }, [mutation.isError, mutation.isSuccess]);
  const save = (upload: PhotoUpload) => {
    if (sending.current) return;
    sending.current = true;
    setDeleted(false);
    mutation.mutate(upload, {
      onSettled: () => {
        sending.current = false;
      },
    });
  };
  const undecodable = mutation.error instanceof UndecodableError;
  const disabled = !online || mutation.isPending;
  return (
    <div className="mb-6 space-y-3">
      <TankImage
        tank={tank}
        refetch={refetch}
        className="block max-h-96 max-w-full rounded-md"
        fallback={
          <p className="text-muted-foreground">The Photo couldn’t be loaded.</p>
        }
      />
      {mutation.isPending && <p role="status">{step}</p>}
      {mutation.isSuccess && (
        <p
          ref={feedback}
          tabIndex={-1}
          role="status"
          className="rounded-md bg-muted p-4"
        >
          Photo saved.
        </p>
      )}
      {deleted && <DeletedMessage>Photo deleted.</DeletedMessage>}
      {mutation.isError && (
        <div className="rounded-md border border-destructive p-4">
          <p
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="text-destructive"
          >
            {undecodable
              ? "This file can’t be opened as a picture here. Choose a JPEG or PNG picture instead."
              : mutation.variables.key
                ? "Your Photo was not confirmed as saved. It may or may not have changed. Try again to finish."
                : "Your Photo was not saved. Please try again."}
          </p>
          {!undecodable && (
            <Button
              type="button"
              className="mt-3"
              disabled={disabled}
              onClick={() => save(mutation.variables)}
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
          if (file) save({ file });
        }}
      />
      <div className="flex flex-wrap gap-3">
        <Button
          ref={pick}
          type="button"
          className="border border-input bg-white px-4 text-foreground hover:bg-muted"
          disabled={disabled}
          onClick={() => picker.current?.click()}
        >
          {tank.photoUrl ? "Replace Photo" : "Add Photo"}
        </Button>
        {tank.photoUrl && (
          <Button
            type="button"
            className="border border-destructive bg-white px-4 text-destructive hover:bg-muted"
            disabled={disabled}
            onClick={() => setDeleting(true)}
          >
            Delete Photo
          </Button>
        )}
      </div>
      {deleting && (
        <DeleteDialog
          path={`tanks/${tank._id}/photo`}
          label="Photo"
          refresh={() => refreshTankLogs(tank._id)}
          unconfirmed="Deletion was not confirmed. The Photo may or may not have been removed. Delete again to be sure."
          onClose={() => {
            setDeleting(false);
            // An unconfirmed delete may have taken the button that opened this.
            if (!tank.photoUrl) pick.current?.focus();
          }}
          onComplete={() => {
            setDeleting(false);
            setDeleted(true);
            // An earlier upload's message or retry no longer applies.
            mutation.reset();
          }}
        >
          <p>This permanently removes the Photo of {tank.name}.</p>
        </DeleteDialog>
      )}
    </div>
  );
}

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { refreshTankLogs, session, useOnline, type Tank } from "../client";
import {
  dismissPhotoOutcome,
  photoUploadQuery,
  savePhoto,
  type PhotoUpload,
} from "../photo";
import { DeleteDialog } from "./delete-dialog";
import { DeletedMessage } from "./delete-log-entry";
import { Button } from "./ui/button";

/**
 * The Tank's Photo, or `fallback` when there is none or it fails to load. Its URL
 * expires, so a failure refetches the Tank once, or when back online. Whatever
 * is read next is tried afresh, even at the same URL.
 */
export function TankImage({
  tank,
  readAt,
  refetch,
  className,
  fallback,
}: {
  tank: Tank;
  /** When `tank` was last read, as the query's `dataUpdatedAt`. */
  readAt: number;
  refetch: () => void;
  className: string;
  fallback?: ReactNode;
}) {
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
  if (!tank.photoUrl) return null;
  if (failed) return fallback;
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

/** Shows the Tank's Photo, and adds, replaces or deletes it. */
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
  const pick = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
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
  return (
    <div className="mb-6 space-y-3">
      <TankImage
        tank={tank}
        readAt={readAt}
        refetch={refetch}
        className="block max-h-96 max-w-full rounded-md"
        fallback={
          <p className="text-muted-foreground">The Photo couldn’t be loaded.</p>
        }
      />
      {pending && <p role="status">{upload.step}</p>}
      {upload.outcome === "saved" && (
        <div
          ref={feedback}
          tabIndex={-1}
          role="status"
          className="rounded-md bg-muted p-4"
        >
          Photo saved.
        </div>
      )}
      {deleted && <DeletedMessage>Photo deleted.</DeletedMessage>}
      {(unreadable || failed) && (
        <div className="rounded-md border border-destructive p-4">
          <div
            ref={feedback}
            tabIndex={-1}
            role="alert"
            className="space-y-3 text-destructive"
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

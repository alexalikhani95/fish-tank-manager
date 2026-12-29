import { useEffect, useId, useRef, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { session, refreshTankLogs, useOnline } from "../client";
import { ApiError } from "../session";
import { Button } from "./ui/button";

// The deleted row held focus, so its confirmation takes it over.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** The log's announcement after `DeleteLogEntry` completes. */
export function DeletedMessage({ children }: { children: string }) {
  return (
    <p
      ref={focusOnMount}
      tabIndex={-1}
      role="status"
      className="mb-4 rounded-md bg-muted p-4"
    >
      {children}
    </p>
  );
}

/**
 * Native modal supplies focus trapping, Escape and focus restoration. Dismissal
 * always goes through `close()`, because unmounting an open dialog loses focus.
 */
export function DeleteLogEntry({
  tankId,
  path,
  label,
  children,
  onClose,
  onComplete,
}: {
  tankId: string;
  path: string;
  label: string;
  children: ReactNode;
  onClose: () => void;
  onComplete: (message: string) => void;
}) {
  const online = useOnline();
  const dialog = useRef<HTMLDialogElement>(null);
  const cancel = useRef<HTMLButtonElement>(null);
  const feedback = useRef<HTMLParagraphElement>(null);
  const titleId = useId();
  const descriptionId = useId();
  // isPending renders too late to stop the second click of a double-click.
  const sending = useRef(false);
  const mutation = useMutation({
    mutationFn: () => session.request(path, { method: "DELETE" }),
    onSettled: async (_result, error) => {
      await refreshTankLogs(tankId);
      if (!error || (error instanceof ApiError && error.status === 404)) {
        onComplete(
          error
            ? `This ${label} is no longer available.`
            : `${label[0].toUpperCase()}${label.slice(1)} deleted.`,
        );
      }
    },
  });
  useEffect(() => {
    dialog.current?.showModal();
    cancel.current?.focus();
  }, []);
  useEffect(() => {
    if (mutation.isError) feedback.current?.focus();
  }, [mutation.isError]);
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-md border border-input bg-white p-5 backdrop:bg-black/50"
      onCancel={(event) => {
        if (mutation.isPending) event.preventDefault();
      }}
      // A repeated Escape closes the dialog even when cancel is prevented.
      onClose={() => {
        if (mutation.isPending) dialog.current?.showModal();
        else onClose();
      }}
    >
      <h2 id={titleId} className="mb-3 text-xl font-semibold">
        Delete {label}?
      </h2>
      <div id={descriptionId} className="mb-5 break-words whitespace-pre-wrap">
        {children}
        <p className="mt-3">This permanently removes the entry.</p>
      </div>
      {mutation.isError && (
        <p
          ref={feedback}
          tabIndex={-1}
          role="alert"
          className="mb-4 text-destructive"
        >
          Deletion was not confirmed. The entry may or may not have been
          removed.{" "}
          <button type="button" className="underline" onClick={close}>
            Check the log
          </button>{" "}
          before trying again.
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          ref={cancel}
          type="button"
          className="border border-input bg-white text-foreground hover:bg-muted"
          onClick={close}
          disabled={mutation.isPending}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className="bg-destructive text-white hover:bg-destructive/90"
          disabled={!online || mutation.isPending}
          onClick={() => {
            if (sending.current) return;
            sending.current = true;
            mutation.mutate(undefined, {
              onSettled: () => {
                sending.current = false;
              },
            });
          }}
        >
          {mutation.isPending ? "Deleting…" : `Delete ${label}`}
        </Button>
      </div>
    </dialog>
  );
}

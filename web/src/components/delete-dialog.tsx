import { useEffect, useId, useRef, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { session, useOnline } from "../client";
import { ApiError } from "../session";
import { Button } from "./ui/button";

const alreadyGone = (error: unknown) =>
  error instanceof ApiError && error.status === 404;

/**
 * Confirms, then sends one DELETE. Native modal supplies focus trapping, Escape
 * and focus restoration. Dismissal always goes through `close()`, because
 * unmounting an open dialog loses focus.
 */
export function DeleteDialog({
  path,
  label,
  children,
  unconfirmed,
  refresh,
  onClose,
  onComplete,
}: {
  path: string;
  label: string;
  children: ReactNode;
  /** Shown when the outcome is unknown. */
  unconfirmed: ReactNode;
  /** Awaited before the outcome is shown; `removed` when it is certainly gone. */
  refresh: (removed: boolean) => Promise<void> | void;
  onClose: () => void;
  /** `alreadyGone` when the server no longer had it (404). */
  onComplete: (alreadyGone: boolean) => void;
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
      const removed = !error || alreadyGone(error);
      await refresh(removed);
      if (removed) onComplete(!!error);
    },
  });
  const failed = mutation.isError && !alreadyGone(mutation.error);
  // Once removed, stay disabled until onComplete has taken this dialog away.
  const busy = !mutation.isIdle && !failed;
  useEffect(() => {
    dialog.current?.showModal();
    cancel.current?.focus();
  }, []);
  useEffect(() => {
    if (failed) feedback.current?.focus();
  }, [failed]);
  const close = () => dialog.current?.close();
  return (
    <dialog
      ref={dialog}
      aria-labelledby={titleId}
      aria-describedby={descriptionId}
      className="m-auto max-h-[90dvh] w-[calc(100%-2rem)] max-w-md overflow-y-auto rounded-md border border-input bg-white p-5 backdrop:bg-black/50"
      onCancel={(event) => {
        if (busy) event.preventDefault();
      }}
      // A repeated Escape closes the dialog even when cancel is prevented.
      onClose={() => {
        if (busy) dialog.current?.showModal();
        else onClose();
      }}
    >
      <h2 id={titleId} className="mb-3 text-xl font-semibold">
        Delete {label}?
      </h2>
      <div id={descriptionId} className="mb-5 break-words whitespace-pre-wrap">
        {children}
      </div>
      {failed && (
        <p
          ref={feedback}
          tabIndex={-1}
          role="alert"
          className="mb-4 text-destructive"
        >
          {unconfirmed}
        </p>
      )}
      <div className="flex flex-wrap gap-3">
        <Button
          ref={cancel}
          type="button"
          className="border border-input bg-white text-foreground hover:bg-muted"
          onClick={close}
          disabled={busy}
        >
          Cancel
        </Button>
        <Button
          type="button"
          className="bg-destructive text-white hover:bg-destructive/90"
          disabled={!online || busy}
          onClick={() => {
            if (sending.current) return;
            sending.current = true;
            mutation.mutate(undefined, {
              onError: (error) => {
                sending.current = alreadyGone(error);
              },
            });
          }}
        >
          {busy ? "Deleting…" : `Delete ${label}`}
        </Button>
      </div>
    </dialog>
  );
}

import type { ReactNode } from "react";
import { refreshTankLogs } from "../client";
import { DeleteDialog } from "./delete-dialog";

// The deleted row held focus, so its confirmation takes it over.
const focusOnMount = (element: HTMLElement | null) => element?.focus();

/** The log's announcement after `DeleteLogEntry` completes. */
export function DeletedMessage({ children }: { children: string }) {
  return (
    <p
      ref={focusOnMount}
      tabIndex={-1}
      role="status"
      className="mb-4 rounded-md bg-pale-blue p-4"
    >
      {children}
    </p>
  );
}

/** Confirms and deletes one entry of a Tank's log. */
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
  return (
    <DeleteDialog
      path={path}
      label={label}
      refresh={() => refreshTankLogs(tankId)}
      unconfirmed={
        <>
          Deletion was not confirmed. The entry may or may not have been
          removed.{" "}
          <button
            type="button"
            className="text-deep-blue underline"
            onClick={(event) => event.currentTarget.closest("dialog")?.close()}
          >
            Check the log
          </button>{" "}
          before trying again.
        </>
      }
      onClose={onClose}
      onComplete={(alreadyGone) =>
        onComplete(
          alreadyGone
            ? `This ${label} is no longer available.`
            : `${label[0].toUpperCase()}${label.slice(1)} deleted.`,
        )
      }
    >
      {children}
      <p className="mt-3">This permanently removes the entry.</p>
    </DeleteDialog>
  );
}

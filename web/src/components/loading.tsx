import { BackLink } from "./back-link";

/** Stands in for a whole screen below the Dashboard while it loads. */
export function Loading({ children }: { children: string }) {
  return (
    <div className="flex items-center gap-3">
      <BackLink />
      <p role="status">{children}</p>
    </div>
  );
}

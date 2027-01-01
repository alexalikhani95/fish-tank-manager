import { type ReactNode, useEffect, useRef } from "react";
import { BackLink } from "./back-link";

/** A screen's heading, beside its back link or, on the Dashboard, its `action`. */
export function Title({
  children,
  action,
}: {
  children: ReactNode;
  action?: ReactNode;
}) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    title.current?.focus();
  }, []);
  return (
    <div className="mb-5 flex items-center gap-3">
      {!action && <BackLink />}
      <h1
        ref={title}
        tabIndex={-1}
        className={`min-w-0 flex-1 outline-offset-4 font-bold tracking-tight break-words ${action ? "text-3xl" : "text-xl"}`}
      >
        {children}
      </h1>
      {action}
    </div>
  );
}

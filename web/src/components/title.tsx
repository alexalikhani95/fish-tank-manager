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
  return (
    <div className="mb-5 flex items-center gap-3">
      {!action && <BackLink />}
      <Heading className={`flex-1 ${action ? "text-3xl" : "text-xl"}`}>
        {children}
      </Heading>
      {action}
    </div>
  );
}

/** The heading alone, for a screen that places its back link elsewhere. Takes focus. */
export function Heading({
  children,
  className,
}: {
  children: ReactNode;
  className: string;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    heading.current?.focus();
  }, []);
  return (
    <h1
      ref={heading}
      tabIndex={-1}
      className={`min-w-0 outline-offset-4 font-bold tracking-tight break-words ${className}`}
    >
      {children}
    </h1>
  );
}

import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      data-slot="input"
      className={cn(
        "min-h-11 w-full min-w-0 rounded-md border border-pebble bg-white px-3 py-2 text-base shadow-xs outline-none focus-visible:border-deep-blue focus-visible:ring-2 focus-visible:ring-deep-blue/40 disabled:opacity-50 aria-invalid:border-red",
        className,
      )}
      {...props}
    />
  );
}

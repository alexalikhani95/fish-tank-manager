import type { ComponentProps } from "react";
import { cn } from "../../lib/utils";

const variants = {
  primary: "bg-deep-blue text-white hover:bg-deep-blue/90",
  secondary: "bg-pale-blue text-deep-blue hover:bg-pale-blue/70",
  /** Confirms a deletion. */
  destructive: "bg-red text-white hover:bg-red/90",
  /** Opens a deletion's confirmation. */
  delete: "border border-red bg-white text-red hover:bg-red/10",
};

// Adapted from shadcn/ui.
export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: keyof typeof variants }) {
  return (
    <button
      data-slot="button"
      className={cn(
        "inline-flex min-h-11 items-center justify-center rounded-md px-5 py-3 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-deep-blue disabled:pointer-events-none disabled:opacity-50",
        variants[variant],
        className,
      )}
      {...props}
    />
  );
}

import { cn } from "../../lib/utils";

const variants = {
  primary: "bg-deep-blue text-white hover:bg-deep-blue/90",
  secondary: "bg-pale-blue text-deep-blue hover:bg-pale-blue/70",
  /** Confirms a deletion. */
  destructive: "bg-red text-white hover:bg-red/90",
  /** Opens a deletion's confirmation. */
  delete: "border border-red bg-white text-red hover:bg-red/10",
};

export type ButtonVariant = keyof typeof variants;

/** The button look, also for links that act as buttons. */
export const buttonClass = (variant: ButtonVariant, className?: string) =>
  cn(
    "inline-flex min-h-11 items-center justify-center rounded-md px-5 py-3 text-sm font-semibold no-underline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-deep-blue disabled:pointer-events-none disabled:opacity-50",
    variants[variant],
    className,
  );

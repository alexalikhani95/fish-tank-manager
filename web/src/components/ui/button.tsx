import type { ComponentProps } from "react";
import { buttonClass, type ButtonVariant } from "./button-class";

// Adapted from shadcn/ui.
export function Button({
  variant = "primary",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: ButtonVariant }) {
  return (
    <button
      data-slot="button"
      className={buttonClass(variant, className)}
      {...props}
    />
  );
}

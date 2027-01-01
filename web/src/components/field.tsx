import type { ComponentProps, ReactNode } from "react";
import { Input } from "./ui/input";
import { Label } from "./ui/label";

/** A labelled input whose error is announced as its accessible description. */
export function Field({
  id,
  label,
  error,
  before,
  after,
  ...props
}: ComponentProps<"input"> & {
  id: string;
  label: string;
  error: string;
  /** Controls on the input's line. */
  before?: ReactNode;
  after?: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor={id}>{label}</Label>
      <div className="flex items-center gap-1.5">
        {before}
        <Input
          id={id}
          autoComplete="off"
          aria-invalid={!!error}
          aria-describedby={`${id}-error`}
          className="min-h-12"
          {...props}
        />
        {after}
      </div>
      <p id={`${id}-error`} className="text-sm text-red">
        {error}
      </p>
    </div>
  );
}

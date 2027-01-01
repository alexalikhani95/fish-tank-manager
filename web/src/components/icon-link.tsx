import type { LucideIcon } from "lucide-react";
import { Link } from "react-router";

/** A round link that shows only an icon. `label` is its accessible name. */
export function IconLink({
  to,
  state,
  label,
  icon: Icon,
}: {
  to: string;
  state?: object;
  label: string;
  icon: LucideIcon;
}) {
  return (
    <Link
      to={to}
      state={state}
      aria-label={label}
      className="size-11 shrink-0 justify-center rounded-full bg-white text-ink"
    >
      <Icon aria-hidden size={20} />
    </Link>
  );
}

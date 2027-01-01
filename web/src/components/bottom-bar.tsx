import type { ReactNode } from "react";

/**
 * A screen's main buttons, kept at the bottom of the column. Must be the last
 * child of a `flex flex-1 flex-col` section. styles.css keeps focused controls
 * clear of it.
 */
export function BottomBar({ children }: { children: ReactNode }) {
  return (
    <div
      data-bottom-bar
      className="sticky bottom-0 z-10 -mx-gutter mt-auto flex gap-2.5 border-t border-mist bg-white px-gutter pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]"
    >
      {children}
    </div>
  );
}

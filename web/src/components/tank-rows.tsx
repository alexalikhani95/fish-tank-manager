import { Minus, Plus, type LucideIcon } from "lucide-react";
import { flushSync } from "react-dom";
import { newRow, rowId, wholeCount, type TankRow } from "../tank-rows";
import { Button } from "./ui/button";
import { Field } from "./field";

const MAX_ROWS = 100; // The API's limit.

const focus = (id: string) => document.getElementById(id)?.focus();

/** The Tank form's editable list of Fish or Plants. Only Fish have a count. */
export function TankRows({
  kind,
  rows,
  onChange,
  disabled,
  error,
  rowError,
}: {
  kind: "fish" | "plants";
  rows: TankRow[];
  onChange: (rows: TankRow[]) => void;
  disabled: boolean;
  /** About the list as a whole. */
  error: string;
  rowError: (row: TankRow, part: "name" | "count") => string;
}) {
  const one = kind === "fish" ? "Fish" : "Plant";
  const addId = `tank-${kind}-add`;
  const edit = (row: TankRow, change: Partial<TankRow>) =>
    onChange(rows.map((r) => (r === row ? { ...r, ...change } : r)));
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold">
        {kind === "fish" ? "Fish" : "Plants"} (optional)
      </legend>
      <div className="divide-y divide-mist rounded-2xl bg-white px-3.5">
        {rows.map((row, index) => {
          const label = `${one} ${index + 1}`;
          const named = `${label}${row.name.trim() && `: ${row.name.trim()}`}`;
          const count = wholeCount(row.count);
          const name = (
            <Field
              id={rowId(kind, row.key, "name")}
              label={`${label} name`}
              value={row.name}
              onChange={(e) => edit(row, { name: e.target.value })}
              disabled={disabled}
              error={rowError(row, "name")}
            />
          );
          const remove = (
            <Button
              type="button"
              id={rowId(kind, row.key, "remove")}
              aria-label={`Remove ${named}`}
              variant="secondary"
              className="min-h-12 px-3"
              disabled={disabled}
              onClick={() => {
                const left = rows.filter((r) => r !== row);
                flushSync(() => onChange(left));
                // The row that took its place, else the new last one.
                const next = left[index] ?? left.at(-1);
                focus(next ? rowId(kind, next.key, "remove") : addId);
              }}
            >
              Remove
            </Button>
          );
          return (
            <div key={row.key} className="space-y-2 pt-3 pb-1">
              {kind === "fish" ? (
                <>
                  {name}
                  <Field
                    id={rowId(kind, row.key, "count")}
                    label={`${label} count`}
                    inputMode="numeric"
                    className="min-h-12 w-16 text-center"
                    value={row.count}
                    onChange={(e) => edit(row, { count: e.target.value })}
                    disabled={disabled}
                    error={rowError(row, "count")}
                    before={
                      <StepButton
                        icon={Minus}
                        label={`Decrease ${named}`}
                        disabled={disabled}
                        off={count === undefined || count === 1}
                        onClick={() => edit(row, { count: `${count! - 1}` })}
                      />
                    }
                    after={
                      <>
                        <StepButton
                          icon={Plus}
                          label={`Increase ${named}`}
                          disabled={disabled}
                          off={count === 9999}
                          onClick={() =>
                            edit(row, { count: `${(count ?? 0) + 1}` })
                          }
                        />
                        <div className="ml-auto">{remove}</div>
                      </>
                    }
                  />
                </>
              ) : (
                <div className="flex items-start gap-2">
                  <div className="min-w-0 flex-1">{name}</div>
                  {/* Level with the input beside it, below that input's label. */}
                  <div className="mt-7">{remove}</div>
                </div>
              )}
            </div>
          );
        })}
        <div className="py-1">
          {error && <p className="pt-2 text-sm text-red">{error}</p>}
          {rows.length >= MAX_ROWS && (
            <p className="pt-2 text-sm text-slate">
              {MAX_ROWS} rows is the most a Tank can list.
            </p>
          )}
          <Button
            type="button"
            id={addId}
            variant="secondary"
            className="min-h-12 bg-transparent px-0 hover:bg-transparent hover:underline"
            disabled={disabled || rows.length >= MAX_ROWS}
            onClick={() => {
              const row = newRow();
              flushSync(() => onChange([...rows, row]));
              focus(rowId(kind, row.key, "name"));
            }}
          >
            Add {one}
          </Button>
        </div>
      </div>
    </fieldset>
  );
}

/**
 * Minus or plus beside a Fish count. At its limit it is only `aria-disabled`:
 * natively disabling the button just pressed would drop the focus.
 */
function StepButton({
  icon: Icon,
  label,
  off,
  disabled,
  onClick,
}: {
  icon: LucideIcon;
  label: string;
  /** Nothing to step to. */
  off: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      aria-label={label}
      aria-disabled={off || disabled}
      disabled={disabled}
      className="size-11 shrink-0 rounded-full p-0 aria-disabled:opacity-50"
      onClick={off ? undefined : onClick}
    >
      <Icon aria-hidden size={20} />
    </Button>
  );
}

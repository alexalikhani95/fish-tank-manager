import { flushSync } from "react-dom";
import { newRow, rowId, type TankRow } from "../tank-rows";
import { Button } from "./ui/button";
import { Field } from "./field";

const MAX_ROWS = 100; // The API's limit.
const buttonStyle =
  "min-h-12 border border-input bg-white text-foreground hover:bg-muted";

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
    <fieldset className="min-w-0 space-y-4">
      <legend className="mb-2 text-lg font-semibold">
        {kind === "fish" ? "Fish" : "Plants"} (optional)
      </legend>
      {rows.map((row, index) => {
        const label = `${one} ${index + 1}`;
        return (
          <div key={row.key} className="flex flex-wrap items-start gap-3">
            <div className={kind === "fish" ? "basis-full" : "min-w-0 flex-1"}>
              <Field
                id={rowId(kind, row.key, "name")}
                label={`${label} name`}
                value={row.name}
                onChange={(e) => edit(row, { name: e.target.value })}
                disabled={disabled}
                error={rowError(row, "name")}
              />
            </div>
            {kind === "fish" && (
              <div className="min-w-0 flex-1">
                <Field
                  id={rowId(kind, row.key, "count")}
                  label={`${label} count`}
                  inputMode="numeric"
                  value={row.count}
                  onChange={(e) => edit(row, { count: e.target.value })}
                  disabled={disabled}
                  error={rowError(row, "count")}
                />
              </div>
            )}
            <Button
              type="button"
              id={rowId(kind, row.key, "remove")}
              aria-label={`Remove ${label}${row.name.trim() && `: ${row.name.trim()}`}`}
              // Level with the input beside it, below that input's label.
              className={`${buttonStyle} mt-7`}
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
          </div>
        );
      })}
      {error && <p className="text-sm text-destructive">{error}</p>}
      {rows.length >= MAX_ROWS && (
        <p className="text-sm text-muted-foreground">
          {MAX_ROWS} rows is the most a Tank can list.
        </p>
      )}
      <Button
        type="button"
        id={addId}
        className={buttonStyle}
        disabled={disabled || rows.length >= MAX_ROWS}
        onClick={() => {
          const row = newRow();
          flushSync(() => onChange([...rows, row]));
          focus(rowId(kind, row.key, "name"));
        }}
      >
        Add {one}
      </Button>
    </fieldset>
  );
}

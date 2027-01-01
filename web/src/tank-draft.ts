import { refreshTankLogs, refreshTanks, session, type Tank } from "./client";
import { ApiError, type User } from "./session";
import { newRow, type TankRow } from "./tank-rows";
import { toLitres, volumeText } from "./volume";

/** The Tank form as typed. */
export type TankDraft = {
  /** The Tank as the form first showed it; absent when adding one. */
  original?: Tank;
  name: string;
  /** In `volumeUnit`. */
  volume: string;
  volumeUnit: User["volumeUnit"];
  brand: string;
  model: string;
  fish: TankRow[];
  plants: TankRow[];
  /**
   * A save may have been recorded, so `original` no longer tells us what the
   * server holds: send every field, and never go back to a partial patch.
   */
  unconfirmed: boolean;
  /** The save in progress. Gives nothing if the draft was dropped meanwhile. */
  saving?: Promise<SaveResult | undefined>;
};

export type SaveResult = {
  saved?: Tank;
  error?: unknown;
  unconfirmed: boolean;
  /**
   * The row keys in the order sent. The API names a bad row by its position
   * there, which skips blank rows; the error must find its row, even after
   * others are added or removed.
   */
  sent: { fish: number[]; plants: number[] };
};

// In the query cache, so that clearing the User clears it. Not under ['tanks', id]:
// refreshing a Tank would try to fetch it. `null` is Add Tank.
const draftKey = (tankId?: string) => ["tank-draft", tankId ?? null];
// It never has an observer, and would otherwise expire after five minutes.
session.client.setQueryDefaults(["tank-draft"], { gcTime: Infinity });

const stored = (tankId?: string) =>
  session.client.getQueryData<TankDraft>(draftKey(tankId));

export const dropDraft = (tankId?: string) =>
  session.client.removeQueries({ queryKey: draftKey(tankId), exact: true });

const shownVolume = ({
  original,
  volumeUnit,
}: Pick<TankDraft, "original" | "volumeUnit">) =>
  original ? volumeText(original.volumeLitres, volumeUnit) : "";

/** What was typed before, else the Tank's own values, else a blank form. */
export function openDraft(
  tank: Tank | undefined,
  volumeUnit: User["volumeUnit"],
): TankDraft {
  const draft = stored(tank?._id);
  // Only a typed Volume keeps the unit it was typed in.
  if (draft && draft.volume !== shownVolume(draft)) return draft;
  return {
    original: tank,
    name: tank?.name ?? "",
    brand: tank?.brand ?? "",
    model: tank?.model ?? "",
    fish: (tank?.fish ?? []).map((row) => newRow(row.name, String(row.count))),
    plants: (tank?.plants ?? []).map((row) => newRow(row.name)),
    unconfirmed: false,
    ...draft,
    volumeUnit,
    volume: shownVolume({ original: draft?.original ?? tank, volumeUnit }),
  };
}

/** Keep the form for the next visit, or nothing if nothing was changed. */
export function keepDraft(draft: TankDraft) {
  const tankId = draft.original?._id;
  // Signed out, with the form not yet off the screen.
  if (!session.client.getQueryData(session.me.queryKey)) return;
  if (draft.unconfirmed || draft.saving || edited(draft))
    session.client.setQueryData(draftKey(tankId), draft);
  else dropDraft(tankId);
}

/** A completely blank row is ignored; a half-filled one is sent to validation. */
export const filled = (row: TankRow) => !!(row.name.trim() || row.count.trim());

/** Every field as the API takes it. */
export function tankValues(draft: TankDraft) {
  const { original, volumeUnit } = draft;
  // Full-precision litres are stored, only display rounds.
  const amount = Number(draft.volume); // "" is 0, so it fails the same check.
  return {
    name: draft.name.trim(),
    // Converting an untouched Volume back could change what is stored.
    volumeLitres:
      original && amount === Number(shownVolume(draft))
        ? original.volumeLitres
        : toLitres(amount, volumeUnit),
    brand: draft.brand.trim(),
    model: draft.model.trim(),
    fish: draft.fish.filter(filled).map((row) => ({
      name: row.name.trim(),
      count: Number(row.count),
    })),
    plants: draft.plants
      .filter(filled)
      .map((row) => ({ name: row.name.trim() })),
  };
}

/** The fields that differ from the Tank first shown. */
function changes(draft: TankDraft, original: Tank) {
  // By content: an array is never `===` another. Rows are rebuilt with the keys
  // in one order, so that only their values can differ.
  const before = {
    ...original,
    fish: original.fish.map(({ name, count }) => ({ name, count })),
    plants: original.plants.map(({ name }) => ({ name })),
  };
  return Object.fromEntries(
    Object.entries(tankValues(draft)).filter(
      ([key, value]) =>
        JSON.stringify(value) !==
        JSON.stringify(before[key as keyof typeof before]),
    ),
  );
}

/** The fields to send; none when there is nothing to save. */
export const tankPatch = (draft: TankDraft) =>
  draft.original && !draft.unconfirmed
    ? changes(draft, draft.original)
    : tankValues(draft);

const edited = (draft: TankDraft) =>
  draft.original
    ? Object.keys(changes(draft, draft.original)).length > 0
    : [draft.name, draft.volume, draft.brand, draft.model].some((text) =>
        text.trim(),
      ) || [...draft.fish, ...draft.plants].some(filled);

/**
 * Send the form once, and return it as saving. The draft records how that ends,
 * whether or not the form is still open; a form that is follows `saving`.
 */
export function saveTank(draft: TankDraft): TankDraft {
  const { original } = draft;
  const tankId = original?._id;
  // Sign-out and the Tank's deletion drop the draft: then leave all as it is.
  const dropped = () => stored(tankId)?.saving !== saving;
  const send = async (): Promise<SaveResult | undefined> => {
    let saved: Tank | undefined;
    let error: unknown;
    try {
      saved = await session.request<Tank>(
        original ? `tanks/${tankId}` : "tanks",
        {
          method: original ? "PATCH" : "POST",
          body: JSON.stringify(tankPatch(draft)),
        },
      );
    } catch (cause) {
      error = cause;
    }
    if (dropped()) return;
    // Validation errors did not write. Any other failure may have.
    const rejected = error instanceof ApiError && error.status === 400;
    if (!rejected) {
      await (tankId ? refreshTankLogs(tankId) : refreshTanks());
      if (dropped()) return;
    }
    const unconfirmed = draft.unconfirmed || (!saved && !rejected);
    if (saved) {
      dropDraft(tankId);
      if (!original) session.client.setQueryData(["tanks", saved._id], saved);
    } else keepDraft({ ...draft, unconfirmed });
    const keys = (rows: TankRow[]) => rows.filter(filled).map((row) => row.key);
    return {
      saved,
      error,
      unconfirmed,
      sent: { fish: keys(draft.fish), plants: keys(draft.plants) },
    };
  };
  const saving = send();
  const pending = { ...draft, saving };
  keepDraft(pending);
  return pending;
}

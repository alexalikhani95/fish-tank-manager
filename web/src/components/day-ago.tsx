import { formatDayAgo } from "../day";

/** In a narrow column this wraps before "(12 days ago)", never inside it. */
export function DayAgo({ at }: { at: string }) {
  const [day, ago] = formatDayAgo(at).split(/ (?=\()/);
  return (
    <>
      {day} <span className="whitespace-nowrap">{ago}</span>
    </>
  );
}

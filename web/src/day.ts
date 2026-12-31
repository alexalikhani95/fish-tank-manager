// WaterChange dates are calendar days (`YYYY-MM-DD`), never instants (lld.md → Data model).
const pad = (n: number) => String(n).padStart(2, "0");

/** The day the User's own clock shows: the form default. */
export const localToday = (now = new Date()) =>
  `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;

// UTC midnight of a calendar day: no timezone or clock change can shift it.
function utcDate(at: string) {
  const [year, month, day] = at.split("-").map(Number);
  const date = new Date(0);
  date.setUTCFullYear(year, month - 1, day);
  return date;
}

/** "1 Nov 2026" from the day's own components. */
export function formatDay(at: string) {
  return utcDate(at).toLocaleDateString("en-GB", {
    timeZone: "UTC",
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

/** The day, plus how long ago it was on the User's own clock unless it is ahead. */
export function formatDayAgo(at: string, now = new Date()) {
  const days =
    (utcDate(localToday(now)).getTime() - utcDate(at).getTime()) / 86_400_000;
  if (days < 0) return formatDay(at);
  const ago =
    days === 0 ? "today" : days === 1 ? "yesterday" : `${days} days ago`;
  return `${formatDay(at)} (${ago})`;
}

import { afterEach, expect, test } from "vitest";
import { formatDay, formatDayAgo, localToday } from "./day";

const originalTz = process.env.TZ;
afterEach(() => {
  process.env.TZ = originalTz;
});

test("formats a day the same in every timezone", () => {
  for (const tz of ["Pacific/Kiritimati", "Pacific/Pago_Pago", "UTC"]) {
    process.env.TZ = tz;
    expect(formatDay("2026-11-08")).toBe("8 Nov 2026");
    expect(formatDay("2024-02-29")).toBe("29 Feb 2024");
    expect(formatDay("2027-01-01")).toBe("1 Jan 2027");
  }
});

test("local today is the local calendar day, not the UTC one", () => {
  const instant = new Date("2026-11-08T12:00:00Z");
  process.env.TZ = "Pacific/Kiritimati"; // UTC+14
  expect(localToday(instant)).toBe("2026-11-09");
  process.env.TZ = "Pacific/Pago_Pago"; // UTC−11
  expect(localToday(instant)).toBe("2026-11-08");
  process.env.TZ = "Europe/London"; // 23:30 UTC is already tomorrow in BST
  expect(localToday(new Date("2026-06-30T23:30:00Z"))).toBe("2026-07-01");
});

test("says how long ago in calendar days across month and year ends", () => {
  process.env.TZ = "UTC";
  const now = new Date(2027, 0, 1, 12);
  expect(formatDayAgo("2027-01-01", now)).toBe("1 Jan 2027 (today)");
  expect(formatDayAgo("2026-12-31", now)).toBe("31 Dec 2026 (yesterday)");
  expect(formatDayAgo("2026-12-01", now)).toBe("1 Dec 2026 (31 days ago)");
  expect(formatDayAgo("2026-01-01", now)).toBe("1 Jan 2026 (365 days ago)");
  expect(formatDayAgo("2024-02-28", new Date(2024, 2, 1))).toBe(
    "28 Feb 2024 (2 days ago)",
  );
  // The one-day slack allows tomorrow; a future day gets no label.
  expect(formatDayAgo("2027-01-02", now)).toBe("2 Jan 2027");
});

test("counts days on the User's own clock, whatever the clocks did", () => {
  process.env.TZ = "Europe/London";
  // 23-hour day: clocks went forward on 29 March 2026.
  expect(formatDayAgo("2026-03-29", new Date(2026, 2, 30, 0, 30))).toBe(
    "29 Mar 2026 (yesterday)",
  );
  expect(formatDayAgo("2026-03-28", new Date(2026, 2, 30, 0, 30))).toBe(
    "28 Mar 2026 (2 days ago)",
  );
  // 25-hour day: clocks went back on 25 October 2026.
  expect(formatDayAgo("2026-10-25", new Date(2026, 9, 25, 23, 30))).toBe(
    "25 Oct 2026 (today)",
  );
  expect(formatDayAgo("2026-10-24", new Date(2026, 9, 26, 0, 30))).toBe(
    "24 Oct 2026 (2 days ago)",
  );
  process.env.TZ = "Pacific/Kiritimati"; // UTC+14
  expect(formatDayAgo("2026-11-09", new Date("2026-11-08T12:00:00Z"))).toBe(
    "9 Nov 2026 (today)",
  );
});

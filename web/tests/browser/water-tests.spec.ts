import { expect, test, type Locator, type Page } from "@playwright/test";
import {
  api,
  createTank,
  openInApp,
  openMore,
  signIn,
  refocus,
  fits,
} from "./helpers";

test("WaterTests save partial Readings, preserve zero and show history and both summaries", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "WaterTest Tank", 80);
  await page.goto("/");
  await page
    .getByRole("link", { name: "Log water test for WaterTest Tank" })
    .click();
  await expect(
    page.getByRole("heading", { name: "Log water test" }),
  ).toBeFocused();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-02");
  await page.getByLabel("Ammonia (ppm)", { exact: true }).fill("0");
  await page.getByLabel("Salinity (SG)", { exact: true }).fill("1.025");
  await page.getByLabel("Note (optional)").fill("  after dosing  ");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(
    page.getByRole("status").filter({ hasText: "Water test saved." }),
  ).toBeVisible();
  const log = page.getByRole("list", { name: "History" });
  await expect(log).toContainText("Ammonia: 0.00 ppm");
  await expect(log).toContainText("Salinity: 1.025 SG");
  await expect(log).toContainText("after dosing");
  await expect(log).not.toContainText("Nitrate");
  await expect(
    page.getByRole("region", { name: "Latest water test" }),
  ).toContainText("2 Nov 2026");
  await expect(log.getByText("2 Nov 2026", { exact: true })).toBeVisible();
  const trend = page.getByRole("region", { name: "Water test trend" });
  const parameter = trend.getByRole("combobox", { name: "Parameter" });
  await expect(parameter).toHaveValue("ammonia");
  await expect(parameter.getByRole("option")).toHaveText([
    "Ammonia",
    "Salinity",
  ]);
  await expect(
    trend.getByRole("img", { name: "2 Nov 2026: 0.00 ppm", exact: true }),
  ).toBeVisible();
  await parameter.selectOption("salinity");
  await expect(
    trend.getByRole("img", { name: "2 Nov 2026: 1.025 SG", exact: true }),
  ).toBeVisible();
  await page.reload();
  await expect(log).toContainText("Salinity: 1.025 SG");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^WaterTest Tank/ }),
  ).toContainText("Last water test2 Nov 2026");
  await page.goto(`/tanks/${id}`);
  await page.getByRole("link", { name: "Log water test", exact: true }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-03");
  await page.getByLabel("Nitrate (ppm)", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(log.getByRole("listitem")).toHaveText([
    /3 Nov 2026.*Nitrate: 20 ppm/,
    /2 Nov 2026.*Ammonia: 0.00 ppm.*Salinity: 1.025 SG/,
  ]);
  await expect(parameter).toHaveValue("nitrate");
  await expect(
    trend.getByRole("img", { name: "3 Nov 2026: 20 ppm", exact: true }),
  ).toBeVisible();
  await parameter.selectOption("ammonia");
  await expect(
    trend.getByRole("img", { name: "2 Nov 2026: 0.00 ppm", exact: true }),
  ).toBeVisible();
});

test("WaterTest Fahrenheit entry: validation, offline retention, pending and unconfirmed save without retry", async ({
  page,
  context,
}) => {
  await signIn(page);
  const id = await createTank(page, "Warm Tank", 50);
  const otherId = await createTank(page, "Untested Tank", 10);
  const preference = await page.evaluate(
    async () =>
      (
        await fetch("/api/v1/me", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ temperatureUnit: "F" }),
        })
      ).status,
  );
  expect(preference).toBe(200);
  try {
    await page.goto(`/tanks/${id}/water-test`);
    const date = page.getByLabel("Date", { exact: true });
    const ammonia = page.getByLabel("Ammonia (ppm)", { exact: true });
    const temperature = page.getByLabel("Temperature (°F)", { exact: true });
    const note = page.getByLabel("Note (optional)");
    const save = page.getByRole("button", { name: "Save water test" });
    const today = await page.evaluate(() => {
      const now = new Date();
      return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
    });
    await expect(date).toHaveValue(today);
    let posts = 0;
    page.on("request", (request) => {
      if (request.method() === "POST" && request.url().endsWith("/water-tests"))
        posts++;
    });
    await save.click();
    await expect(ammonia).toBeFocused();
    await expect(ammonia).toHaveAccessibleDescription(
      "Enter at least one Reading.",
    );
    for (const value of ["-1", "ten", "Infinity"]) {
      await ammonia.fill(value);
      await save.click();
      await expect(ammonia).toHaveAccessibleDescription(
        "Enter a number of at least 0 ppm.",
      );
    }
    await ammonia.fill("");
    await temperature.fill("31.9");
    await save.click();
    await expect(temperature).toBeFocused();
    await expect(temperature).toHaveAccessibleDescription(
      "Enter a number of at least 32 °F.",
    );
    expect(posts).toBe(0);
    await temperature.fill("77.26");
    await date.fill("2999-01-01");
    await save.click();
    await expect(date).toHaveAccessibleDescription(
      "Date cannot be in the future",
    );
    expect(posts).toBe(1);
    await date.fill("2026-11-04");
    await note.fill("Warm water");
    await context.setOffline(true);
    await expect(save).toBeDisabled();
    await expect(temperature).toHaveValue("77.26");
    await expect(note).toHaveValue("Warm water");
    await context.setOffline(false);
    await expect(save).toBeEnabled();
    expect(posts).toBe(1);
    await page.route("**/api/v1/tanks/*/water-tests", (route) =>
      route.request().method() === "POST" ? route.abort() : route.fallback(),
    );
    await save.click();
    await expect(page.getByRole("alert")).toContainText(
      "Your water test was not confirmed as saved",
    );
    await expect(page.getByRole("alert")).toBeFocused();
    await expect(temperature).toHaveValue("77.26");
    await expect(note).toHaveValue("Warm water");
    expect(posts).toBe(2);
    await page.unroute("**/api/v1/tanks/*/water-tests");
    await page.getByRole("link", { name: "check the log" }).click();
    await expect(
      page.getByText("No water changes or water tests yet."),
    ).toBeVisible();
    expect(posts).toBe(2);
    await page
      .getByRole("link", { name: "Log water test", exact: true })
      .click();
    await temperature.fill("77.26");
    await date.fill("2026-11-04");
    // Hold the real POST before forwarding, so pending state is deterministic.
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/v1/tanks/*/water-tests", async (route) => {
      if (route.request().method() === "POST") await gate;
      await route.continue();
    });
    await save.click();
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await expect(temperature).toBeDisabled();
    release();
    await expect(
      page.getByRole("status").filter({ hasText: "Water test saved." }),
    ).toBeVisible();
    expect(posts).toBe(3);
    const log = page.getByRole("list", { name: "History" });
    await expect(log).toContainText("Temperature: 77.3 °F");
    const trend = page.getByRole("region", { name: "Water test trend" });
    await expect(
      trend.getByText("Temperature (°F)", { exact: true }),
    ).toBeVisible();
    const point = trend.getByRole("img", {
      name: "4 Nov 2026: 77.3 °F",
      exact: true,
    });
    await expect(point).toBeVisible();
    await point.hover();
    await expect(trend.getByText("77.3 °F", { exact: true })).toBeVisible();
    // API is canonical Celsius; the visible log converts back to Fahrenheit.
    const stored = await page.evaluate(
      async (id) =>
        (await (await fetch(`/api/v1/tanks/${id}/water-tests`)).json())[0]
          .readings,
      id,
    );
    expect(stored.temperature).toBeCloseTo(25.1444444444, 8);
    await page.reload();
    await expect(log).toContainText("Temperature: 77.3 °F");
    // Client-side Tank switches remount both history and form values.
    await openInApp(page, `/tanks/${otherId}`);
    await expect(
      page.getByRole("heading", { name: "Untested Tank" }),
    ).toBeVisible();
    await expect(
      page.getByText("No water changes or water tests yet."),
    ).toBeVisible();
    await expect(log).toHaveCount(0);
    await expect(trend).toHaveCount(0);
    await openInApp(page, `/tanks/${id}/water-test`);
    await temperature.fill("80");
    await note.fill("Only Warm Tank");
    await openInApp(page, `/tanks/${otherId}/water-test`);
    await expect(
      page.getByText("Untested Tank", { exact: true }),
    ).toBeVisible();
    await expect(temperature).toHaveValue("");
    await expect(note).toHaveValue("");
    await page.goto("/tanks/missing/water-test");
    await expect(
      page.getByRole("heading", { name: "Tank not found" }),
    ).toBeVisible();
    await expect(save).toHaveCount(0);
  } finally {
    await context.setOffline(false);
    await page.evaluate(async () =>
      fetch("/api/v1/me", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ temperatureUnit: "C" }),
      }),
    );
  }
});

test("Trends retain same-day Readings in creation order, keep selection on refresh and reset per Tank", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Trend Tank", 80);
  const otherId = await createTank(page, "Other Trend Tank", 30);
  const record = async (
    tankId: string,
    at: string,
    readings: Record<string, number>,
  ) => {
    const status = await page.evaluate(
      async ({ tankId, at, readings }) =>
        (
          await fetch(`/api/v1/tanks/${tankId}/water-tests`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ at, readings }),
          })
        ).status,
      { tankId, at, readings },
    );
    expect(status).toBe(201);
  };
  await record(id, "2026-11-01", { nitrate: 5 });
  await record(id, "2026-11-02", { nitrate: 10 });
  await record(id, "2026-11-02", { ammonia: 0.25, nitrate: 20, ph: 7.2 });
  await record(otherId, "2026-11-01", { nitrate: 90 });
  await record(otherId, "2026-11-03", { temperature: 25 });
  await page.goto(`/tanks/${id}`);
  const trend = page.getByRole("region", { name: "Water test trend" });
  const parameter = trend.getByRole("combobox", { name: "Parameter" });
  await expect(parameter).toHaveValue("ammonia");
  await expect(parameter.getByRole("option")).toHaveText([
    "Ammonia",
    "Nitrate",
    "pH",
  ]);
  // A refreshed newest test must not change a still-valid default selection.
  await page.clock.install();
  await record(id, "2026-11-03", { nitrite: 0.1 });
  await page.clock.fastForward(31_000);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
  );
  await expect(
    parameter.getByRole("option", { name: "Nitrite", exact: true }),
  ).toBeAttached();
  await expect(parameter).toHaveValue("ammonia");
  await parameter.selectOption("nitrate");
  const points = trend.getByRole("img");
  const expectedPoints = [
    "1 Nov 2026: 5 ppm",
    "2 Nov 2026: 10 ppm",
    "2 Nov 2026: 20 ppm",
  ];
  await expect(points).toHaveCount(3);
  const positions = [];
  for (const [index, point] of (await points.all()).entries()) {
    await expect(point).toHaveAccessibleName(expectedPoints[index]);
    await expect(point).toBeVisible();
    positions.push((await point.boundingBox())!.x);
  }
  expect(positions[0]).toBeLessThan(positions[1]);
  expect(positions[1]).toBe(positions[2]);
  // Hovering a shared position shows both Readings, in the same order.
  await points.nth(2).hover();
  await expect(trend.getByText(/^\d+ ppm$/)).toHaveText(["10 ppm", "20 ppm"]);
  await record(id, "2026-11-03", { ammonia: 0.5, nitrate: 30 });
  await page.clock.fastForward(31_000);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
  );
  await expect(parameter).toHaveValue("nitrate");
  await expect(
    trend.getByRole("img", { name: "3 Nov 2026: 30 ppm", exact: true }),
  ).toBeVisible();
  await openInApp(page, `/tanks/${otherId}`);
  await expect(
    page.getByRole("heading", { name: "Other Trend Tank", exact: true }),
  ).toBeVisible();
  await expect(parameter).toHaveValue("temperature");
  await expect(parameter.getByRole("option")).toHaveText([
    "Nitrate",
    "Temperature",
  ]);
  await expect(
    trend.getByRole("img", { name: "3 Nov 2026: 25.0 °C", exact: true }),
  ).toBeVisible();
  await expect(trend.getByRole("img")).toHaveCount(1);
  await parameter.selectOption("nitrate");
  await expect(
    trend.getByRole("img", { name: "1 Nov 2026: 90 ppm", exact: true }),
  ).toBeVisible();
  await openInApp(page, `/tanks/${id}`);
  await expect(parameter).toHaveValue("ammonia");
  await expect(points).toHaveCount(2);
  await expect(points.nth(0)).toHaveAccessibleName("2 Nov 2026: 0.25 ppm");
  await expect(points.nth(1)).toHaveAccessibleName("3 Nov 2026: 0.50 ppm");
  expect(await fits(page)).toBe(true);
});

test("the Trend places Readings by date, coloured, with WaterChanges marked", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Marked Tank", 40);
  const change = (at: string) =>
    api(page, `tanks/${id}/water-changes`, "POST", { at, percent: 20 });
  await createTest(page, id, { at: "2026-11-05", readings: { nitrate: 50 } });
  await change("2026-11-04");
  await page.goto(`/tanks/${id}`);
  const trend = page.getByRole("region", { name: "Water test trend" });
  const points = trend.getByRole("img");
  const markers = trend.locator(".recharts-reference-line line");
  const explanation = trend.getByText("Dashed lines are water changes.");
  const middle = async (locator: Locator) => {
    const { x, width } = (await locator.boundingBox())!;
    return x + width / 2;
  };
  // A single Reading still draws, with no mark for a WaterChange before it.
  await expect(points).toHaveCount(1);
  await expect(points).toBeVisible();
  await expect(
    page.getByRole("list", { name: "History" }).getByRole("listitem"),
  ).toHaveCount(2);
  await expect(markers).toHaveCount(0);
  await expect(explanation).toHaveCount(0);

  // On the first and last days counts; outside them does not.
  for (const at of ["05", "07", "07", "15", "16"])
    await change(`2026-11-${at}`);
  await createTest(page, id, { at: "2026-11-07", readings: { nitrate: 10 } });
  await createTest(page, id, {
    at: "2026-11-15",
    readings: { nitrate: 90, gh: 8 },
  });
  await page.reload();
  await expect(points).toHaveCount(3);
  await expect(markers).toHaveCount(3);
  await expect(explanation).toBeVisible();
  const x = [];
  for (const index of [0, 1, 2]) {
    x.push(await middle(points.nth(index)));
    // The water-change log is newest first.
    expect(await middle(markers.nth(2 - index))).toBeCloseTo(x[index], 0);
  }
  // Two days, then eight.
  expect((x[2] - x[1]) / (x[1] - x[0])).toBeCloseTo(4, 1);
  const fill = (point: Locator) =>
    point.evaluate((element) => getComputedStyle(element).fill);
  expect(await fill(points.nth(0))).toBe("rgb(226, 87, 46)");
  expect(await fill(points.nth(1))).toBe("rgb(246, 183, 60)");
  // An uncoloured Parameter's points are Deep blue; its one Reading has one mark.
  await trend.getByRole("combobox").selectOption("gh");
  await expect(points).toHaveCount(1);
  expect(await fill(points)).toBe("rgb(11, 95, 184)");
  await expect(markers).toHaveCount(1);
  expect(await middle(markers)).toBeCloseTo(await middle(points), 0);
  expect(await fits(page)).toBe(true);

  // Without the water-change log, the Trend has no marks.
  await page.route(`**/api/v1/tanks/${id}/water-changes`, (route) =>
    route.fulfill({ status: 503, json: {} }),
  );
  await page.reload();
  await expect(
    page.getByText("We couldn’t load the water changes."),
  ).toBeVisible();
  await expect(points).toHaveCount(3);
  await expect(markers).toHaveCount(0);
  await expect(explanation).toHaveCount(0);
});

test("Latest water test shows only the newest WaterTest's Readings", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Latest Tank", 40);
  const latest = page.getByRole("region", { name: "Latest water test" });
  await page.goto(`/tanks/${id}`);
  await expect(latest).toContainText("No water tests yet.");

  await createTest(page, id, { at: "2026-11-02", readings: { nitrite: 1 } });
  await createTest(page, id, {
    at: "2026-11-02",
    readings: { kh: 5, ammonia: 0, ph: 7, temperature: 24.5 },
  });
  await createTest(page, id, { at: "2026-10-01", readings: { gh: 8 } });
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const path = `**/api/v1/tanks/${id}/water-tests`;
  await page.route(path, async (route) => {
    await gate;
    await route.fulfill({ status: 503, json: {} });
  });
  // Left out while the log loads and when it is unavailable.
  await page.reload();
  await expect(page.getByText("Loading water tests…")).toBeVisible();
  await expect(latest).toHaveCount(0);
  release();
  await expect(
    page.getByText("We couldn’t load the water tests."),
  ).toBeVisible();
  await expect(latest).toHaveCount(0);
  await page.unroute(path);
  await page.getByRole("button", { name: "Try again" }).click();

  await expect(latest).toContainText(/2 Nov 2026 \(\d+ days ago\)/);
  await expect(latest.getByRole("term")).toHaveText([
    "Ammonia",
    "pH",
    "KH",
    "Temperature",
  ]);
  await expect(latest.getByRole("definition")).toHaveText([
    "0.00 ppm",
    "7.0",
    "5 °dH",
    "24.5 °C",
  ]);
  expect(await fits(page)).toBe(true);
});

test("History shows one log while the other loads or fails, and retries it", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "History Tank", 30);
  const history = page.getByRole("list", { name: "History" });
  const empty = page.getByText("No water changes or water tests yet.");
  const logs = [
    { path: "water-tests", name: "water tests", other: "20% replaced" },
    { path: "water-changes", name: "water changes", other: "Nitrate: 10 ppm" },
  ];
  /** Hold one log's read, then fail it. */
  const fail = async (path: string) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(`**/api/v1/tanks/${id}/${path}`, async (route) => {
      await gate;
      await route.fulfill({
        status: 503,
        contentType: "application/json",
        body: "{}",
      });
    });
    return release;
  };

  // With nothing in the other log, only the missing one is mentioned.
  let release = await fail("water-tests");
  await page.goto(`/tanks/${id}`);
  await expect(page.getByText("Loading water tests…")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "History Tank" }),
  ).toBeVisible();
  await expect(page.getByText("Loading water changes…")).toHaveCount(0);
  release();
  await expect(
    page.getByText("We couldn’t load the water tests."),
  ).toBeVisible();
  await expect(empty).toHaveCount(0);
  await page.unroute(`**/api/v1/tanks/${id}/water-tests`);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(empty).toBeVisible();

  await api(page, `tanks/${id}/water-changes`, "POST", {
    at: "2026-11-02",
    percent: 20,
  });
  await createTest(page, id, { at: "2026-11-01", readings: { nitrate: 10 } });
  for (const { path, name, other } of logs) {
    release = await fail(path);
    await page.goto(`/tanks/${id}`);
    await expect(page.getByText(`Loading ${name}…`)).toBeVisible();
    await expect(history).toContainText(other);
    release();
    await expect(
      page.getByText(
        `We couldn’t load the ${name}. Please try again when connected.`,
      ),
    ).toBeVisible();
    await expect(history).toContainText(other);
    await expect(history.getByRole("listitem")).toHaveCount(1);
    await page.unroute(`**/api/v1/tanks/${id}/${path}`);
    await page.getByRole("button", { name: "Try again" }).click();
    await expect(history.getByRole("listitem")).toHaveCount(2);
  }
});

test("History merges both logs, with each entry's Edit and Delete behind More", async ({
  page,
}) => {
  await signIn(page);
  // The User is shared with the other specs, and one leaves UK gallons.
  await api(page, "me", "PATCH", { volumeUnit: "L" });
  const id = await createTank(page, "Merged Tank", 40);
  const change = (at: string, percent: number, note?: string) =>
    api(page, `tanks/${id}/water-changes`, "POST", { at, percent, note });
  // Logged alternately on one day, then once for an earlier day.
  await createTest(page, id, {
    at: "2026-11-02",
    readings: { ammonia: 0.5, temperature: 25 },
  });
  await change("2026-11-02", 30, "Cleaned the filter");
  await createTest(page, id, {
    at: "2026-11-02",
    readings: { ph: 7 },
    note: "After",
  });
  await change("2026-10-01", 10);
  await page.goto(`/tanks/${id}`);
  const rows = page
    .getByRole("list", { name: "History" })
    .getByRole("listitem");
  await expect(rows).toHaveText([
    /2 Nov 2026.*pH: 7\.0.*After/,
    /30% replaced.*2 Nov 2026, 12 L.*Cleaned the filter/,
    /2 Nov 2026.*Ammonia: 0\.50 ppm.*Temperature: 25\.0 °C/,
    /10% replaced.*1 Oct 2026, 4\.0 L/,
  ]);
  // Ammonia 0.5 is step 3; temperature has no colour.
  const markerOf = (term: string) =>
    rows
      .nth(2)
      .locator("dl > div", { hasText: term })
      .locator("span[aria-hidden]");
  await expect(markerOf("Ammonia")).toHaveCSS(
    "background-color",
    "rgb(169, 205, 76)",
  );
  await expect(markerOf("Temperature")).toHaveCount(0);

  // More is a disclosure: each row opens and closes on its own.
  const more = rows.nth(1).getByRole("button", { name: /^More/ });
  const context = "2 Nov 2026, 30% replaced, Cleaned the filter";
  await expect(more).toHaveAccessibleName(`More for ${context}`);
  await expect(rows.nth(0).getByRole("button")).toHaveAccessibleName(
    "More for 2 Nov 2026, pH 7.0 —, After",
  );
  await expect(more).toHaveAttribute("aria-expanded", "false");
  const edit = page.getByRole("link", { name: /^Edit water/ });
  await expect(edit).toHaveCount(0);
  await more.press("Enter");
  await expect(more).toHaveAttribute("aria-expanded", "true");
  await expect(edit).toHaveCount(1);
  await expect(edit).toHaveAccessibleName(`Edit water change: ${context}`);
  await expect(
    rows.nth(1).getByRole("button", { name: /^Delete/ }),
  ).toHaveAccessibleName(`Delete water change: ${context}`);
  await more.click();
  await expect(edit).toHaveCount(0);

  // Deleting from one log leaves the other's entries.
  await more.click();
  await rows
    .nth(1)
    .getByRole("button", { name: /^Delete/ })
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(page.getByText("Water change deleted.")).toBeFocused();
  await expect(rows).toHaveCount(3);
  await openMore(page);
  expect(await fits(page)).toBe(true);
});

test("a committed but unconfirmed WaterTest refreshes cached history before checking the log", async ({
  page,
}) => {
  await signIn(page);
  await createTank(page, "Unconfirmed Tank", 40);
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Unconfirmed Tank/ });
  await expect(card).toContainText("Last water testNone yet");
  await card.click();
  await expect(
    page.getByRole("heading", { name: "Unconfirmed Tank", exact: true }),
  ).toBeVisible();
  // Prime the history cache, then navigate through the app so it stays fresh.
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Log water test", exact: true }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-05");
  await page.getByLabel("Nitrate (ppm)", { exact: true }).fill("25");
  await page.getByLabel("Note (optional)").fill("Response lost after commit");
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().endsWith("/water-tests"))
      posts++;
  });
  await page.route("**/api/v1/tanks/*/water-tests", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    // The real API commits exactly once; only its response is lost.
    const response = await route.fetch();
    expect(response.status()).toBe(201);
    await route.abort();
  });
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Your water test was not confirmed as saved",
  );
  await expect(page.getByLabel("Nitrate (ppm)", { exact: true })).toHaveValue(
    "25",
  );
  await page.getByRole("link", { name: "check the log" }).click();
  const log = page.getByRole("list", { name: "History" });
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await expect(log).toContainText("Nitrate: 25 ppm");
  await expect(log).toContainText("Response lost after commit");
  await expect(
    page.getByRole("region", { name: "Latest water test" }),
  ).toContainText("5 Nov 2026");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toContainText("Last water test5 Nov 2026");
  expect(posts).toBe(1);
});

test("double-clicking Save logs, edits and deletes a WaterTest once", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Double-click test Tank", 40);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.method());
  });
  const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
  const save = page.getByRole("button", { name: "Save water test" });
  await page.goto(`/tanks/${tankId}/water-test`);
  await nitrate.fill("20");
  await save.dblclick();
  await expect(page.getByText("Water test saved.")).toBeVisible();
  const log = page.getByRole("list", { name: "History" });
  await expect(log.getByRole("listitem")).toHaveCount(1);
  expect(writes).toEqual(["POST"]);

  await openMore(page);
  await log.getByRole("link", { name: /^Edit water test/ }).click();
  await nitrate.fill("30");
  await save.dblclick();
  await expect(page.getByText("Water test saved.")).toBeVisible();
  expect(writes).toEqual(["POST", "PATCH"]);

  await openMore(page);
  await log.getByRole("button", { name: /^Delete water test/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water test", exact: true })
    .dblclick();
  await expect(page.getByText("Water test deleted.")).toBeVisible();
  expect(writes).toEqual(["POST", "PATCH", "DELETE"]);
});

/** Log a WaterTest through the real API and return its id. */
function createTest(page: Page, tankId: string, body: object) {
  return page.evaluate(
    async ({ tankId, body }) => {
      const response = await fetch(`/api/v1/tanks/${tankId}/water-tests`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status !== 201) throw new Error(`log ${response.status}`);
      return (await response.json())._id as string;
    },
    { tankId, body },
  );
}

function storedTests(page: Page, tankId: string) {
  return page.evaluate(
    async (tankId) =>
      (await fetch(`/api/v1/tanks/${tankId}/water-tests`)).json(),
    tankId,
  );
}

test("corrects and deletes WaterTests, with current summaries and Trend", async ({
  page,
  context,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Test correction Tank", 40);
  await createTest(page, tankId, {
    at: "2026-10-01",
    readings: { nitrate: 5 },
  });
  await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { nitrate: 10 },
  });
  await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { ammonia: 0, nitrate: 20.123, ph: 7.25 },
    note: "Mistyped",
  });
  const writes: unknown[] = [];
  page.on("request", (request) => {
    if (request.method() === "PATCH") writes.push(request.postDataJSON());
    if (request.method() === "DELETE") writes.push("DELETE");
  });
  await page.goto(`/tanks/${tankId}`);
  const log = page.getByRole("list", { name: "History" });
  const edit = log.getByRole("link", { name: /^Edit water test/ }).first();
  const remove = log.getByRole("button", { name: /^Delete water test/ });
  const lastTest = page.getByRole("region", { name: "Latest water test" });
  await openMore(page);
  await expect(edit).toHaveAccessibleName(
    "Edit water test: 2 Nov 2026, Ammonia 0.00 ppm, Nitrate 20 ppm, pH 7.3 —, Mistyped",
  );

  // Prefilled at full precision; the same numbers written differently, and a
  // canceled edit, change nothing.
  await openMore(page);
  await edit.click();
  await expect(
    page.getByRole("heading", { name: "Edit water test" }),
  ).toBeFocused();
  const date = page.getByLabel("Date", { exact: true });
  const ammonia = page.getByLabel("Ammonia (ppm)", { exact: true });
  const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
  const ph = page.getByLabel("pH (—)", { exact: true });
  const gh = page.getByLabel("GH (°dH)", { exact: true });
  const note = page.getByLabel("Note (optional)");
  const save = page.getByRole("button", { name: "Save water test" });
  await expect(date).toHaveValue("2026-11-02");
  await expect(ammonia).toHaveValue("0");
  await expect(nitrate).toHaveValue("20.123");
  await expect(ph).toHaveValue("7.25");
  await expect(gh).toHaveValue("");
  await expect(note).toHaveValue("Mistyped");
  await expect(save).toBeDisabled();
  await ammonia.fill("0.0");
  await ph.fill("7.250");
  await expect(save).toBeDisabled();
  await ammonia.fill("");
  await expect(save).toBeEnabled();
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(log.getByRole("listitem")).toHaveCount(3);

  // A test keeps at least one Reading, and errors keep what was typed.
  await openMore(page);
  await edit.click();
  for (const field of [ammonia, nitrate, ph]) await field.fill("");
  await save.click();
  await expect(ammonia).toBeFocused();
  await expect(ammonia).toHaveAccessibleDescription(
    "Enter at least one Reading.",
  );
  expect(writes).toEqual([]);
  await nitrate.fill("20.123");
  await gh.fill("0");
  await note.fill("");
  await date.fill("2999-01-01");
  await save.click();
  await expect(date).toHaveAccessibleDescription(
    "Date cannot be in the future",
  );
  await expect(gh).toHaveValue("0");
  await date.fill("2026-11-02");
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(gh).toHaveValue("0");
  await context.setOffline(false);
  await expect(save).toBeEnabled();
  expect(writes).toHaveLength(1);

  // Removed, added, zero and untouched Readings go together; the date is unchanged.
  await save.click();
  await expect(page.getByText("Water test saved.")).toBeVisible();
  expect(writes[1]).toEqual({ readings: { nitrate: 20.123, gh: 0 }, note: "" });
  await expect(log.getByRole("listitem")).toHaveText([
    /2 Nov 2026.*Nitrate: 20 ppm.*GH: 0 °dH/,
    /2 Nov 2026.*Nitrate: 10 ppm/,
    /1 Oct 2026.*Nitrate: 5 ppm/,
  ]);
  await expect(log).not.toContainText("pH");
  await expect(log).not.toContainText("Mistyped");
  const trend = page.getByRole("region", { name: "Water test trend" });
  const parameter = trend.getByRole("combobox", { name: "Parameter" });
  await expect(parameter.getByRole("option")).toHaveText(["Nitrate", "GH"]);

  // Canceling sends nothing and returns focus to the row.
  const dialog = page.getByRole("dialog", { name: "Delete water test?" });
  await openMore(page);
  await remove.first().click();
  await expect(dialog).toContainText(
    "2 Nov 2026 — Nitrate 20.123 ppm, GH 0 °dH",
  );
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(remove.first()).toBeFocused();
  expect(writes).toHaveLength(2);

  const confirm = async () => {
    await dialog
      .getByRole("button", { name: "Delete water test", exact: true })
      .click();
    await expect(page.getByText("Water test deleted.")).toBeFocused();
  };
  // Deleting an unrelated entry keeps a valid selection.
  await parameter.selectOption("gh");
  await openMore(page);
  await remove.nth(2).click();
  await confirm();
  await expect(log.getByRole("listitem")).toHaveCount(2);
  await expect(parameter).toHaveValue("gh");
  // Deleting the only GH Reading falls back to a remaining Parameter.
  await openMore(page);
  await remove.first().click();
  await context.setOffline(true);
  await expect(
    dialog.getByRole("button", { name: "Delete water test", exact: true }),
  ).toBeDisabled();
  await context.setOffline(false);
  await confirm();
  await expect(parameter).toHaveValue("nitrate");
  await expect(parameter.getByRole("option")).toHaveText(["Nitrate"]);
  await expect(
    trend.getByRole("img", { name: "2 Nov 2026: 10 ppm", exact: true }),
  ).toBeVisible();

  // Correcting the date moves the latest date on both summaries.
  await openMore(page);
  await edit.click();
  await date.fill("2026-08-01");
  await save.click();
  await expect(page.getByText("Water test saved.")).toBeVisible();
  expect(writes.at(-1)).toEqual({ at: "2026-08-01" });
  await expect(lastTest).toContainText("1 Aug 2026");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  const card = page.getByRole("link", { name: /^Test correction Tank/ });
  await expect(card).toContainText("Last water test1 Aug 2026");
  await card.click();
  await openMore(page);
  await remove.click();
  await confirm();
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await expect(trend).toHaveCount(0);
  await expect(lastTest).toContainText("No water tests yet.");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toContainText("Last water testNone yet");
});

test("a Fahrenheit edit never rewrites an untouched temperature", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Precise Tank", 40);
  const setUnit = (temperatureUnit: string) =>
    page.evaluate(
      async (temperatureUnit) =>
        (
          await fetch("/api/v1/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ temperatureUnit }),
          })
        ).status,
      temperatureUnit,
    );
  // More digits than the form shows: a round trip through °F cannot restore it.
  const celsius = 25.123456789012344;
  const id = await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { nitrate: 20, temperature: celsius },
  });
  expect(await setUnit("F")).toBe(200);
  try {
    await page.goto(`/tanks/${tankId}/water-test?id=${id}`);
    const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
    const temperature = page.getByLabel("Temperature (°F)", { exact: true });
    const save = page.getByRole("button", { name: "Save water test" });
    await expect(temperature).toHaveValue("77.2222222202");
    await expect(save).toBeDisabled();
    // Typed and put back is still the stored value.
    await temperature.fill("80");
    await expect(save).toBeEnabled();
    await temperature.fill("77.2222222202");
    await expect(save).toBeDisabled();

    // An unconfirmed save resends every field, still with the canonical value.
    const entryUrl = `**/api/v1/tanks/${tankId}/water-tests/${id}`;
    await page.route(entryUrl, (route) => route.abort("failed"));
    await nitrate.fill("25");
    await save.click();
    await expect(page.getByRole("alert")).toContainText(
      "not confirmed as saved",
    );
    await page.unroute(entryUrl);
    const patch = page.waitForRequest((r) => r.method() === "PATCH");
    await save.click();
    expect((await patch).postDataJSON()).toEqual({
      at: "2026-11-02",
      readings: { nitrate: 25, temperature: celsius },
      note: "",
    });
    await expect(page.getByText("Water test saved.")).toBeVisible();
    expect((await storedTests(page, tankId))[0].readings).toEqual({
      nitrate: 25,
      temperature: celsius,
    });

    // An edited temperature is converted; the other Reading is carried through.
    await openMore(page);
    await page.getByRole("link", { name: /^Edit water test/ }).click();
    await temperature.fill("77");
    await save.click();
    await expect(page.getByText("Water test saved.")).toBeVisible();
    await expect(page.getByRole("list", { name: "History" })).toContainText(
      "Temperature: 77.0 °F",
    );
    expect((await storedTests(page, tankId))[0].readings).toEqual({
      nitrate: 25,
      temperature: 25,
    });
  } finally {
    await setUnit("C");
  }
});

test("lost WaterTest correction responses refresh cached history and summaries without retrying", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Lost test correction Tank", 40);
  const id = await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { nitrate: 20 },
  });
  await page.reload();
  const card = page.getByRole("link", { name: /^Lost test correction Tank/ });
  await card.click();
  const log = page.getByRole("list", { name: "History" });
  const lastTest = page.getByRole("region", { name: "Latest water test" });
  await expect(log).toContainText("Nitrate: 20 ppm");
  // The real API commits; only the response is lost, once released.
  const writes: string[] = [];
  let release!: () => void;
  let gate!: Promise<void>;
  const hold = () => {
    gate = new Promise<void>((resolve) => {
      release = resolve;
    });
  };
  const entryUrl = `**/api/v1/tanks/${tankId}/water-tests/${id}`;
  await page.route(entryUrl, async (route) => {
    writes.push(route.request().method());
    await gate;
    expect((await route.fetch()).ok()).toBe(true);
    await route.abort("failed");
  });

  hold();
  await openMore(page);
  await log.getByRole("link", { name: /^Edit water test/ }).click();
  const date = page.getByLabel("Date", { exact: true });
  await date.fill("2026-10-01");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(date).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Cancel", exact: true }),
  ).not.toBeVisible();
  release();
  await expect(page.getByRole("alert")).toContainText(
    "Your water test was not confirmed as saved",
  );
  await expect(page.getByRole("alert")).not.toContainText("logged twice");
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(date).toHaveValue("2026-10-01");
  await page.getByRole("link", { name: "check the log" }).click();
  await expect(log).toContainText("1 Oct 2026");
  await expect(lastTest).toContainText("1 Oct 2026");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toContainText("Last water test1 Oct 2026");
  await card.click();
  expect(writes).toEqual(["PATCH"]);

  hold();
  await openMore(page);
  await log.getByRole("button", { name: /^Delete water test/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Delete water test", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Deleting…" }),
  ).toBeDisabled();
  release();
  await expect(dialog.getByRole("alert")).toContainText(
    "Deletion was not confirmed",
  );
  await dialog.getByRole("button", { name: "Check the log" }).click();
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await expect(lastTest).toContainText("No water tests yet.");
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toContainText("Last water testNone yet");
  expect(writes).toEqual(["PATCH", "DELETE"]);
});

test("WaterTest edit links wait for a fresh log, retry, and explain entries removed elsewhere", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Direct test Tank", 40);
  const ids: string[] = [];
  for (const nitrate of [20, 30])
    ids.push(
      await createTest(page, tankId, {
        at: "2026-11-02",
        readings: { nitrate },
      }),
    );
  const removeElsewhere = (id: string) =>
    page.evaluate(async (path) => {
      await fetch(path, { method: "DELETE" });
    }, `/api/v1/tanks/${tankId}/water-tests/${id}`);
  const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
  const log = page.getByRole("list", { name: "History" });
  const gone = page.getByText("This water test is no longer available.");
  // Cache the log, then change the entry behind the app's back.
  await page.goto(`/tanks/${tankId}`);
  await expect(log).toContainText("Nitrate: 20 ppm");
  await page.evaluate(async (path) => {
    await fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ readings: { nitrate: 25 } }),
    });
  }, `/api/v1/tanks/${tankId}/water-tests/${ids[0]}`);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const logUrl = `**/api/v1/tanks/${tankId}/water-tests`;
  await page.route(logUrl, async (route) => {
    await gate;
    await route.abort("failed");
  });
  await openInApp(page, `/tanks/${tankId}/water-test?id=${ids[0]}`);
  await expect(page.getByRole("status")).toHaveText("Loading water tests…");
  await expect(nitrate).toHaveCount(0);
  release();
  await expect(
    page.getByText(
      "We couldn’t load the water tests. Please try again when connected.",
    ),
  ).toBeVisible();
  await page.unroute(logUrl);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(nitrate).toHaveValue("25");

  // Another entry's edit starts from its own values.
  await nitrate.fill("99");
  await openInApp(page, `/tanks/${tankId}/water-test?id=${ids[1]}`);
  await expect(nitrate).toHaveValue("30");
  await removeElsewhere(ids[1]);
  await nitrate.fill("45");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(gone).toBeVisible();
  await page.getByRole("link", { name: "Back to Tank" }).click();
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await removeElsewhere(ids[0]);
  await openMore(page);
  await log.getByRole("button", { name: /^Delete water test/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water test", exact: true })
    .click();
  await expect(gone).toBeFocused();
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await page.goto(`/tanks/${tankId}/water-test?id=${ids[0]}`);
  await expect(gone).toBeVisible();
});

test("the Trend selection survives saving and canceling an edit, and resets on Tank switches", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Kept Trend Tank", 40);
  const otherId = await createTank(page, "Empty Trend Tank", 40);
  for (const [at, gh] of [
    ["2026-11-01", 4],
    ["2026-11-02", 5],
  ])
    await createTest(page, tankId, { at, readings: { nitrate: 20, gh } });
  await page.goto(`/tanks/${tankId}`);
  const parameter = page.getByRole("combobox", { name: "Parameter" });
  const edit = page.getByRole("link", { name: /^Edit water test/ }).first();
  const gh = page.getByLabel("GH (°dH)", { exact: true });
  const save = page.getByRole("button", { name: "Save water test" });
  const saved = page.getByText("Water test saved.");
  await expect(parameter).toHaveValue("nitrate");
  await parameter.selectOption("gh");

  await openMore(page);
  await edit.click();
  await gh.fill("6");
  await save.click();
  await expect(saved).toBeVisible();
  await expect(parameter).toHaveValue("gh");
  await expect(
    page.getByRole("img", { name: "2 Nov 2026: 6 °dH", exact: true }),
  ).toBeVisible();
  await openMore(page);
  await edit.click();
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(parameter).toHaveValue("gh");

  // Another Tank in between, even one with no tests, forgets the selection.
  await openInApp(page, `/tanks/${otherId}`);
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await openInApp(page, `/tanks/${tankId}`);
  await expect(parameter).toHaveValue("nitrate");

  // An edit that removes the last Reading of the selected Parameter falls back.
  await parameter.selectOption("gh");
  await openMore(page);
  await page
    .getByRole("button", { name: /^Delete water test/ })
    .last()
    .click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water test", exact: true })
    .click();
  await expect(page.getByText("Water test deleted.")).toBeVisible();
  await openMore(page);
  await edit.click();
  await gh.fill("");
  await save.click();
  await expect(saved).toBeVisible();
  await expect(parameter).toHaveValue("nitrate");
});

test("the delete confirmation tells apart entries that round to the same Reading", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Similar tests Tank", 40);
  for (const nitrate of [19.6, 20.4])
    await createTest(page, tankId, { at: "2026-11-02", readings: { nitrate } });
  await page.goto(`/tanks/${tankId}`);
  const dialog = page.getByRole("dialog");
  for (const [row, nitrate] of ["20.4", "19.6"].entries()) {
    await openMore(page);
    await page
      .getByRole("button", { name: /^Delete water test/ })
      .nth(row)
      .click();
    await expect(dialog).toContainText(`2 Nov 2026 — Nitrate ${nitrate} ppm`);
    await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  }
  await expect(page.getByRole("list", { name: "History" })).toHaveText(
    /Nitrate: 20 ppm.*Nitrate: 20 ppm/,
  );
});

test("an open WaterTest form keeps its temperature unit when the preference changes", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Changed unit Tank", 40);
  const id = await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { temperature: 25 },
  });
  const setUnit = (temperatureUnit: string) =>
    page.evaluate(
      async (temperatureUnit) =>
        (
          await fetch("/api/v1/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ temperatureUnit }),
          })
        ).status,
      temperatureUnit,
    );
  await page.clock.install();
  await page.goto(`/tanks/${tankId}/water-test?id=${id}`);
  const temperature = page.getByLabel("Temperature (°C)", { exact: true });
  await temperature.fill("26");
  try {
    expect(await setUnit("F")).toBe(200);
    await refocus(page, "/api/v1/me");
    await expect(temperature).toHaveValue("26");
    await page.getByRole("button", { name: "Save water test" }).click();
    // The log proves the new preference did reach the app.
    await expect(page.getByRole("list", { name: "History" })).toContainText(
      "Temperature: 78.8 °F",
    );
    expect((await storedTests(page, tankId))[0].readings).toEqual({
      temperature: 26,
    });
  } finally {
    await setUnit("C");
  }
});

test("a WaterTest edit compares with the values first shown, not a background refetch", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Refetched Tank", 40);
  const id = await createTest(page, tankId, {
    at: "2026-11-02",
    readings: { nitrate: 20 },
  });
  await page.clock.install();
  await page.goto(`/tanks/${tankId}/water-test?id=${id}`);
  const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
  const save = page.getByRole("button", { name: "Save water test" });
  await expect(nitrate).toHaveValue("20");
  await page.evaluate(async (path) => {
    await fetch(path, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ at: "2026-10-01", readings: { nitrate: 25 } }),
    });
  }, `/api/v1/tanks/${tankId}/water-tests/${id}`);
  await refocus(page, `/tanks/${tankId}/water-tests`);
  // An edit undone leaves nothing to save, although the entry changed elsewhere.
  const ph = page.getByLabel("pH (—)", { exact: true });
  await ph.fill("7");
  await expect(save).toBeEnabled();
  await ph.fill("");
  await expect(save).toBeDisabled();
  await ph.fill("7");
  await expect(nitrate).toHaveValue("20");
  const patch = page.waitForRequest((r) => r.method() === "PATCH");
  await save.click();
  // The date was not touched here, so the change made elsewhere survives.
  expect((await patch).postDataJSON()).toEqual({
    readings: { nitrate: 20, ph: 7 },
  });
  await expect(page.getByText("Water test saved.")).toBeVisible();
  await expect(page.getByRole("list", { name: "History" })).toHaveText(
    /1 Oct 2026.*Nitrate: 20 ppm.*pH: 7.0/,
  );
});

test("the matching colour step is outlined as a Reading is typed", async ({
  page,
}) => {
  await signIn(page);
  await api(page, "me", "PATCH", { temperatureUnit: "C" });
  const id = await createTank(page, "Scale Tank", 60);
  await page.goto(`/tanks/${id}/water-test`);
  const scales = page.locator("[data-scale]");
  await expect(scales).toHaveCount(4);
  /** The outlined steps of each scale, in the order of the Parameters. */
  const outlined = () =>
    scales.evaluateAll((all) =>
      all.map((scale) =>
        [...scale.children].flatMap((step, index) =>
          getComputedStyle(step).outlineStyle === "none" ? [] : [index + 1],
        ),
      ),
    );
  expect(await outlined()).toEqual([[], [], [], []]);

  const ammonia = page.getByLabel("Ammonia (ppm)", { exact: true });
  const nitrate = page.getByLabel("Nitrate (ppm)", { exact: true });
  await ammonia.fill("0");
  await page.getByLabel("Nitrite (ppm)", { exact: true }).fill("0.5");
  await nitrate.fill("20");
  await page.getByLabel("pH (—)", { exact: true }).fill("7.8");
  expect(await outlined()).toEqual([[1], [3], [3], [5]]);
  await nitrate.fill("200");
  expect(await outlined()).toEqual([[1], [3], [5], [5]]);

  // Nothing matches an empty or invalid Reading, and the errors fit.
  await ammonia.fill(" ");
  await nitrate.fill("-1");
  expect(await outlined()).toEqual([[], [3], [], [5]]);
  await page.getByLabel("Temperature (°C)", { exact: true }).fill("warm");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(nitrate).toBeFocused();
  await expect(nitrate).toHaveAccessibleDescription(
    "Enter a number of at least 0 ppm.",
  );
  expect(await fits(page)).toBe(true);
});

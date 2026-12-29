import { expect, test } from "@playwright/test";
import { createTank, signIn } from "./helpers";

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
  const log = page.getByRole("list", { name: "Water test log" });
  await expect(log).toContainText("Ammonia: 0.00 ppm");
  await expect(log).toContainText("Salinity: 1.025 SG");
  await expect(log).toContainText("after dosing");
  await expect(log).not.toContainText("Nitrate");
  await expect(page.getByText("2 Nov 2026", { exact: true })).toHaveCount(2);
  await page.reload();
  await expect(log).toContainText("Salinity: 1.025 SG");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^WaterTest Tank/ }),
  ).toContainText("Last water test: 2 Nov 2026");
  await page.goto(`/tanks/${id}`);
  await page.getByRole("link", { name: "Log water test", exact: true }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-11-03");
  await page.getByLabel("Nitrate (ppm)", { exact: true }).fill("20");
  await page.getByRole("button", { name: "Save water test" }).click();
  await expect(log.getByRole("listitem")).toHaveText([
    /3 Nov 2026.*Nitrate: 20 ppm/,
    /2 Nov 2026.*Ammonia: 0.00 ppm.*Salinity: 1.025 SG/,
  ]);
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
    await expect(page.getByText("No water tests yet.")).toBeVisible();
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
    const log = page.getByRole("list", { name: "Water test log" });
    await expect(log).toContainText("Temperature: 77.3 °F");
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
    const switchTo = async (path: string) =>
      page.evaluate((path) => {
        history.pushState({}, "", path);
        dispatchEvent(new PopStateEvent("popstate"));
      }, path);
    await switchTo(`/tanks/${otherId}`);
    await expect(
      page.getByRole("heading", { name: "Untested Tank" }),
    ).toBeVisible();
    await expect(page.getByText("No water tests yet.")).toBeVisible();
    await expect(log).toHaveCount(0);
    await switchTo(`/tanks/${id}/water-test`);
    await temperature.fill("80");
    await note.fill("Only Warm Tank");
    await switchTo(`/tanks/${otherId}/water-test`);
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

test("WaterTest history loads and retries independently of Tank and WaterChanges", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "History Tank", 30);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/v1/tanks/${id}/water-tests`, async (route) => {
    await gate;
    await route.fulfill({
      status: 503,
      contentType: "application/json",
      body: "{}",
    });
  });
  await page.goto(`/tanks/${id}`);
  await expect(page.getByText("Loading water tests…")).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "History Tank" }),
  ).toBeVisible();
  await expect(page.getByText("No water changes yet.")).toBeVisible();
  release();
  await expect(
    page.getByText(
      "We couldn’t load the water tests. Please try again when connected.",
    ),
  ).toBeVisible();
  await page.unroute(`**/api/v1/tanks/${id}/water-tests`);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(page.getByText("No water tests yet.")).toBeVisible();
});

test("a committed but unconfirmed WaterTest refreshes cached history before checking the log", async ({
  page,
}) => {
  await signIn(page);
  await createTank(page, "Unconfirmed Tank", 40);
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Unconfirmed Tank/ });
  await expect(card).toContainText("No water tests yet.");
  await card.click();
  await expect(
    page.getByRole("heading", { name: "Unconfirmed Tank", exact: true }),
  ).toBeVisible();
  // Prime the history cache, then navigate through the app so it stays fresh.
  await expect(page.getByText("No water tests yet.")).toBeVisible();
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
  const log = page.getByRole("list", { name: "Water test log" });
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await expect(log).toContainText("Nitrate: 25 ppm");
  await expect(log).toContainText("Response lost after commit");
  await expect(
    page.getByText("Last water test", { exact: true }).locator(".."),
  ).toContainText("5 Nov 2026");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(card).toContainText("Last water test: 5 Nov 2026");
  expect(posts).toBe(1);
});

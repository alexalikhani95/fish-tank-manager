import { expect, test, type Page } from "@playwright/test";
import { api, createTank, openMore, signIn, fits } from "./helpers";

/** A calendar day relative to the browser's own today. */
function day(page: Page, offset: number) {
  return page.evaluate((offset) => {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    const pad = (n: number) => String(n).padStart(2, "0");
    return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
  }, offset);
}

/** One unit choice, by its label. */
const choice = (page: Page) => (name: string) =>
  page.getByRole("radio", { name, exact: true });

// The User is shared with the other specs.
test.afterEach(async ({ page, context }) => {
  await context.setOffline(false);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await api(page, "me", "PATCH", { volumeUnit: "L", temperatureUnit: "C" });
});

test("saved units reach every screen without a reload, and stored values stay", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Units Tank", 100);
  await api(page, `tanks/${id}/water-changes`, "POST", {
    at: await day(page, -12),
    percent: 25,
  });
  await api(page, `tanks/${id}/water-tests`, "POST", {
    at: await day(page, -1),
    readings: { temperature: 25 },
  });
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Units Tank/ });
  await expect(card).toContainText("100 L");
  await expect(card).toContainText(/Last water change.+ \(12 days ago\)/);
  await expect(card).toContainText(/Last water test.+ \(yesterday\)/);
  await card.click();
  const log = page.getByRole("list", { name: "History" });
  const summary = page.locator("dl").first();
  await expect(log).toContainText(/25% replaced.+ \d{4}, 25 L/);
  await expect(log).toContainText("25.0 °C");
  await expect(summary).toContainText("(12 days ago)");
  await expect(
    page.getByRole("region", { name: "Latest water test" }),
  ).toContainText("(yesterday)");

  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeFocused();
  const unit = choice(page);
  const save = page.getByRole("button", { name: "Save units" });
  await expect(
    page.getByRole("group", { name: "Volume unit" }).getByRole("radio"),
  ).toHaveCount(3);
  await expect(
    page.getByRole("group", { name: "Temperature unit" }).getByRole("radio"),
  ).toHaveCount(2);
  await expect(unit("Litres")).toBeChecked();
  await expect(unit("°C")).toBeChecked();
  await expect(save).toBeDisabled();
  await unit("US gallons").check();
  await unit("Litres").check();
  await expect(save).toBeDisabled();
  await unit("US gallons").check();
  await unit("°F").check();
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Units saved.");
  await expect(page.getByRole("status")).toBeFocused();
  await expect(save).toBeDisabled();

  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toContainText("26 US gal");
  await card.click();
  await expect(summary).toContainText("26 US gal");
  await expect(log).toContainText(/25% replaced.+ \d{4}, 6.6 US gal/);
  await expect(log).toContainText("77.0 °F");
  await expect(
    page.getByRole("region", { name: "Water test trend" }),
  ).toContainText("Temperature (°F)");
  await openMore(page);
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  await expect(page.getByRole("dialog")).toContainText(
    "25% replaced (6.6 US gal)",
  );
  await page.keyboard.press("Escape");
  await page.getByRole("link", { name: "Log water test", exact: true }).click();
  await expect(page.getByLabel("Temperature (°F)")).toBeVisible();
  await page.getByRole("link", { name: "Back to Tank" }).click();
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await page.getByRole("link", { name: "Add Tank" }).click();
  await expect(page.getByLabel("Volume (US gal)")).toBeVisible();

  expect((await api(page, `tanks/${id}`)).volumeLitres).toBe(100);
  expect(
    (await api(page, `tanks/${id}/water-tests`))[0].readings.temperature,
  ).toBe(25);
  expect(await fits(page)).toBe(true);
});

test("Settings keeps the choice when offline, pending, failed or unconfirmed", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.goto("/settings");
  const unit = choice(page);
  const save = page.getByRole("button", { name: "Save units" });
  let patches = 0;
  page.on("request", (request) => {
    if (request.method() === "PATCH") patches++;
  });
  await unit("UK gallons").check();
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await context.setOffline(false);
  await expect(save).toBeEnabled();
  expect(patches).toBe(0);

  await page.route("**/api/v1/me", (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 400,
          json: { errors: [{ field: "volumeUnit", message: "Not a unit" }] },
        })
      : route.fallback(),
  );
  await save.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Your units were not saved. Not a unit",
  );
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(unit("UK gallons")).toBeChecked();
  await page.unrouteAll();

  // A double-click sends one request; its reply is then lost.
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/v1/me", async (route) => {
    // The recheck fails too, so the cached units stay the old ones.
    if (route.request().method() !== "PATCH") return route.abort("failed");
    await gate;
    expect((await route.fetch()).status()).toBe(200);
    await route.abort("failed");
  });
  patches = 0;
  await save.dblclick();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(unit("UK gallons")).toBeDisabled();
  await expect(unit("°C")).toBeDisabled();
  release();
  await expect(page.getByRole("alert")).toContainText("not confirmed as saved");
  expect(patches).toBe(1);
  await expect(unit("UK gallons")).toBeChecked();
  await page.unrouteAll();

  // The server may hold either choice, so the first one can be sent again.
  await unit("Litres").check();
  await expect(save).toBeEnabled();
  await save.click();
  await expect(page.getByRole("status")).toHaveText("Units saved.");
  expect((await api(page, "me")).volumeUnit).toBe("L");
  await expect(save).toBeDisabled();
});

for (const screen of ["Add", "Edit"])
  test(`an open ${screen} Tank form keeps the unit it opened with`, async ({
    page,
  }) => {
    await page.clock.install();
    await signIn(page);
    const id = await createTank(page, "Open form Tank", 40);
    await page.goto(screen === "Add" ? "/tanks/new" : `/tanks/${id}/edit`);
    await page.getByLabel("Volume (L)").fill("30");
    await api(page, "me", "PATCH", { volumeUnit: "usGal" });
    // Returning to the app after a while rechecks the User.
    await page.clock.fastForward(60_000);
    const rechecked = page.waitForResponse("**/api/v1/me");
    await page.evaluate(() => dispatchEvent(new Event("visibilitychange")));
    await rechecked;
    await expect(page.getByLabel("Volume (L)")).toHaveValue("30");
    await page.getByLabel("Name", { exact: true }).fill("Kept unit Tank");
    const write = page.waitForRequest((r) =>
      ["POST", "PATCH"].includes(r.method()),
    );
    await page.getByRole("button", { name: /^(Create|Save) Tank$/ }).click();
    expect((await write).postDataJSON()).toMatchObject({ volumeLitres: 30 });
    await expect(page.locator("dl").first()).toContainText("8 US gal");
  });

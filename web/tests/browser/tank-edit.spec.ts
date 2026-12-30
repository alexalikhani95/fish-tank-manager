import { expect, test, type Page } from "@playwright/test";
import { api, createTank, openInApp, signIn } from "./helpers";

// The User is shared with the other specs.
test.afterEach(async ({ page, context }) => {
  await context.setOffline(false);
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await api(page, "me", "PATCH", { volumeUnit: "L", temperatureUnit: "C" });
});

const form = (page: Page) => ({
  name: page.getByLabel("Name", { exact: true }),
  volume: page.getByLabel(/^Volume/),
  brand: page.getByLabel("Brand (optional)"),
  model: page.getByLabel("Model (optional)"),
  save: page.getByRole("button", { name: "Save Tank" }),
});

/** Let the server commit each write, then lose its reply. */
const loseReply = (page: Page, url: string, method: string) =>
  page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await route.fetch();
    await route.abort("failed");
  });

const writesOf = (page: Page) => {
  const writes: { method: string; body: unknown }[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET")
      writes.push({ method: request.method(), body: request.postDataJSON() });
  });
  return writes;
};

test("editing sends only what changed, checks each field and shows brand and model", async ({
  page,
  context,
}) => {
  await signIn(page);
  const id = await createTank(page, "Edited Tank", 80.25);
  await page.goto(`/tanks/${id}`);
  const summary = page.locator("dl").first();
  await expect(summary).toContainText("80 L");
  await expect(summary).not.toContainText("Brand");
  await expect(summary).not.toContainText("Model");
  const writes = writesOf(page);
  await page.getByRole("link", { name: "Edit Tank" }).click();
  await expect(page.getByRole("heading", { name: "Edit Tank" })).toBeFocused();
  const { name, volume, brand, model, save } = form(page);
  await expect(name).toHaveValue("Edited Tank");
  await expect(volume).toHaveValue("80.25");
  await expect(brand).toHaveValue("");
  await expect(save).toBeDisabled();
  // The same number typed differently, or outer spaces, is no change.
  await volume.fill("80.250");
  await name.fill(" Edited Tank ");
  await expect(save).toBeDisabled();

  for (const [field, text, error] of [
    [name, "  ", "Enter a name of 1–80 characters."],
    [volume, "0", "Enter a volume above zero in L, like 80 or 80.5."],
    [brand, "x".repeat(81), "Enter a brand of up to 80 characters."],
    [model, "x".repeat(81), "Enter a model of up to 80 characters."],
  ] as const) {
    const before = await field.inputValue();
    await field.fill(text);
    await save.click();
    await expect(field).toBeFocused();
    await expect(field).toHaveAccessibleDescription(error);
    await field.fill(before);
  }
  await brand.fill("Fluval");
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await context.setOffline(false);
  await expect(brand).toHaveValue("Fluval");
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  expect(writes).toEqual([]);

  await page.getByRole("link", { name: "Edit Tank" }).click();
  await brand.fill(" Fluval ");
  await model.fill("m".repeat(80));
  await save.dblclick();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes).toEqual([
    { method: "PATCH", body: { brand: "Fluval", model: "m".repeat(80) } },
  ]);
  await expect(summary).toContainText("BrandFluval");
  await expect(summary).toContainText(`Model${"m".repeat(80)}`);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

  await page.getByRole("link", { name: "Edit Tank" }).click();
  await expect(brand).toHaveValue("Fluval");
  await brand.fill("");
  await model.fill("Flex");
  await name.fill("Renamed Tank");
  await volume.fill("90.5");
  await save.click();
  await expect(
    page.getByRole("heading", { name: "Renamed Tank" }),
  ).toBeVisible();
  await expect(summary).not.toContainText("Brand");
  await expect(summary).toContainText("ModelFlex");
  expect(await api(page, `tanks/${id}`)).toMatchObject({
    name: "Renamed Tank",
    volumeLitres: 90.5,
    brand: "",
    model: "Flex",
  });
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Renamed Tank/ })).toBeVisible();
});

test("an untouched Volume keeps its exact litres in every unit, even when every field is sent", async ({
  page,
}) => {
  await signIn(page);
  const litres = 123.45678901234567;
  for (const [unit, shown] of [
    ["L", "123.456789012"],
    ["usGal", "32.6138333309"],
    ["ukGal", "27.1566970765"],
  ]) {
    const id = await createTank(page, `Exact ${unit} Tank`, litres);
    await api(page, "me", "PATCH", { volumeUnit: unit });
    await page.goto(`/tanks/${id}/edit`);
    const { name, volume, save } = form(page);
    await expect(volume).toHaveValue(shown);
    await expect(save).toBeDisabled();
    await name.fill("Exact Tank");
    const url = `**/api/v1/tanks/${id}`;
    await loseReply(page, url, "PATCH");
    const first = page.waitForRequest((r) => r.method() === "PATCH");
    await save.click();
    expect((await first).postDataJSON()).toEqual({ name: "Exact Tank" });
    await expect(page.getByRole("alert")).toContainText(
      "Your Tank was not confirmed as saved",
    );
    await expect(page.getByRole("alert")).toBeFocused();
    await page.unroute(url);

    // Back to the first name: the server holds the other one, so it is still sent.
    await name.fill(`Exact ${unit} Tank`);
    const second = page.waitForRequest((r) => r.method() === "PATCH");
    await save.click();
    expect((await second).postDataJSON()).toEqual({
      name: `Exact ${unit} Tank`,
      volumeLitres: litres,
      brand: "",
      model: "",
    });
    await expect(page.getByText("Tank saved.")).toBeVisible();
    expect((await api(page, `tanks/${id}`)).volumeLitres).toBe(litres);
  }
});

test("the edit form opens only from a fresh Tank, and says when it is gone", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Stale Tank", 40);
  await page.goto(`/tanks/${id}`);
  await expect(page.getByRole("heading", { name: "Stale Tank" })).toBeVisible();
  await api(page, `tanks/${id}`, "PATCH", { name: "Fresh Tank" });
  const url = `**/api/v1/tanks/${id}`;
  await page.route(url, (route) => route.abort("failed"));
  await page.getByRole("link", { name: "Edit Tank" }).click();
  await expect(
    page.getByRole("heading", { name: "Tank unavailable" }),
  ).toBeVisible();
  const { name, save } = form(page);
  await expect(name).not.toBeVisible();
  await page.unroute(url);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(name).toHaveValue("Fresh Tank");

  await name.fill("Too late");
  await api(page, `tanks/${id}`, "DELETE");
  await save.click();
  await expect(page.getByRole("alert")).toContainText(
    "This Tank is no longer available.",
  );
  await expect(name).toHaveValue("Too late");
  await expect(save).toBeDisabled();
  await page.goto(`/tanks/${id}/edit`);
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeVisible();
});

test("a lost create reply shows the Tank on a Dashboard cached without it", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Add Tank" }).click();
  await page.getByLabel("Name", { exact: true }).fill("Lost reply Tank");
  await page.getByLabel(/^Volume/).fill("40");
  await page.getByLabel("Brand (optional)").fill("Juwel");
  const writes = writesOf(page);
  await loseReply(page, "**/api/v1/tanks", "POST");
  await page.getByRole("button", { name: "Create Tank" }).dblclick();
  await expect(page.getByRole("alert")).toContainText("not confirmed as saved");
  expect(writes).toHaveLength(1);
  await page.getByRole("link", { name: "check your Tanks" }).click();
  await page.getByRole("link", { name: /^Lost reply Tank/ }).click();
  await expect(page.locator("dl").first()).toContainText("BrandJuwel");
});

test("deleting a Tank asks first, sends one request and leaves other Tanks alone", async ({
  page,
  context,
}) => {
  await signIn(page);
  const going = await createTank(page, "Going Tank", 40);
  const staying = await createTank(page, "Staying Tank", 60);
  for (const id of [going, staying])
    await api(page, `tanks/${id}/water-changes`, "POST", {
      at: "2026-11-02",
      percent: 20,
    });
  await page.goto("/");
  await page.getByRole("link", { name: /^Going Tank/ }).click();
  await expect(page.getByText("20% replaced")).toBeVisible();
  await page.getByRole("link", { name: "Edit Tank" }).click();
  const writes = writesOf(page);
  const open = page.getByRole("button", { name: "Delete Tank" });
  const dialog = page.getByRole("dialog", { name: "Delete Tank?" });
  const cancel = dialog.getByRole("button", { name: "Cancel" });
  const confirm = dialog.getByRole("button", { name: "Delete Tank" });
  await open.click();
  await expect(dialog).toContainText("Going Tank");
  await expect(dialog).toContainText(
    "This permanently deletes the Tank with all its water changes, water tests and Photo. It cannot be undone.",
  );
  await expect(cancel).toBeFocused();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  await cancel.click();
  await expect(dialog).not.toBeVisible();
  await expect(open).toBeFocused();
  await open.click();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await open.click();
  await context.setOffline(true);
  await expect(confirm).toBeDisabled();
  await context.setOffline(false);
  expect(writes).toEqual([]);

  const reads: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "GET" && request.url().includes(going))
      reads.push(request.url());
  });
  await confirm.dblclick();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeFocused();
  await expect(page.getByText("Going Tank deleted.")).toBeVisible();
  await expect(page.getByRole("link", { name: /^Staying Tank/ })).toContainText(
    "Last water change: 2 Nov 2026",
  );
  await expect(page.getByRole("link", { name: /^Going Tank/ })).toHaveCount(0);
  expect(writes).toHaveLength(1);
  expect(reads).toEqual([]);
  expect(await api(page, `tanks/${staying}/water-changes`)).toHaveLength(1);

  // Its old links, opened with the app's caches still warm.
  for (const path of ["", "/edit", "/water-change", "/water-test"]) {
    await openInApp(page, `/tanks/${going}${path}`);
    await expect(
      page.getByRole("heading", { name: "Tank not found" }),
    ).toBeVisible();
    await openInApp(page, "/");
    await expect(
      page.getByRole("heading", { name: "Your Tanks" }),
    ).toBeVisible();
  }
});

test("an unconfirmed Tank delete says so, and a second one finishes", async ({
  page,
}) => {
  await signIn(page);
  const dialog = page.getByRole("dialog", { name: "Delete Tank?" });
  const confirm = dialog.getByRole("button", { name: "Delete Tank" });
  for (const [outcome, message] of [
    ["failed", "Unconfirmed Tank deleted."],
    ["committed", "Unconfirmed Tank is no longer available."],
  ]) {
    const id = await createTank(page, "Unconfirmed Tank", 40);
    await page.goto(`/tanks/${id}/edit`);
    const url = `**/api/v1/tanks/${id}`;
    if (outcome === "committed") await loseReply(page, url, "DELETE");
    else
      await page.route(url, (route) =>
        route.request().method() === "DELETE"
          ? route.fulfill({ status: 500, json: { message: "Failed" } })
          : route.fallback(),
      );
    await page.getByRole("button", { name: "Delete Tank" }).click();
    await confirm.click();
    await expect(dialog.getByRole("alert")).toHaveText(
      "Deletion was not confirmed. The Tank, or some of its logs and Photo, may already be gone. Check your Tanks, then delete again to finish.",
    );
    await expect(dialog.getByRole("alert")).toBeFocused();
    await page.unroute(url);
    await confirm.click();
    await expect(page.getByText(message, { exact: true })).toBeVisible();
    await expect(
      page.getByRole("link", { name: /^Unconfirmed Tank/ }),
    ).toHaveCount(0);
  }

  // Following the link after a committed delete: the Dashboard is already current.
  const id = await createTank(page, "Checked Tank", 40);
  await page.goto("/");
  await page.getByRole("link", { name: /^Checked Tank/ }).click();
  await page.getByRole("link", { name: "Edit Tank" }).click();
  await loseReply(page, `**/api/v1/tanks/${id}`, "DELETE");
  await page.getByRole("button", { name: "Delete Tank" }).click();
  await confirm.click();
  await dialog.getByRole("link", { name: "Check your Tanks" }).click();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeFocused();
  await expect(page.getByRole("link", { name: /^Checked Tank/ })).toHaveCount(
    0,
  );
  await openInApp(page, `/tanks/${id}`);
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeVisible();
});

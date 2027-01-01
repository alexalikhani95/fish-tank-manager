import { expect, test, type Page } from "@playwright/test";
import { api, createTank, openInApp, refocus, signIn, fits } from "./helpers";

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
  expect(await fits(page)).toBe(true);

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
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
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
      fish: [],
      plants: [],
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
  expect(await fits(page)).toBe(true);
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
    "Last water change2 Nov 2026",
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
  for (const path of ["", "/water-change", "/water-test"]) {
    await openInApp(page, `/tanks/${id}${path}`);
    await expect(
      page.getByRole("heading", { name: "Tank not found" }),
    ).toBeVisible();
    await openInApp(page, "/");
    await expect(
      page.getByRole("heading", { name: "Your Tanks" }),
    ).toBeVisible();
  }
});

const rows = (page: Page) => ({
  addFish: page.getByRole("button", { name: "Add Fish" }),
  addPlant: page.getByRole("button", { name: "Add Plant" }),
  fishName: (n: number) => page.getByLabel(`Fish ${n} name`, { exact: true }),
  fishCount: (n: number) => page.getByLabel(`Fish ${n} count`, { exact: true }),
  plantName: (n: number) => page.getByLabel(`Plant ${n} name`, { exact: true }),
  remove: (name: string) =>
    page.getByRole("button", { name: `Remove ${name}`, exact: true }),
});

test("Fish and Plants are added, edited and removed by keyboard", async ({
  page,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Add Tank" }).click();
  const { name, volume, save } = form(page);
  const { addFish, addPlant, fishName, fishCount, plantName, remove } =
    rows(page);
  await name.fill("Stocked Tank");
  await volume.fill("40");
  const type = (text: string) => page.keyboard.type(text);
  const press = (key: string) => page.keyboard.press(key);
  await addFish.focus();
  await press("Enter");
  await expect(fishName(1)).toBeFocused();
  await type("Neon tetra");
  const step = (name: string) =>
    page.getByRole("button", { name: `${name} Fish 1: Neon tetra` });
  await press("Tab");
  await expect(step("Decrease")).toBeFocused();
  await press("Tab");
  await expect(fishCount(1)).toBeFocused();
  await type("6");
  await press("Tab");
  await expect(step("Increase")).toBeFocused();
  await press("Tab");
  await expect(remove("Fish 1: Neon tetra")).toBeFocused();
  await press("Tab");
  await expect(addFish).toBeFocused();
  await press("Space");
  await expect(fishName(2)).toBeFocused();
  await type(` ${"f".repeat(80)} `);
  await press("Tab");
  await press("Tab"); // past its minus button
  await expect(fishCount(2)).toBeFocused();
  await type("9999");
  await addPlant.focus();
  await press("Enter");
  await expect(plantName(1)).toBeFocused();
  await type("Anubias");
  // A blank row is ignored.
  await addPlant.click();
  expect(await fits(page)).toBe(true);
  const writes = writesOf(page);
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(
    page.getByRole("heading", { name: "Stocked Tank" }),
  ).toBeVisible();
  expect(writes[0].body).toMatchObject({
    fish: [
      { name: "Neon tetra", count: 6 },
      { name: "f".repeat(80), count: 9999 },
    ],
    plants: [{ name: "Anubias" }],
  });
  const summary = page.locator("dl", { hasText: "Plants" });
  await expect(summary).toContainText(
    `FishNeon tetra × 6${"f".repeat(80)} × 9999PlantsAnubias`,
  );
  expect(await fits(page)).toBe(true);

  await page.getByRole("link", { name: "Edit Tank" }).click();
  await expect(fishName(1)).toHaveValue("Neon tetra");
  await expect(fishCount(2)).toHaveValue("9999");
  await expect(plantName(1)).toHaveValue("Anubias");
  // Same content is no change, whatever was typed on the way or left blank.
  await expect(save).toBeDisabled();
  await fishCount(1).fill("7");
  await expect(save).toBeEnabled();
  await fishCount(1).fill(" 06 ");
  await fishName(1).fill(" Neon tetra ");
  await addFish.click();
  await expect(save).toBeDisabled();
  await remove("Fish 3").click();
  await expect(remove(`Fish 2: ${"f".repeat(80)}`)).toBeFocused();

  // Only the changed list is sent, whole.
  await fishCount(1).fill("8");
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes[1].body).toEqual({
    fish: [
      { name: "Neon tetra", count: 8 },
      { name: "f".repeat(80), count: 9999 },
    ],
  });

  // Removing moves focus to the row that took its place, then the last, then Add.
  await page.getByRole("link", { name: "Edit Tank" }).click();
  await remove("Fish 1: Neon tetra").focus();
  await press("Enter");
  await expect(remove(`Fish 1: ${"f".repeat(80)}`)).toBeFocused();
  await press("Enter");
  await expect(addFish).toBeFocused();
  await remove("Plant 1: Anubias").focus();
  await press("Enter");
  await expect(addPlant).toBeFocused();
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes[2].body).toEqual({ fish: [], plants: [] });
  await expect(page.getByText("Fish", { exact: true })).toHaveCount(0);
  await expect(page.getByText("Plants", { exact: true })).toHaveCount(0);
});

test("Fish and Plant errors land on their own rows, and stay there", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Checked rows Tank", 40);
  await page.goto(`/tanks/${id}/edit`);
  const { name, save } = form(page);
  const { addFish, addPlant, fishName, fishCount, plantName, remove } =
    rows(page);
  const badName = "Enter a name of 1–80 characters.";
  const badCount = "Enter a whole number from 1 to 9999.";
  const writes = writesOf(page);
  await addFish.click();
  await addFish.click();
  await addFish.click();
  await addPlant.click();
  await fishName(2).fill("Guppy");
  await fishCount(3).fill("2");
  await plantName(1).fill("p".repeat(81));
  await save.click();
  // The first invalid control in screen order; the blank first row is fine.
  await expect(fishCount(2)).toBeFocused();
  await expect(fishCount(2)).toHaveAccessibleDescription(badCount);
  await expect(fishName(3)).toHaveAccessibleDescription(badName);
  await expect(plantName(1)).toHaveAccessibleDescription(badName);
  for (const field of [fishName(1), fishCount(1), fishName(2), fishCount(3)])
    await expect(field).toHaveAttribute("aria-invalid", "false");
  expect(await fits(page)).toBe(true);
  for (const count of ["0", "-1", "1.5", "10000", "1e2", "six"]) {
    await fishCount(2).fill(count);
    await save.click();
    await expect(fishCount(2)).toBeFocused();
    await expect(fishCount(2)).toHaveAccessibleDescription(badCount);
  }
  await fishCount(2).fill("9999");
  await save.click();
  await expect(fishName(3)).toBeFocused();
  await fishName(3).fill("Betta");
  await save.click();
  await expect(plantName(1)).toBeFocused();
  await plantName(1).fill("Moss");
  expect(writes).toEqual([]);

  // The API names rows by sent position, which skips the blank first row.
  const url = `**/api/v1/tanks/${id}`;
  await page.route(url, (route) =>
    route.request().method() === "PATCH"
      ? route.fulfill({
          status: 400,
          json: {
            errors: [
              { field: "fish.1.count", message: "Bad count" },
              { field: "plants.0.name", message: "Bad plant" },
            ],
          },
        })
      : route.fallback(),
  );
  await save.click();
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByRole("alert")).toHaveText(
    "Check the highlighted fields.",
  );
  await expect(fishCount(3)).toHaveAccessibleDescription("Bad count");
  await expect(fishCount(2)).toHaveAccessibleDescription("");
  await expect(plantName(1)).toHaveAccessibleDescription("Bad plant");
  // Removing an earlier row moves the error with its own row.
  await remove("Fish 2: Guppy").click();
  await expect(fishName(2)).toHaveValue("Betta");
  await expect(fishCount(2)).toHaveAccessibleDescription("Bad count");
  await page.unroute(url);

  // An unconfirmed save keeps the rows, then sends every field.
  await loseReply(page, url, "PATCH");
  await save.click();
  await expect(page.getByRole("alert")).toContainText("not confirmed as saved");
  await expect(fishName(2)).toHaveValue("Betta");
  await page.unroute(url);
  await name.fill("Renamed rows Tank");
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes.at(-1)!.body).toEqual({
    name: "Renamed rows Tank",
    volumeLitres: 40,
    brand: "",
    model: "",
    fish: [{ name: "Betta", count: 2 }],
    plants: [{ name: "Moss" }],
  });
});

test("count buttons step whole Fish counts from 1 to 9999", async ({
  page,
}) => {
  await signIn(page);
  await page.goto("/tanks/new");
  const { addFish, fishName, fishCount } = rows(page);
  await addFish.click();
  const button = (name: string) =>
    page.getByRole("button", { name, exact: true });
  const fewer = button("Decrease Fish 1");
  const more = button("Increase Fish 1");
  // Empty: plus gives 1, minus does nothing.
  await expect(fewer).toBeDisabled();
  await more.click();
  await expect(fishCount(1)).toHaveValue("1");
  await expect(fewer).toBeDisabled();
  await more.click();
  await expect(fishCount(1)).toHaveValue("2");
  // Reaching 1 by keyboard keeps focus on the button, which then does nothing.
  await fewer.focus();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await expect(fishCount(1)).toHaveValue("1");
  await expect(fewer).toBeFocused();
  for (const invalid of ["0", "1.5", "10000", "six"]) {
    await fishCount(1).fill(invalid);
    await expect(fewer).toBeDisabled();
    await more.click();
    await expect(fishCount(1)).toHaveValue("1");
  }
  await fishCount(1).fill(" 09998 ");
  await more.click();
  await expect(fishCount(1)).toHaveValue("9999");
  await expect(more).toBeDisabled();
  await fewer.click();
  await expect(fishCount(1)).toHaveValue("9998");

  // A long name leaves the row's controls on the screen, and 44px to press.
  await fishName(1).fill("w".repeat(80));
  for (const name of ["Decrease", "Increase", "Remove"]) {
    const box = (await button(
      `${name} Fish 1: ${"w".repeat(80)}`,
    ).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    expect(box.x + box.width).toBeLessThanOrEqual(320);
  }
  expect(await fits(page)).toBe(true);
});

test("a list stops at 100 rows", async ({ page }) => {
  await signIn(page);
  const id = await createTank(page, "Full Tank", 40);
  await api(page, `tanks/${id}`, "PATCH", {
    plants: Array.from({ length: 99 }, (_, i) => ({ name: `Plant kind ${i}` })),
  });
  await page.goto(`/tanks/${id}/edit`);
  const { addFish, addPlant, plantName, remove } = rows(page);
  await addPlant.click();
  await expect(plantName(100)).toBeFocused();
  await expect(addPlant).toBeDisabled();
  await expect(addFish).toBeEnabled();
  await expect(
    page.getByText("100 rows is the most a Tank can list."),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await remove("Plant 100").click();
  await expect(addPlant).toBeEnabled();
});

test("a Tank edit compares with the values first shown, not a background refetch", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Refetched Tank", 40);
  await api(page, `tanks/${id}`, "PATCH", {
    fish: [{ name: "Guppy", count: 3 }],
  });
  await page.clock.install();
  await page.goto(`/tanks/${id}/edit`);
  const { name, volume, save } = form(page);
  const { fishCount } = rows(page);
  await expect(volume).toHaveValue("40");
  const elsewhere = {
    volumeLitres: 50,
    fish: [{ name: "Guppy", count: 9 }],
    plants: [{ name: "Moss" }],
  };
  await api(page, `tanks/${id}`, "PATCH", elsewhere);
  await refocus(page, `/tanks/${id}`);
  await name.fill("Renamed");
  await expect(save).toBeEnabled();
  await name.fill("Refetched Tank");
  await expect(save).toBeDisabled();
  await expect(volume).toHaveValue("40");
  await expect(fishCount(1)).toHaveValue("3");
  await name.fill("Renamed");
  const patch = page.waitForRequest((r) => r.method() === "PATCH");
  await save.click();
  // Untouched here, so the changes made elsewhere survive.
  expect((await patch).postDataJSON()).toEqual({ name: "Renamed" });
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(await api(page, `tanks/${id}`)).toMatchObject(elsewhere);
});

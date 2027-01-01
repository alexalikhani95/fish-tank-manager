import {
  expect,
  test,
  type Page,
  type Request,
  type Route,
} from "@playwright/test";
import {
  api,
  createTank,
  email,
  fits,
  hold,
  openInApp,
  password,
  refocus,
  signIn,
} from "./helpers";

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

const addTank = (page: Page) =>
  page.getByRole("link", { name: "Add Tank" }).click();
const toDashboard = (page: Page) =>
  page.getByRole("link", { name: "Back to Dashboard" }).click();

test("Add Tank keeps what was typed until Cancel or a confirmed save", async ({
  page,
}) => {
  await signIn(page);
  await addTank(page);
  const { name, volume, brand, model } = form(page);
  const { addFish, addPlant, fishName, fishCount, plantName } = rows(page);
  const create = page.getByRole("button", { name: "Create Tank" });
  await name.fill(" Draft Tank");
  await volume.fill("080.50");
  await brand.fill("Juwel");
  await model.fill("Rio");
  await addFish.click();
  await fishName(1).fill("Guppy");
  await fishCount(1).fill("six");
  await addPlant.click();
  await plantName(1).fill("Moss");
  await create.click();
  await expect(fishCount(1)).toHaveAttribute("aria-invalid", "true");

  await toDashboard(page);
  await page.getByRole("link", { name: "Settings" }).click();
  await expect(page.getByRole("heading", { name: "Settings" })).toBeVisible();
  await page.goBack();
  await addTank(page);
  const typed = async () => {
    await expect(name).toHaveValue(" Draft Tank");
    await expect(volume).toHaveValue("080.50");
    await expect(brand).toHaveValue("Juwel");
    await expect(model).toHaveValue("Rio");
    await expect(fishName(1)).toHaveValue("Guppy");
    await expect(fishCount(1)).toHaveValue("six");
    await expect(plantName(1)).toHaveValue("Moss");
  };
  await typed();
  // Field errors are not kept.
  await expect(fishCount(1)).toHaveAttribute("aria-invalid", "false");

  const empty = async () => {
    await expect(name).toHaveValue("");
    await expect(volume).toHaveValue("");
    await expect(fishName(1)).toHaveCount(0);
  };
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeFocused();
  await addTank(page);
  await empty();

  await name.fill("Drafted Tank");
  await volume.fill("40");
  await create.click();
  await expect(
    page.getByRole("heading", { name: "Drafted Tank" }),
  ).toBeVisible();
  await toDashboard(page);
  await addTank(page);
  await empty();
});

/** To another Tank form without a reload, which would lose the drafts. */
const openEdit = (page: Page, id: string) =>
  openInApp(page, `/tanks/${id}/edit`);

/** Change a unit in Settings, as the User would. */
async function chooseVolumeUnit(page: Page, label: string) {
  await openInApp(page, "/settings");
  await page.getByRole("radio", { name: label }).check();
  await page.getByRole("button", { name: "Save units" }).click();
  await expect(page.getByText("Units saved.")).toBeVisible();
}

async function signOutAndIn(page: Page) {
  await openInApp(page, "/settings");
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await signInAgain(page);
}

/** Through the form: a reload would clear the drafts by itself. */
async function signInAgain(page: Page) {
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
}

test("each Tank being edited keeps its own draft, over the values it started from", async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page);
  const one = await createTank(page, "Draft One", 40);
  const two = await createTank(page, "Draft Two", 60);
  await page.goto(`/tanks/${one}/edit`);
  const { name, volume, brand, save } = form(page);
  await brand.fill("Fluval");
  await openEdit(page, two);
  await expect(name).toHaveValue("Draft Two");
  await expect(brand).toHaveValue("");
  await volume.fill("nonsense");
  await openEdit(page, one);
  await expect(name).toHaveValue("Draft One");
  await expect(brand).toHaveValue("Fluval");
  await page.getByRole("link", { name: "Back to Tank" }).click();
  await expect(page.getByRole("heading", { name: "Draft One" })).toBeVisible();
  // Kept however long the User is away, and while the Tank is refetched.
  await api(page, `tanks/${one}`, "PATCH", { model: "Elsewhere" });
  await page.clock.fastForward("20:00");
  await openEdit(page, two);
  await expect(volume).toHaveValue("nonsense");
  await openEdit(page, one);
  await expect(brand).toHaveValue("Fluval");
  const writes = writesOf(page);
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes).toEqual([{ method: "PATCH", body: { brand: "Fluval" } }]);

  // Typed back to what it was: no draft, so the next visit shows the latest Tank.
  await openEdit(page, two);
  await volume.fill("60.0");
  await expect(save).toBeDisabled();
  await openInApp(page, "/");
  await api(page, `tanks/${two}`, "PATCH", { volumeLitres: 75 });
  await openEdit(page, two);
  await expect(volume).toHaveValue("75");

  await brand.fill("Discarded");
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Draft Two" })).toBeVisible();
  await openEdit(page, two);
  await expect(brand).toHaveValue("");
});

test("a typed Volume keeps its unit, and an untouched one follows Settings", async ({
  page,
}) => {
  await signIn(page);
  const typed = await createTank(page, "Typed Volume Tank", 40);
  const untouched = await createTank(page, "Untouched Volume Tank", 45.4609);
  const { name, volume, save } = form(page);
  const litres = page.getByLabel("Volume (L)");
  const gallons = page.getByLabel("Volume (UK gal)");
  await openEdit(page, typed);
  await volume.fill("50");
  await openEdit(page, untouched);
  await expect(volume).toHaveValue("45.4609");
  await name.fill("Renamed Volume Tank");
  await openInApp(page, "/tanks/new");
  await name.fill("No Volume yet");

  await chooseVolumeUnit(page, "UK gallons");
  await openInApp(page, "/tanks/new");
  await expect(name).toHaveValue("No Volume yet");
  await expect(gallons).toHaveValue("");
  await gallons.fill("12");
  await openEdit(page, typed);
  await expect(litres).toHaveValue("50");
  await openEdit(page, untouched);
  await expect(name).toHaveValue("Renamed Volume Tank");
  await expect(gallons).toHaveValue("10");
  const writes = writesOf(page);
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes[0].body).toEqual({ name: "Renamed Volume Tank" });

  await chooseVolumeUnit(page, "Litres");
  await openInApp(page, "/tanks/new");
  await expect(gallons).toHaveValue("12");
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(
    page.getByRole("heading", { name: "No Volume yet" }),
  ).toBeVisible();
  expect(writes.at(-1)!.body).toMatchObject({
    volumeLitres: expect.closeTo(54.55308, 10),
  });
});

test("a draft remembers an unconfirmed save, even when typed back to the old values", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Unsure Tank", 40);
  const url = `**/api/v1/tanks/${id}`;
  await openEdit(page, id);
  const { name, save } = form(page);
  await name.fill("Sure Tank");
  await loseReply(page, url, "PATCH");
  await save.click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("not confirmed as saved");
  await page.unroute(url);
  await name.fill("Unsure Tank");
  await alert.getByRole("link", { name: "check the Tank" }).click();
  await expect(page.getByRole("heading", { name: "Sure Tank" })).toBeVisible();
  await openEdit(page, id);
  await expect(name).toHaveValue("Unsure Tank");
  await expect(alert).toContainText("not confirmed as saved");
  const writes = writesOf(page);
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(writes[0].body).toEqual({
    name: "Unsure Tank",
    volumeLitres: 40,
    brand: "",
    model: "",
    fish: [],
    plants: [],
  });
  await openEdit(page, id);
  await expect(name).toHaveValue("Unsure Tank");
  await expect(alert).toHaveCount(0);
});

test("an unconfirmed Add Tank draft returns with its warning", async ({
  page,
}) => {
  await signIn(page);
  await addTank(page);
  const { name, volume } = form(page);
  await name.fill("Maybe Tank");
  await volume.fill("40");
  await loseReply(page, "**/api/v1/tanks", "POST");
  await page.getByRole("button", { name: "Create Tank" }).click();
  const alert = page.getByRole("alert");
  await expect(alert).toContainText("added twice");
  await toDashboard(page);
  await addTank(page);
  await expect(name).toHaveValue("Maybe Tank");
  await expect(alert).toContainText("added twice");
});

test("drafts go when the User signs out or the sign-in expires", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Private Tank", 40);
  const { name, brand } = form(page);
  const fill = async () => {
    await openInApp(page, "/tanks/new");
    await name.fill("Private draft");
    await openEdit(page, id);
    await brand.fill("Private brand");
  };
  const expectNone = async () => {
    await openInApp(page, "/tanks/new");
    await expect(page.getByRole("heading", { name: "Add Tank" })).toBeVisible();
    await expect(name).toHaveValue("");
    await openEdit(page, id);
    await expect(name).toHaveValue("Private Tank");
    await expect(brand).toHaveValue("");
  };
  await fill();
  await signOutAndIn(page);
  await expectNone();

  await fill();
  const url = `**/api/v1/tanks/${id}`;
  await page.route(url, (route) =>
    route.fulfill({ status: 401, json: { message: "unauthorized" } }),
  );
  await page.getByRole("button", { name: "Save Tank" }).click();
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await page.unroute(url);
  await signInAgain(page);
  await expectNone();
});

test("a save still going at sign-out leaves no draft behind, nor touches a new one", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Signed out Tank", 40);
  const { name, brand, save } = form(page);
  for (const fails of [false, true]) {
    await openEdit(page, id);
    await brand.fill("Before sign-out");
    const url = `**/api/v1/tanks/${id}`;
    const release = await hold(page, url, "PATCH", (route) =>
      fails ? route.abort("failed") : route.fulfill({ json: {} }),
    );
    await save.click();
    await expect(page.getByRole("button", { name: "Saving…" })).toBeVisible();
    await signOutAndIn(page);
    const patch = (request: Request) => request.method() === "PATCH";
    const end = fails
      ? page.waitForEvent("requestfailed", patch)
      : page.waitForEvent("requestfinished", patch);
    // One Tank's form was sent; the other User's typing is in the same place.
    await openEdit(page, id);
    await expect(brand).toHaveValue("");
    await brand.fill("After sign-in");
    release();
    await end;
    await page.waitForTimeout(300); // for a wrong write to happen
    await expect(
      page.getByRole("heading", { name: "Edit Tank" }),
    ).toBeVisible();
    await openInApp(page, "/");
    await openEdit(page, id);
    await expect(name).toHaveValue("Signed out Tank");
    await expect(brand).toHaveValue("After sign-in");
    await expect(page.getByRole("alert")).toHaveCount(0);
    await page.unroute(url);
    await page.getByRole("link", { name: "Cancel", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "Signed out Tank" }),
    ).toBeVisible();
  }
});

test("the draft of a Tank deleted elsewhere is dropped", async ({ page }) => {
  await signIn(page);
  const id = await createTank(page, "Vanished Tank", 40);
  await openEdit(page, id);
  const { brand } = form(page);
  await brand.fill("Too late");
  await openInApp(page, "/");
  // A 404 only for now, so that a surviving draft would show afterwards.
  const url = `**/api/v1/tanks/${id}`;
  await page.route(url, (route) =>
    route.fulfill({ status: 404, json: { message: "Not found" } }),
  );
  await openEdit(page, id);
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeVisible();
  await page.unroute(url);
  await openInApp(page, "/");
  await openEdit(page, id);
  await expect(brand).toHaveValue("");

  // Deleted here: the same, with the delete only pretended.
  await brand.fill("Too late again");
  await page.route(url, (route) =>
    route.request().method() === "DELETE"
      ? route.fulfill({ status: 204 })
      : route.fallback(),
  );
  await page.getByRole("button", { name: "Delete Tank" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete Tank" })
    .click();
  await expect(page.getByText("Vanished Tank deleted.")).toBeVisible();
  await openEdit(page, id);
  await expect(brand).toHaveValue("");
});

test("a save left behind finishes once, without moving the User", async ({
  page,
}) => {
  await signIn(page);
  const { name, volume } = form(page);
  const saving = page.getByRole("button", { name: "Saving…" });
  const cancel = page.getByRole("link", { name: "Cancel", exact: true });
  const writes = writesOf(page);
  const create = async (tank: string) => {
    await openInApp(page, "/tanks/new");
    await name.fill(tank);
    await volume.fill("40");
    const release = await hold(page, "**/api/v1/tanks", "POST", (route) =>
      route.continue(),
    );
    await page.getByRole("button", { name: "Create Tank" }).click();
    await expect(saving).toBeDisabled();
    await expect(cancel).toHaveCount(0);
    await toDashboard(page);
    await addTank(page);
    await expect(name).toHaveValue(tank);
    await expect(name).toBeDisabled();
    await expect(saving).toBeDisabled();
    await expect(cancel).toHaveCount(0);
    return release;
  };
  let release = await create("Left behind Tank");
  await toDashboard(page);
  release();
  await expect(
    page.getByRole("link", { name: /^Left behind Tank/ }),
  ).toBeVisible();
  await page.waitForTimeout(300); // for a wrong move to happen
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
  await addTank(page);
  await expect(name).toHaveValue("");
  await page.unroute("**/api/v1/tanks");

  // Back on the form in time: as if it had never been left.
  release = await create("Waited for Tank");
  release();
  await expect(
    page.getByRole("heading", { name: "Waited for Tank" }),
  ).toBeVisible();
  expect(writes).toHaveLength(2);
});

test("a save that fails after the User left keeps the draft", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Left failing Tank", 40);
  const { brand, save } = form(page);
  const url = `**/api/v1/tanks/${id}`;
  const alert = page.getByRole("alert");
  const reject = (route: Route) =>
    route.fulfill({
      status: 400,
      json: { errors: [{ field: "brand", message: "Bad brand" }] },
    });
  const leaveSaving = async (finish: (route: Route) => Promise<void>) => {
    const release = await hold(page, url, "PATCH", finish);
    await save.click();
    await expect(page.getByRole("button", { name: "Saving…" })).toBeVisible();
    await openInApp(page, "/");
    await expect(
      page.getByRole("heading", { name: "Your Tanks" }),
    ).toBeVisible();
    return release;
  };

  // Rejected while away: no message, until it is sent again.
  await openEdit(page, id);
  await brand.fill("Juwel");
  let release = await leaveSaving(reject);
  const rejected = page.waitForResponse((r) => r.status() === 400);
  release();
  await (await rejected).finished();
  await openEdit(page, id);
  await expect(brand).toHaveValue("Juwel");
  await expect(save).toBeEnabled();
  await expect(alert).toHaveCount(0);
  // Rejected with the form open again: the error is on its field.
  await page.unroute(url);
  release = await leaveSaving(reject);
  await openEdit(page, id);
  await expect(brand).toBeDisabled();
  release();
  await expect(alert).toHaveText("Check the highlighted fields.");
  await expect(alert).toBeFocused();
  await expect(brand).toHaveAccessibleDescription("Bad brand");

  // Recorded, but the reply is lost while away.
  await page.unroute(url);
  release = await leaveSaving(async (route) => {
    await route.fetch();
    await route.abort("failed");
  });
  const lost = page.waitForEvent("requestfailed");
  release();
  await lost;
  await openEdit(page, id);
  await expect(alert).toContainText("not confirmed as saved");
  await expect(brand).toHaveValue("Juwel");
  await page.unroute(url);
  const writes = writesOf(page);
  await save.click();
  await expect(page.getByText("Tank saved.")).toBeVisible();
  expect(Object.keys(writes[0].body as object)).toHaveLength(6);
});

import { expect, test } from "@playwright/test";
import { createTank, fits, signIn } from "./helpers";

test("Add Tank in a UK-gallon preference: field errors, unconfirmed create, Tank switch and missing Tank", async ({
  page,
}) => {
  page.on("pageerror", (error) =>
    console.error("BROWSER ERROR", error.message),
  );
  await signIn(page);
  const riverId = await createTank(page, "Second Tank", 80.25);
  // Prepare an existing preference via the real API, without a settings screen.
  expect(
    await page.evaluate(
      async () =>
        (
          await fetch("/api/v1/me", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ volumeUnit: "ukGal" }),
          })
        ).status,
    ),
  ).toBe(200);
  await page.goto("/tanks/new");
  await expect(page.getByRole("heading", { name: "Add Tank" })).toBeFocused();
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(
    page.getByLabel("Name", { exact: true }),
  ).toHaveAccessibleDescription("Enter a name of 1–80 characters.");
  await expect(
    page.getByLabel("Volume (UK gal)", { exact: true }),
  ).toHaveAttribute("aria-invalid", "true");
  // Submitting moves focus to the first invalid field.
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  // Over 80 characters after trimming is a field error, not silent truncation.
  await page.getByLabel("Name", { exact: true }).fill(` ${"a".repeat(81)} `);
  await page.getByLabel("Volume (UK gal)", { exact: true }).fill("10.25");
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(page.getByLabel("Name", { exact: true })).toBeFocused();
  await expect(page.getByLabel("Name", { exact: true })).toHaveAttribute(
    "aria-invalid",
    "true",
  );
  await page.getByLabel("Name", { exact: true }).fill("UK Tank");
  // A finite amount that overflows litres is a field error, not a server round trip.
  await page.getByLabel("Volume (UK gal)", { exact: true }).fill("1e308");
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(
    page.getByLabel("Volume (UK gal)", { exact: true }),
  ).toBeFocused();
  await expect(
    page.getByLabel("Volume (UK gal)", { exact: true }),
  ).toHaveAccessibleDescription(
    "Enter a volume above zero in UK gal, like 80 or 80.5.",
  );
  await page.getByLabel("Volume (UK gal)", { exact: true }).fill("10.25");
  // An unconfirmed create keeps the values and is never retried automatically.
  let posts = 0;
  await page.route("**/api/v1/tanks", (route) =>
    route.request().method() === "POST"
      ? (posts++, route.abort())
      : route.fallback(),
  );
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Your Tank was not confirmed as saved",
  );
  expect(posts).toBe(1);
  await expect(page.getByLabel("Name", { exact: true })).toHaveValue("UK Tank");
  await expect(page.getByLabel("Volume (UK gal)", { exact: true })).toHaveValue(
    "10.25",
  );
  await page.unroute("**/api/v1/tanks");
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(page.getByRole("heading", { name: "UK Tank" })).toBeFocused();
  expect(
    await page.evaluate(async () => {
      const tanks = await (await fetch("/api/v1/tanks")).json();
      return tanks.find((tank: { name: string }) => tank.name === "UK Tank")
        .volumeLitres;
    }),
  ).toBeCloseTo(46.5974225, 10);
  await page.reload();
  await expect(page.getByText("10 UK gal", { exact: true })).toBeVisible();
  // Switching straight from one Tank to another never shows the first Tank's data.
  const riverPath = `/tanks/${riverId}`;
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await page.evaluate((riverPath) => {
    const w = window as unknown as { leaked: string[] };
    w.leaked = [];
    // The URL changes before the new route renders (router transitions), so only
    // count a leak once the second Tank's view has appeared.
    let newView = false;
    new MutationObserver(() => {
      const shown = document.querySelector("main")?.textContent ?? "";
      if (/Loading Tank…|Second Tank/.test(shown)) newView = true;
      if (newView && /UK Tank|10 UK gal/.test(shown)) w.leaked.push(shown);
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    history.pushState({}, "", riverPath);
    dispatchEvent(new PopStateEvent("popstate"));
  }, riverPath);
  await expect(
    page.getByRole("heading", { name: "Second Tank" }),
  ).toBeVisible();
  await expect(page.getByText("18 UK gal", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { leaked: string[] }).leaked,
    ),
  ).toEqual([]);
  await page.goto("/tanks/000000000000000000000000");
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeFocused();
});

test("Dashboard cards show each Tank's last dates and log links, stacked on a phone and side by side on a computer", async ({
  page,
}) => {
  await signIn(page);
  const long = `Long ${"name".repeat(18)}`;
  const tank = { volumeLitres: 125, photoUrl: null };
  const tanks = [
    { ...tank, _id: "b", name: "Living room", lastWaterChangeAt: "2026-11-01" },
    { ...tank, _id: "a", name: long, lastWaterTestAt: "2026-10-01" },
  ];
  let reply: object = { json: tanks };
  await page.route("**/api/v1/tanks", (route) => route.fulfill(reply));
  await page.clock.setFixedTime(new Date(2026, 10, 13, 12));
  await page.goto("/");

  const cards = page.getByRole("main").getByRole("listitem");
  await expect(cards).toHaveCount(2);
  const [first, second] = [cards.nth(0), cards.nth(1)];
  await expect(first).toContainText(/Living room(125 L|27 UK gal)/);
  await expect(first).toContainText(
    "Last water change1 Nov 2026 (12 days ago)Last water testNone yet",
  );
  await expect(second).toContainText(
    "Last water changeNone yetLast water test1 Oct 2026 (43 days ago)",
  );
  const open = first.getByRole("link", { name: /^Living room \d/ });
  await expect(open).toHaveAttribute("href", "/tanks/b");
  await expect(open.locator("svg")).toBeVisible(); // the drawn tank
  for (const [label, text, path] of [
    ["Log water change for Living room", "Water change", "water-change"],
    ["Log water test for Living room", "Water test", "water-test"],
  ]) {
    const link = first.getByRole("link", { name: label, exact: true });
    await expect(link).toHaveText(text);
    await expect(link).toHaveAttribute("href", `/tanks/b/${path}`);
    expect((await link.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }

  const boxes = async () => [
    (await first.boundingBox())!,
    (await second.boundingBox())!,
  ];
  let [a, b] = await boxes();
  expect(b.x).toBe(a.x);
  expect(b.y).toBeGreaterThanOrEqual(a.y + a.height);
  expect(await fits(page)).toBe(true);
  await page.setViewportSize({ width: 1280, height: 800 });
  [a, b] = await boxes();
  expect(b.y).toBe(a.y);
  expect(b.x).toBeGreaterThanOrEqual(a.x + a.width);
  expect(a.width).toBeGreaterThanOrEqual(288);
  await page.setViewportSize({ width: 320, height: 740 });

  // With no Tanks, and with no list at all, Add Tank is still offered.
  const add = page.getByRole("link", { name: "Add Tank" });
  reply = { json: [] };
  await page.reload();
  await expect(page.getByText("No Tanks yet")).toBeVisible();
  await expect(
    page.getByText("Add your first Tank to start its log."),
  ).toBeVisible();
  await expect(add).toBeVisible();
  reply = { status: 500 };
  await page.reload();
  await expect(page.getByText("We couldn’t load your Tanks")).toBeVisible();
  await expect(add).toBeVisible();
  reply = { json: tanks };
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(cards).toHaveCount(2);
});

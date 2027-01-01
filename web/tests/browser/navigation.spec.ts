import { expect, test, type Page } from "@playwright/test";
import { api, createTank, email, fits, signIn } from "./helpers";

const back = (page: Page, to: "Tank" | "Dashboard") =>
  page.getByRole("link", { name: `Back to ${to}`, exact: true });

test("every screen below the Dashboard goes back to its fixed parent and fits 320px", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "W".repeat(80), 100);
  const change = await api(page, `tanks/${id}/water-changes`, "POST", {
    at: "2026-11-01",
    percent: 25,
  });
  const gone = "000000000000000000000000";
  await page.goto("/");
  await expect(
    page.getByRole("link", { name: "Settings", exact: true }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^Back to/ })).toHaveCount(0);
  expect(await fits(page)).toBe(true);

  for (const [path, heading, parent] of [
    ["/settings", "Settings", "/"],
    ["/tanks/new", "Add Tank", "/"],
    [`/tanks/${id}`, "W".repeat(80), "/"],
    [`/tanks/${id}/`, "W".repeat(80), "/"],
    [`/tanks/${id}/edit`, "Edit Tank", `/tanks/${id}`],
    [`/tanks/${id}/water-change`, "Log water change", `/tanks/${id}`],
    [
      `/tanks/${id}/water-change?id=${change._id}`,
      "Edit water change",
      `/tanks/${id}`,
    ],
    [
      `/tanks/${id}/water-change?id=${gone}`,
      "Water change unavailable",
      `/tanks/${id}`,
    ],
    [`/tanks/${id}/water-test`, "Log water test", `/tanks/${id}`],
    [`/tanks/${gone}`, "Tank not found", "/"],
    [`/tanks/${gone}/edit`, "Tank not found", "/"],
    [`/tanks/${gone}/water-change`, "Tank not found", "/"],
    [`/tanks/${gone}/water-test`, "Tank not found", "/"],
  ]) {
    await page.goto(path);
    await expect(
      page.getByRole("heading", { name: heading, exact: true }),
    ).toBeFocused();
    expect(await fits(page), path).toBe(true);
    await back(page, parent === "/" ? "Dashboard" : "Tank").click();
    await expect(page).toHaveURL(new URL(parent, page.url()).href);
  }
});

test("the back link is there while a Tank loads, and skips one deleted under an open form", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Vanishing Tank", 100);
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(`**/api/v1/tanks/${id}`, async (route) => {
    await held;
    await route.continue();
  });
  await page.goto(`/tanks/${id}/edit`);
  await expect(page.getByText("Loading Tank…")).toBeVisible();
  await expect(back(page, "Tank")).toBeVisible();
  release();
  await page.getByLabel("Name", { exact: true }).fill("Too late");
  await api(page, `tanks/${id}`, "DELETE");
  await page.getByRole("button", { name: "Save Tank" }).click();
  await expect(page.getByRole("alert")).toContainText("no longer available");
  await expect(back(page, "Tank")).toHaveCount(0);
  await back(page, "Dashboard").click();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
});

test("the bottom bar stays in view and never covers a focused control or the last content", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Bar Tank", 100);
  for (const [path, last] of [
    ["/tanks/new", "Add Plant"],
    [`/tanks/${id}/edit`, "Delete Tank"],
    [`/tanks/${id}/water-test`, "Note (optional)"],
  ]) {
    await page.goto(path);
    const save = page.getByRole("button", { name: /^(Save|Create)/ });
    const end =
      last === "Note (optional)"
        ? page.getByLabel(last)
        : page.getByRole("button", { name: last });
    await expect(save).toBeInViewport({ ratio: 1 });
    // Tab down the screen, then back up it.
    for (const key of ["Tab", "Shift+Tab"])
      for (let i = 0; i < 15; i++) {
        await page.keyboard.press(key);
        const covered = await page.evaluate(() => {
          const bar = document.querySelector("[data-bottom-bar]")!;
          const focused = document.activeElement!;
          if (focused === document.body || bar.contains(focused)) return false;
          return (
            focused.getBoundingClientRect().bottom >
            bar.getBoundingClientRect().top
          );
        });
        expect(covered, `${path} ${key} ${i}`).toBe(false);
      }
    await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
    const [content, bar] = [
      (await end.boundingBox())!,
      (await save.boundingBox())!,
    ];
    expect(content.y + content.height).toBeLessThan(bar.y);
    await expect(save).toBeInViewport({ ratio: 1 });
  }
});

test("the Tank's log buttons stay in view and clear of focus and the last entry", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Log bar Tank", 100);
  for (let percent = 10; percent <= 60; percent += 10)
    await api(page, `tanks/${id}/water-changes`, "POST", {
      at: "2026-11-01",
      percent,
    });
  await page.goto(`/tanks/${id}`);
  const entries = page
    .getByRole("list", { name: "History" })
    .getByRole("listitem");
  await expect(entries).toHaveCount(6);
  const change = page.getByRole("link", { name: "Log water change" });
  const waterTest = page.getByRole("link", { name: "Log water test" });
  const bar = page.locator("[data-bottom-bar]");
  for (const more of await entries.getByRole("button").all()) {
    await more.focus();
    const button = (await more.boundingBox())!;
    expect(button.y + button.height).toBeLessThanOrEqual(
      (await bar.boundingBox())!.y,
    );
    await expect(change).toBeInViewport({ ratio: 1 });
    await expect(waterTest).toBeInViewport({ ratio: 1 });
  }
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const last = (await entries.last().boundingBox())!;
  expect(last.y + last.height).toBeLessThan((await bar.boundingBox())!.y);
  await waterTest.click();
  await expect(page).toHaveURL(new RegExp(`/tanks/${id}/water-test$`));
});

test("Settings shows who is signed in, and says when sign-out fails", async ({
  page,
  context,
}) => {
  await signIn(page);
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await expect(page.getByText(email, { exact: true })).toBeVisible();
  const signOut = page.getByRole("button", { name: "Sign out" });
  await context.setOffline(true);
  await expect(signOut).toBeDisabled();
  await expect(page.getByRole("status")).toContainText("You’re offline.");
  await context.setOffline(false);
  await page.route("**/api/v1/auth/logout", (route) => route.abort());
  await signOut.click();
  await expect(page.getByRole("alert")).toHaveText(
    "Sign-out was not confirmed. Please reconnect and try again.",
  );
  await page.unroute("**/api/v1/auth/logout");
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByText("Fish Tank Manager")).toBeVisible();
});

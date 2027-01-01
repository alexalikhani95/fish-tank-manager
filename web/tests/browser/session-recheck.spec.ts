import { expect, test } from "@playwright/test";
import { createTank, signIn } from "./helpers";

test("a failed sign-in recheck keeps the open form and its typed values", async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page);
  const tankId = await createTank(page, "Recheck Tank", 40);
  await page.goto(`/tanks/${tankId}/water-change`);
  const percent = page.getByLabel("Percentage replaced (%)");
  await percent.fill("35");

  let rechecks = 0;
  await page.route("**/api/v1/me", (route) => {
    rechecks++;
    return route.abort();
  });
  // Returning to the app once the 30 s freshness window has passed.
  await page.clock.fastForward(31_000);
  const failed = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/api/v1/me"),
  );
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );
  await failed;
  await page.clock.runFor(1_000);

  expect(rechecks).toBe(1);
  await expect(percent).toHaveValue("35");
  await expect(
    page.getByRole("heading", { name: "Unable to connect" }),
  ).toHaveCount(0);
});

test("a recheck that finds another User empties the open Tank form", async ({
  page,
}) => {
  await page.clock.install();
  await signIn(page);
  await page.goto("/tanks/new");
  const name = page.getByLabel("Name", { exact: true });
  await name.fill("First User’s Tank");

  // As if another tab had signed in as someone else.
  await page.route("**/api/v1/me", async (route) => {
    const user = await (await route.fetch()).json();
    await route.fulfill({ json: { ...user, _id: "another-user" } });
  });
  await page.clock.fastForward(31_000);
  await page.evaluate(() =>
    window.dispatchEvent(new Event("visibilitychange")),
  );

  await expect(name).toHaveValue("");
});

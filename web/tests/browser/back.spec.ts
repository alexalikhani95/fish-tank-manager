import { expect, test, type Page } from "@playwright/test";
import { api, createTank, hold, openMore, signIn } from "./helpers";

const dashboard = (page: Page) =>
  page.getByRole("heading", { name: "Your Tanks" });
const link = (page: Page, name: string) =>
  page.getByRole("link", { name, exact: true });

/** Dashboard → Tank, through its card. */
async function openTank(page: Page, name: string) {
  await page.getByRole("link", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("heading", { name })).toBeFocused();
}

/** On the Tank, with just this message in view and the focus on its name. */
async function expectSaved(page: Page, id: string, message: string) {
  await expect(page).toHaveURL(new RegExp(`/tanks/${id}$`));
  await expect(page.getByText(/ saved\.$/)).toHaveText([message]);
  await expect(page.getByText(message)).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole("heading", { level: 1 })).toBeFocused();
}

const change = {
  link: "Log water change",
  path: "water-change",
  message: "Water change saved.",
  fill: (page: Page) => page.getByLabel("Percentage replaced (%)").fill("10"),
  save: (page: Page) =>
    page.getByRole("button", { name: "Save water change" }).click(),
};
const waterTest = {
  link: "Log water test",
  path: "water-test",
  message: "Water test saved.",
  fill: (page: Page) => page.getByLabel(/^Nitrate/).fill("15"),
  save: (page: Page) =>
    page.getByRole("button", { name: "Save water test" }).click(),
};

for (const log of [change, waterTest]) {
  test(`${log.link}: one Back after saving shows the Dashboard, from the Tank or its card`, async ({
    page,
  }) => {
    await signIn(page);
    const name = `Back ${log.path} Tank`;
    const id = await createTank(page, name, 100);
    await page.goto("/");

    for (const reload of [false, true]) {
      await openTank(page, name);
      await link(page, log.link).click();
      if (reload) await page.reload();
      await log.fill(page);
      await log.save(page);
      await expectSaved(page, id, log.message);
      await page.goBack();
      await expect(dashboard(page)).toBeFocused();
    }

    await link(page, `${log.link} for ${name}`).click();
    await log.fill(page);
    await log.save(page);
    await expectSaved(page, id, log.message);
    await page.goBack();
    await expect(dashboard(page)).toBeFocused();
  });

  test(`${log.link}: a form opened by its URL gives way to its Tank`, async ({
    page,
  }) => {
    await signIn(page);
    const id = await createTank(page, "Direct Tank", 100);
    await page.goto(`/tanks/${id}/${log.path}`);
    await log.fill(page);
    await log.save(page);
    await expectSaved(page, id, log.message);
    await page.goBack();
    await expect(dashboard(page)).toBeVisible();
  });

  test(`${log.link}: Save does nothing between its save and the move to the Tank`, async ({
    page,
  }) => {
    await signIn(page);
    const name = `Twice ${log.path} Tank`;
    const id = await createTank(page, name, 100);
    await page.goto("/");
    await openTank(page, name);
    await link(page, log.link).click();
    await log.fill(page);
    // Hold the browser's move back to the Tank, so the form stays after saving.
    await page.evaluate(() => {
      const go = history.go.bind(history);
      history.go = (delta) =>
        void Object.assign(window, { move: () => go(delta) });
    });
    let posts = 0;
    page.on("request", (request) => {
      if (request.method() === "POST") posts++;
    });
    await log.save(page);
    await page.waitForFunction(() => "move" in window);
    await log.save(page); // waits for the button to be enabled again
    await page.evaluate(() => (window as unknown as { move(): void }).move());
    await expectSaved(page, id, log.message);
    expect(posts).toBe(1);
  });

  test(`${log.link}: leaving while it saves does not move the User`, async ({
    page,
  }) => {
    await signIn(page);
    const name = `Left ${log.path} Tank`;
    const id = await createTank(page, name, 100);
    await page.goto("/");
    await openTank(page, name);
    await link(page, log.link).click();
    await log.fill(page);
    const release = await hold(page, `**/${log.path}s`, "POST", (route) =>
      route.continue(),
    );
    await log.save(page);
    await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
    await link(page, "Back to Tank").click();
    await link(page, "Back to Dashboard").click();
    release();
    await expect(
      page.getByRole("link", { name: new RegExp(`^${name}.*today`) }),
    ).toBeVisible();
    await page.waitForTimeout(300); // for a wrong move to happen
    await expect(dashboard(page)).toBeVisible();
    expect(await api(page, `tanks/${id}/${log.path}s`)).toHaveLength(1);
  });
}

test("one Back after editing entries and the Tank shows the Dashboard", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Back corrected Tank", 100);
  await api(page, `tanks/${id}/water-tests`, "POST", {
    at: "2026-11-02",
    readings: { nitrate: 5 },
  });
  // Enough entries that Edit is far down the Tank screen.
  for (let percent = 20; percent <= 90; percent += 10)
    await api(page, `tanks/${id}/water-changes`, "POST", {
      at: "2026-11-01",
      percent,
    });
  await page.goto("/");
  await openTank(page, "Back corrected Tank");

  // One after the other: each message replaces the one before.
  await openMore(page);
  await page
    .getByRole("link", { name: /^Edit water change/ })
    .last()
    .click();
  await change.fill(page);
  await change.save(page);
  await expectSaved(page, id, change.message);

  await openMore(page);
  await page.getByRole("link", { name: /^Edit water test/ }).click();
  await waterTest.fill(page);
  await waterTest.save(page);
  await expectSaved(page, id, waterTest.message);

  await link(page, "Edit Tank").click();
  await page.getByLabel("Brand (optional)").fill("Juwel");
  await page.getByRole("button", { name: "Save Tank" }).click();
  await expectSaved(page, id, "Tank saved.");

  await page.goBack();
  await expect(dashboard(page)).toBeFocused();
});

test("an edit form opened by its URL gives way to its Tank", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Direct corrected Tank", 100);
  await page.goto(`/tanks/${id}/edit`);
  await page.getByLabel("Brand (optional)").fill("Juwel");
  await page.getByRole("button", { name: "Save Tank" }).click();
  await expectSaved(page, id, "Tank saved.");
  await page.goBack();
  await expect(dashboard(page)).toBeVisible();
});

test("one Back after adding a Tank shows the Dashboard", async ({ page }) => {
  await signIn(page);
  await link(page, "Add Tank").click();
  await page.getByLabel("Name", { exact: true }).fill("Back new Tank");
  await page.getByLabel(/^Volume/).fill("40");
  await page.getByRole("button", { name: "Create Tank" }).click();
  await expect(
    page.getByRole("heading", { name: "Back new Tank" }),
  ).toBeFocused();
  await page.goBack();
  await expect(dashboard(page)).toBeFocused();
});

test("Back after deleting a Tank does not show its edit form", async ({
  page,
}) => {
  await signIn(page);
  await createTank(page, "Back deleted Tank", 100);
  await page.goto("/");
  await openTank(page, "Back deleted Tank");
  await link(page, "Edit Tank").click();
  await page.getByRole("button", { name: "Delete Tank" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete Tank" })
    .click();
  await expect(page.getByText("Back deleted Tank deleted.")).toBeVisible();
  await expect(dashboard(page)).toBeVisible();
  // The Tank it was opened from, which is gone.
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeVisible();
  await page.goBack();
  await expect(dashboard(page)).toBeVisible();
});

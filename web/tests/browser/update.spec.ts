import { readFile, writeFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";
import { createTank, signIn } from "./helpers";

// The preview serves this file from disk; any changed byte is a new version.
const worker = new URL("../../dist/sw.js", import.meta.url);

test("a new version is offered away from forms, and updates only the window that accepts it", async ({
  page,
  context,
}) => {
  const original = await readFile(worker, "utf8");
  await signIn(page);
  const id = await createTank(page, "Update Tank", 60);
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.goto("/");
  const message = page.getByRole("status").filter({ hasText: "New version" });
  const update = message.getByRole("button", { name: "Update" });
  const other = await context.newPage();
  await other.goto(`/tanks/${id}/water-change`);
  await other.getByLabel("Note (optional)").fill("half typed");
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
  await expect(message).toHaveCount(0);

  try {
    await writeFile(worker, `${original}\n// another version`);
    // Back from the background: no page is loaded.
    await page.evaluate(() =>
      document.dispatchEvent(new Event("visibilitychange")),
    );
    await expect(update).toBeVisible();

    // Not on a form, nor while a draft is kept.
    await page.getByRole("link", { name: "Add Tank" }).click();
    await page.getByLabel("Name", { exact: true }).fill("Draft");
    await expect(message).toHaveCount(0);
    await page.goBack();
    await expect(
      page.getByRole("heading", { name: "Your Tanks" }),
    ).toBeVisible();
    await expect(message).toHaveCount(0);
    await page.getByRole("link", { name: "Add Tank" }).click();
    await page.getByLabel("Name", { exact: true }).fill("");
    await page.goBack();
    await expect(update).toBeVisible();

    await page.getByRole("link", { name: /^Update Tank/ }).click();
    await expect(
      page.getByRole("heading", { name: "Update Tank" }),
    ).toBeVisible();
    await expect(update).toBeVisible();
    const reloaded = page.waitForEvent("load");
    await update.click();
    await reloaded;
    await expect(
      page.getByRole("heading", { name: "Update Tank" }),
    ).toBeVisible();
    expect(
      await page.evaluate(
        async () => (await navigator.serviceWorker.ready).waiting,
      ),
    ).toBeNull();
    await expect(message).toHaveCount(0);
    await expect(other.getByLabel("Note (optional)")).toHaveValue("half typed");
  } finally {
    await writeFile(worker, original);
  }
});

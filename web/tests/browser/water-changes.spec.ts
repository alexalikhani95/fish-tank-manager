import { expect, test } from "@playwright/test";
import { createTank, signIn } from "./helpers";

test("WaterChange form: field errors, offline-disabled save, unconfirmed save, same-day order and separate logs", async ({
  page,
  context,
}) => {
  page.on("pageerror", (error) =>
    console.error("BROWSER ERROR", error.message),
  );
  let posts = 0;
  page.on("request", (request) => {
    if (request.method() === "POST" && request.url().includes("/water-changes"))
      posts++;
  });
  await signIn(page);
  const pondId = await createTank(page, "Pond Tank", 100);
  const shrimpId = await createTank(page, "Shrimp Tank", 20);
  await page.goto(`/tanks/${pondId}/water-change`);
  await expect(
    page.getByRole("heading", { name: "Log water change" }),
  ).toBeFocused();
  const date = page.getByLabel("Date", { exact: true });
  const percent = page.getByLabel("Percentage replaced (%)");
  const note = page.getByLabel("Note (optional)");
  const save = page.getByRole("button", { name: "Save water change" });

  // Client checks: no request, error announced, first invalid field focused.
  for (const value of ["", "0", "101", "2.5", "ten"]) {
    await percent.fill(value);
    await save.click();
    await expect(percent).toBeFocused();
    await expect(percent).toHaveAccessibleDescription(
      "Enter a whole number from 1 to 100.",
    );
  }
  await date.fill("");
  await save.click();
  await expect(date).toBeFocused();
  await expect(date).toHaveAccessibleDescription(
    "Enter the date of the change.",
  );
  expect(posts).toBe(0);

  // The API is authoritative for the upper bound; its field error is shown.
  await date.fill("2999-01-01");
  await percent.fill("30");
  await save.click();
  await expect(page.getByRole("alert")).toContainText(
    "Check the highlighted fields.",
  );
  await expect(date).toHaveAccessibleDescription(
    "Date cannot be in the future",
  );
  expect(posts).toBe(1);

  // Offline: the Shell's announced banner, save disabled, values kept, nothing
  // replayed on reconnect.
  await date.fill("2026-11-02");
  await note.fill("  Offline note  ");
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(page.getByRole("status")).toContainText(
    "You’re offline. Connect before trying again.",
  );
  await expect(date).toHaveValue("2026-11-02");
  await expect(percent).toHaveValue("30");
  await expect(note).toHaveValue("  Offline note  ");
  await context.setOffline(false);
  await expect(save).toBeEnabled();
  await expect(note).toHaveValue("  Offline note  ");
  expect(posts).toBe(1);

  // Unconfirmed: values kept, one request, never retried automatically.
  await page.route("**/api/v1/tanks/*/water-changes", (route) =>
    route.request().method() === "POST" ? route.abort() : route.fallback(),
  );
  await save.click();
  await expect(page.getByRole("alert")).toContainText(
    "Your water change was not confirmed as saved",
  );
  await expect(page.getByRole("alert")).toBeFocused();
  expect(posts).toBe(2);
  await expect(percent).toHaveValue("30");
  await expect(note).toHaveValue("  Offline note  ");
  await page.unroute("**/api/v1/tanks/*/water-changes");
  await page.getByRole("link", { name: "check the log" }).click();
  await expect(page.getByRole("heading", { name: "Pond Tank" })).toBeVisible();
  await expect(page.getByText("No water changes yet.")).toBeVisible();
  expect(posts).toBe(2);

  // Two entries on the same day: newest entry first.
  for (const value of ["30", "10"]) {
    await page.getByRole("link", { name: "Log water change" }).click();
    await expect(
      page.getByRole("heading", { name: "Log water change" }),
    ).toBeFocused();
    await date.fill("2026-11-02");
    await percent.fill(value);
    await save.click();
    await expect(page.getByRole("status")).toContainText("Water change saved.");
  }
  const entries = page.getByRole("list", { name: "Water change log" });
  await expect(entries.getByRole("listitem")).toHaveText([
    /2 Nov 2026.*10% replaced/,
    /2 Nov 2026.*30% replaced/,
  ]);
  await expect(
    page.getByText("2 Nov 2026", { exact: true }).first(),
  ).toBeVisible();

  // Switching Tanks never shows the other Tank's log, even for a frame.
  const shrimpPath = `/tanks/${shrimpId}`;
  await page.evaluate((shrimpPath) => {
    const w = window as unknown as { leaked: string[] };
    w.leaked = [];
    new MutationObserver(() => {
      const shown = document.querySelector("main")?.textContent ?? "";
      if (
        location.pathname === shrimpPath &&
        /Pond Tank|% replaced/.test(shown)
      )
        w.leaked.push(shown);
    }).observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
    });
    history.pushState({}, "", shrimpPath);
    dispatchEvent(new PopStateEvent("popstate"));
  }, shrimpPath);
  await expect(
    page.getByRole("heading", { name: "Shrimp Tank" }),
  ).toBeVisible();
  await expect(page.getByText("No water changes yet.")).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { leaked: string[] }).leaked,
    ),
  ).toEqual([]);

  // Each dashboard card has its own summary and logging link.
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(page.getByRole("link", { name: /^Pond Tank/ })).toContainText(
    "Last water change: 2 Nov 2026",
  );
  await expect(page.getByRole("link", { name: /^Shrimp Tank/ })).toContainText(
    "No water changes yet.",
  );
  await page
    .getByRole("link", { name: "Log water change for Shrimp Tank" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${shrimpPath}/water-change$`));
  await expect(page.getByText("Shrimp Tank", { exact: true })).toBeVisible();
  await expect(percent).toHaveValue("");
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
  expect(posts).toBe(4);
});

test("corrects and deletes WaterChanges with cancellation and current summaries", async ({
  page,
  context,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Correction Tank", 40);
  const entries = await page.evaluate(async (tankId) => {
    const created = [];
    for (const percent of [20, 30]) {
      const response = await fetch(`/api/v1/tanks/${tankId}/water-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          at: "2026-11-02",
          percent,
          note: `${percent} note`,
        }),
      });
      created.push(await response.json());
    }
    return created;
  }, tankId);
  let writes = 0;
  page.on("request", (request) => {
    if (
      ["PATCH", "DELETE"].includes(request.method()) &&
      request.url().includes("water-changes/")
    )
      writes++;
  });
  await page.goto(`/tanks/${tankId}`);
  const log = page.getByRole("list", { name: "Water change log" });
  await log
    .getByRole("link", { name: /^Edit water change/ })
    .first()
    .click();
  await expect(
    page.getByRole("heading", { name: "Edit water change" }),
  ).toBeFocused();
  const date = page.getByLabel("Date", { exact: true });
  const percent = page.getByLabel("Percentage replaced (%)");
  const note = page.getByLabel("Note (optional)");
  const save = page.getByRole("button", { name: "Save water change" });
  await expect(date).toHaveValue("2026-11-02");
  await expect(percent).toHaveValue("30");
  await expect(note).toHaveValue("30 note");
  await expect(save).toBeDisabled();
  await percent.fill("030");
  await expect(save).toBeDisabled();
  await percent.fill("45");
  await page.getByRole("link", { name: "Cancel", exact: true }).click();
  expect(writes).toBe(0);
  await log
    .getByRole("link", { name: /^Edit water change/ })
    .first()
    .click();
  await percent.fill("0");
  await save.click();
  await expect(percent).toHaveAccessibleDescription(
    "Enter a whole number from 1 to 100.",
  );
  expect(writes).toBe(0);
  await percent.fill("45");
  await date.fill("2999-01-01");
  await save.click();
  await expect(date).toHaveAccessibleDescription(
    "Date cannot be in the future",
  );
  await expect(percent).toHaveValue("45");
  await date.fill("2026-10-01");
  await note.fill("");
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(percent).toHaveValue("45");
  await context.setOffline(false);
  await expect(save).toBeEnabled();
  expect(writes).toBe(1);
  let patch: unknown;
  page.on("request", (request) => {
    if (request.method() === "PATCH") patch = request.postDataJSON();
  });
  await save.click();
  await expect(page.getByRole("status")).toContainText("Water change saved.");
  expect(patch).toEqual({ at: "2026-10-01", percent: 45, note: "" });
  await expect(log.getByRole("listitem")).toHaveText([
    /2 Nov 2026.*20% replaced/,
    /1 Oct 2026.*45% replaced/,
  ]);
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("Last water change: 2 Nov 2026");
  await page.getByRole("link", { name: /^Correction Tank/ }).click();
  await log
    .getByRole("button", { name: /^Delete water change/ })
    .first()
    .click();
  const dialog = page.getByRole("dialog", { name: "Delete water change?" });
  await expect(dialog).toContainText("2 Nov 2026");
  await expect(dialog).toContainText("20% replaced");
  await expect(dialog).toContainText("20 note");
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  const firstDelete = log
    .getByRole("button", { name: /^Delete water change/ })
    .first();
  await expect(firstDelete).toBeFocused();
  await firstDelete.click();
  await dialog.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(dialog).not.toBeVisible();
  await expect(firstDelete).toBeFocused();
  expect(writes).toBe(2);
  await log
    .getByRole("button", { name: /^Delete water change/ })
    .first()
    .click();
  await context.setOffline(true);
  await expect(
    dialog.getByRole("button", { name: "Delete water change", exact: true }),
  ).toBeDisabled();
  await context.setOffline(false);
  await dialog
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText("Water change deleted.");
  await expect(page.getByRole("status")).toBeFocused();
  await expect(page.locator("dl").first()).toContainText("1 Oct 2026");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("Last water change: 1 Oct 2026");
  await page.getByRole("link", { name: /^Correction Tank/ }).click();
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  await dialog
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(page.getByText("No water changes yet.")).toBeVisible();
  await expect(page.locator("dl").first()).toContainText(
    "Last water changeNone yet",
  );
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("No water changes yet.");
  await page.goto(`/tanks/${tankId}/water-change?id=${entries[0]._id}`);
  await expect(
    page.getByText("This water change is no longer available."),
  ).toBeVisible();
  expect(writes).toBe(4);
});

test("lost correction responses refresh preloaded history and summaries without retrying", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Lost correction Tank", 40);
  const entry = await page.evaluate(async (tankId) => {
    const response = await fetch(`/api/v1/tanks/${tankId}/water-changes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        at: "2026-11-02",
        percent: 30,
        note: "Keep precision",
      }),
    });
    return response.json();
  }, tankId);
  await page.reload();
  await page.getByRole("link", { name: /^Lost correction Tank/ }).click();
  const log = page.getByRole("list", { name: "Water change log" });
  await expect(log).toContainText("30% replaced");
  await log.getByRole("link", { name: /^Edit water change/ }).click();
  await page.getByLabel("Date", { exact: true }).fill("2026-10-01");
  let patches = 0;
  let releasePatch!: () => void;
  const pendingPatch = new Promise<void>((resolve) => {
    releasePatch = resolve;
  });
  await page.route(
    `**/api/v1/tanks/${tankId}/water-changes/${entry._id}`,
    async (route) => {
      if (route.request().method() !== "PATCH") return route.fallback();
      patches++;
      await pendingPatch;
      expect(route.request().postDataJSON()).toEqual({ at: "2026-10-01" });
      const committed = await route.fetch();
      expect(committed.status()).toBe(200);
      await route.abort("failed");
    },
  );
  await page.getByRole("button", { name: "Save water change" }).click();
  await expect(page.getByRole("button", { name: "Saving…" })).toBeDisabled();
  await expect(page.getByLabel("Date", { exact: true })).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Cancel", exact: true }),
  ).not.toBeVisible();
  releasePatch();
  await expect(page.getByRole("alert")).toContainText(
    "Your water change was not confirmed as saved",
  );
  await expect(page.getByRole("alert")).not.toContainText("logged twice");
  await expect(page.getByRole("alert")).toBeFocused();
  await expect(page.getByLabel("Date", { exact: true })).toHaveValue(
    "2026-10-01",
  );
  await page.getByRole("link", { name: "check the log" }).click();
  await expect(log).toContainText("1 Oct 2026");
  await expect(page.locator("dl").first()).toContainText("1 Oct 2026");
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^Lost correction Tank/ }),
  ).toContainText("Last water change: 1 Oct 2026");
  expect(patches).toBe(1);
  await page.getByRole("link", { name: /^Lost correction Tank/ }).click();
  await page.unroute(`**/api/v1/tanks/${tankId}/water-changes/${entry._id}`);
  let deletes = 0;
  let releaseDelete!: () => void;
  const pendingDelete = new Promise<void>((resolve) => {
    releaseDelete = resolve;
  });
  await page.route(
    `**/api/v1/tanks/${tankId}/water-changes/${entry._id}`,
    async (route) => {
      if (route.request().method() !== "DELETE") return route.fallback();
      deletes++;
      await pendingDelete;
      const committed = await route.fetch();
      expect(committed.status()).toBe(204);
      await route.abort("failed");
    },
  );
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(
    dialog.getByRole("button", { name: "Deleting…" }),
  ).toBeDisabled();
  await expect(
    dialog.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeDisabled();
  // Browsers let a repeated Escape close a modal whatever the page says.
  for (let i = 0; i < 3; i++) await page.keyboard.press("Escape");
  await expect(dialog).toBeVisible();
  releaseDelete();
  await expect(dialog.getByRole("alert")).toContainText(
    "Deletion was not confirmed",
  );
  await expect(dialog.getByRole("alert")).toBeFocused();
  await dialog.getByRole("button", { name: "Check the log" }).click();
  await expect(page.getByText("No water changes yet.")).toBeVisible();
  await expect(page.locator("dl").first()).toContainText(
    "Last water changeNone yet",
  );
  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  await expect(
    page.getByRole("link", { name: /^Lost correction Tank/ }),
  ).toContainText("No water changes yet.");
  expect(deletes).toBe(1);
});

test("direct edit loading, retry, state isolation and entries removed elsewhere", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Direct correction Tank", 40);
  const entries = await page.evaluate(async (tankId) => {
    const entries = [];
    for (const percent of [20, 30]) {
      const response = await fetch(`/api/v1/tanks/${tankId}/water-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at: "2026-11-02", percent }),
      });
      entries.push(await response.json());
    }
    return entries;
  }, tankId);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(`**/api/v1/tanks/${tankId}/water-changes`, async (route) => {
    await gate;
    await route.abort();
  });
  await page.goto(`/tanks/${tankId}/water-change?id=${entries[0]._id}`);
  await expect(page.getByRole("status")).toHaveText("Loading water changes…");
  await expect(
    page.getByText("This water change is no longer available."),
  ).not.toBeVisible();
  release();
  await expect(
    page.getByText(
      "We couldn’t load the water changes. Please try again when connected.",
    ),
  ).toBeVisible();
  await page.unroute(`**/api/v1/tanks/${tankId}/water-changes`);
  await page.getByRole("button", { name: "Try again" }).click();
  const percent = page.getByLabel("Percentage replaced (%)");
  await expect(percent).toHaveValue("20");
  await percent.fill("99");
  await page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, `/tanks/${tankId}/water-change?id=${entries[1]._id}`);
  await expect(percent).toHaveValue("30");
  await page.evaluate(
    async ({ tankId, id }) => {
      await fetch(`/api/v1/tanks/${tankId}/water-changes/${id}`, {
        method: "DELETE",
      });
    },
    { tankId, id: entries[1]._id },
  );
  await percent.fill("45");
  await page.getByRole("button", { name: "Save water change" }).click();
  await expect(
    page.getByText("This water change is no longer available."),
  ).toBeVisible();
  await page.getByRole("link", { name: "Back to Tank" }).click();
  const log = page.getByRole("list", { name: "Water change log" });
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await page.evaluate(
    async ({ tankId, id }) => {
      await fetch(`/api/v1/tanks/${tankId}/water-changes/${id}`, {
        method: "DELETE",
      });
    },
    { tankId, id: entries[0]._id },
  );
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "This water change is no longer available.",
  );
  await expect(page.getByText("No water changes yet.")).toBeVisible();
});

test("logging against a Tank removed elsewhere does not blame a WaterChange", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Removed correction Tank", 40);
  await page.goto(`/tanks/${tankId}/water-change`);
  await page.getByLabel("Percentage replaced (%)").fill("20");
  await page.evaluate(async (tankId) => {
    await fetch(`/api/v1/tanks/${tankId}`, { method: "DELETE" });
  }, tankId);
  await page.getByRole("button", { name: "Save water change" }).click();
  await expect(page.getByRole("alert")).toContainText(
    "Your water change was not confirmed as saved",
  );
});

import { expect, test, type Page } from "@playwright/test";
import { api, createTank, openInApp, openMore, signIn, fits } from "./helpers";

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
  await expect(percent).toBeFocused();
  await percent.fill("30");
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
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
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
  const entries = page.getByRole("list", { name: "History" });
  await expect(entries.getByRole("listitem")).toHaveText([
    /10% replaced.*2 Nov 2026/,
    /30% replaced.*2 Nov 2026/,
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
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () => (window as unknown as { leaked: string[] }).leaked,
    ),
  ).toEqual([]);

  // Each dashboard card has its own summary and logging link.
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(page.getByRole("link", { name: /^Pond Tank/ })).toContainText(
    "Last water change2 Nov 2026",
  );
  await expect(page.getByRole("link", { name: /^Shrimp Tank/ })).toContainText(
    "Last water changeNone yet",
  );
  await page
    .getByRole("link", { name: "Log water change for Shrimp Tank" })
    .click();
  await expect(page).toHaveURL(new RegExp(`${shrimpPath}/water-change$`));
  await expect(page.getByText("Shrimp Tank", { exact: true })).toBeVisible();
  await expect(percent).toHaveValue("");
  expect(await fits(page)).toBe(true);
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
  const log = page.getByRole("list", { name: "History" });
  await openMore(page);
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
  await openMore(page);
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
    /20% replaced.*2 Nov 2026/,
    /45% replaced.*1 Oct 2026/,
  ]);
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("Last water change2 Nov 2026");
  await page.getByRole("link", { name: /^Correction Tank/ }).click();
  await openMore(page);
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
  await openMore(page);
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
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("Last water change1 Oct 2026");
  await page.getByRole("link", { name: /^Correction Tank/ }).click();
  await openMore(page);
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  await dialog
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await expect(page.locator("dl").first()).toContainText(
    "Last water changeNone yet",
  );
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^Correction Tank/ }),
  ).toContainText("Last water changeNone yet");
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
  const log = page.getByRole("list", { name: "History" });
  await expect(log).toContainText("30% replaced");
  await openMore(page);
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
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^Lost correction Tank/ }),
  ).toContainText("Last water change1 Oct 2026");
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
  await openMore(page);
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
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  await expect(page.locator("dl").first()).toContainText(
    "Last water changeNone yet",
  );
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(
    page.getByRole("link", { name: /^Lost correction Tank/ }),
  ).toContainText("Last water changeNone yet");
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
  await openInApp(page, `/tanks/${tankId}/water-change?id=${entries[1]._id}`);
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
  const log = page.getByRole("list", { name: "History" });
  await expect(log.getByRole("listitem")).toHaveCount(1);
  await page.evaluate(
    async ({ tankId, id }) => {
      await fetch(`/api/v1/tanks/${tankId}/water-changes/${id}`, {
        method: "DELETE",
      });
    },
    { tankId, id: entries[0]._id },
  );
  await openMore(page);
  await log.getByRole("button", { name: /^Delete water change/ }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water change", exact: true })
    .click();
  await expect(page.getByRole("status")).toContainText(
    "This water change is no longer available.",
  );
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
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
  // The open form gives way: nothing typed into it can be saved any more.
  await expect(
    page.getByRole("heading", { name: "Tank not found" }),
  ).toBeVisible();
  await expect(page.getByLabel("Percentage replaced (%)")).toHaveCount(0);
});

/** Create a WaterChange through the real API and return its id. */
function createChange(page: Page, tankId: string, percent: number) {
  return page.evaluate(
    async ({ tankId, percent }) => {
      const response = await fetch(`/api/v1/tanks/${tankId}/water-changes`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ at: "2026-11-02", percent }),
      });
      return (await response.json())._id as string;
    },
    { tankId, percent },
  );
}

test("after an unconfirmed edit, a field set back to its first value is still saved", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Reverted correction Tank", 40);
  const id = await createChange(page, tankId, 30);
  await page.goto(`/tanks/${tankId}/water-change?id=${id}`);
  const date = page.getByLabel("Date", { exact: true });
  const save = page.getByRole("button", { name: "Save water change" });
  // A rejected edit wrote nothing, so the first values are still the saved ones.
  await date.fill("2999-01-01");
  await save.click();
  await expect(date).toHaveAccessibleDescription(
    "Date cannot be in the future",
  );
  await date.fill("2026-11-02");
  await expect(save).toBeDisabled();

  const entryUrl = `**/api/v1/tanks/${tankId}/water-changes/${id}`;
  await page.route(entryUrl, async (route) => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort("failed");
  });
  await date.fill("2026-10-01");
  await save.click();
  await expect(page.getByRole("alert")).toContainText("not confirmed as saved");
  await page.unroute(entryUrl);
  await date.fill("2026-11-02");
  await page.getByLabel("Percentage replaced (%)").fill("45");
  const patch = page.waitForRequest((r) => r.method() === "PATCH");
  await save.click();
  expect((await patch).postDataJSON()).toEqual({
    at: "2026-11-02",
    percent: 45,
    note: "",
  });
  await expect(page.getByText("Water change saved.")).toBeVisible();
  await expect(page.getByRole("list", { name: "History" })).toHaveText(
    /45% replaced.*2 Nov 2026/,
  );
});

test("an edit link waits for a fresh log, whatever the cached one says", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Cached correction Tank", 40);
  await page.goto(`/tanks/${tankId}`);
  await expect(
    page.getByText("No water changes or water tests yet."),
  ).toBeVisible();
  const id = await createChange(page, tankId, 20);
  const logUrl = `**/api/v1/tanks/${tankId}/water-changes`;
  const holdLog = async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(logUrl, async (route) => {
      await gate;
      await route.continue();
    });
    return release;
  };
  const editPath = `/tanks/${tankId}/water-change?id=${id}`;
  const percent = page.getByLabel("Percentage replaced (%)");

  // The cached log lacks the entry: wait for the refetch, don't call it gone.
  let release = await holdLog();
  await openInApp(page, editPath);
  await expect(page.getByRole("status")).toHaveText("Loading water changes…");
  release();
  await expect(percent).toHaveValue("20");
  await page.unroute(logUrl);

  // The cached log has old values: wait, then prefill the current ones.
  await openInApp(page, `/tanks/${tankId}`);
  await expect(page.getByText("20% replaced")).toBeVisible();
  await page.evaluate(
    async ({ tankId, id }) => {
      await fetch(`/api/v1/tanks/${tankId}/water-changes/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ percent: 25 }),
      });
    },
    { tankId, id },
  );
  release = await holdLog();
  await openInApp(page, editPath);
  await expect(page.getByRole("status")).toHaveText("Loading water changes…");
  await expect(percent).not.toBeVisible();
  release();
  await expect(percent).toHaveValue("25");
});

test("reopening an edit after a lost save and failed refresh never prefills old values", async ({
  page,
  context,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Unrefreshed correction Tank", 40);
  const id = await createChange(page, tankId, 30);
  await page.goto(`/tanks/${tankId}`);
  const log = page.getByRole("list", { name: "History" });
  const edit = log.getByRole("link", { name: /^Edit water change/ });
  await openMore(page);
  await edit.click();
  const date = page.getByLabel("Date", { exact: true });
  const percent = page.getByLabel("Percentage replaced (%)");
  const save = page.getByRole("button", { name: "Save water change" });
  await date.fill("2026-10-01");
  const logUrl = `**/api/v1/tanks/${tankId}/water-changes`;
  const entryUrl = `${logUrl}/${id}`;
  await page.route(logUrl, (route) => route.abort("failed"));
  await page.route(entryUrl, async (route) => {
    expect((await route.fetch()).status()).toBe(200);
    await route.abort("failed");
  });
  const failedRefresh = page.waitForEvent("requestfailed", (request) =>
    request.url().endsWith("/water-changes"),
  );
  await save.click();
  await failedRefresh;
  // The open form outlives its log's failed refetch, and going offline.
  await expect(page.getByRole("alert")).toContainText("not confirmed as saved");
  await expect(date).toHaveValue("2026-10-01");
  await context.setOffline(true);
  await expect(save).toBeDisabled();
  await expect(date).toHaveValue("2026-10-01");
  await context.setOffline(false);
  await expect(save).toBeEnabled();
  await page.unroute(entryUrl);

  await page.getByRole("link", { name: "check the log" }).click();
  await expect(log).toContainText("2 Nov 2026");
  await openMore(page);
  await edit.click();
  await expect(
    page.getByText("We couldn’t load the water changes."),
  ).toBeVisible();
  await expect(date).not.toBeVisible();
  await page.unroute(logUrl);
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(date).toHaveValue("2026-10-01");
  await percent.fill("45");
  const patch = page.waitForRequest((r) => r.method() === "PATCH");
  await save.click();
  expect((await patch).postDataJSON()).toEqual({ percent: 45 });
  await expect(page.getByText("Water change saved.")).toBeVisible();
  await expect(log).toHaveText(/45% replaced.*1 Oct 2026/);
});

test("a double-click sends one write, and a failed delete can be retried", async ({
  page,
}) => {
  await signIn(page);
  const tankId = await createTank(page, "Double-click Tank", 40);
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.method() !== "GET") writes.push(request.method());
  });
  const percent = page.getByLabel("Percentage replaced (%)");
  const save = page.getByRole("button", { name: "Save water change" });
  const saved = page.getByText("Water change saved.");
  await page.goto(`/tanks/${tankId}/water-change`);
  await percent.fill("20");
  await save.dblclick();
  await expect(saved).toBeVisible();
  expect(writes).toEqual(["POST"]);

  await openMore(page);
  await page.getByRole("link", { name: /^Edit water change/ }).click();
  await percent.fill("30");
  await save.dblclick();
  await expect(saved).toBeVisible();
  expect(writes).toEqual(["POST", "PATCH"]);

  await page.reload();
  const entryUrl = `**/api/v1/tanks/${tankId}/water-changes/*`;
  await page.route(entryUrl, (route) => route.abort("failed"));
  await openMore(page);
  await page.getByRole("button", { name: /^Delete water change/ }).click();
  const confirm = page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete water change", exact: true });
  await confirm.dblclick();
  await expect(page.getByRole("dialog").getByRole("alert")).toBeVisible();
  expect(writes).toEqual(["POST", "PATCH", "DELETE"]);
  await page.unroute(entryUrl);
  await confirm.dblclick();
  await expect(page.getByText("Water change deleted.")).toBeVisible();
  expect(writes).toEqual(["POST", "PATCH", "DELETE", "DELETE"]);
});

test("the tank drains to the percentage, which quick picks fill", async ({
  page,
}) => {
  await signIn(page);
  await api(page, "me", "PATCH", { volumeUnit: "L" });
  const id = await createTank(page, "Draining Tank", 125);
  await page.goto(`/tanks/${id}/water-change`);
  const percent = page.getByLabel("Percentage replaced (%)");
  const pick = (name: string) => page.getByRole("button", { name });
  const pressed = page.getByRole("button", { pressed: true });
  const drained = page.locator("[data-drained]");
  /** How much of the picture is covered, from its top. */
  const covered = () =>
    drained.evaluate((cover) => {
      const own = cover.getBoundingClientRect();
      const picture = cover.parentElement!.getBoundingClientRect();
      return own.top === picture.top
        ? Math.round((own.height / picture.height) * 100)
        : "not from the top";
    });

  await expect(percent).toHaveValue("");
  await expect(drained).toHaveCount(0);
  await expect(page.getByText(/ out$/)).toHaveCount(0);
  await expect(pressed).toHaveCount(0);

  for (const [name, amount] of [
    ["10%", "13 L out"],
    ["20%", "25 L out"],
    ["30%", "38 L out"],
    ["50%", "63 L out"],
  ]) {
    await pick(name).click();
    await expect(percent).toHaveValue(name.slice(0, -1));
    await expect(pressed).toHaveText([name]);
    await expect(page.getByText(amount, { exact: true })).toBeVisible();
    expect(await covered()).toBe(parseInt(name));
  }

  // Any other percentage can still be typed, and a typed match is marked.
  await percent.fill("45");
  await expect(pressed).toHaveCount(0);
  await expect(page.getByText("56 L out", { exact: true })).toBeVisible();
  expect(await covered()).toBe(45);
  await percent.fill("20");
  await expect(pressed).toHaveText(["20%"]);

  for (const value of ["101", "2.5", "0", ""]) {
    await percent.fill(value);
    await expect(drained).toHaveCount(0);
    await expect(page.getByText(/ out$/)).toHaveCount(0);
    await expect(pressed).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Save water change" }).click();
  await expect(percent).toHaveAccessibleDescription(
    "Enter a whole number from 1 to 100.",
  );
  expect(await fits(page)).toBe(true);

  // A pick saves like a typed value, and an edit opens with it marked.
  await pick("30%").click();
  await page.getByRole("button", { name: "Save water change" }).click();
  await expect(page.getByText("Water change saved.")).toBeVisible();
  await openMore(page);
  await page.getByRole("link", { name: /^Edit/ }).last().click();
  await expect(percent).toHaveValue("30");
  await expect(pressed).toHaveText(["30%"]);
  expect(await covered()).toBe(30);
});

import { expect, test, type Page } from "@playwright/test";
import {
  api,
  createTank,
  email,
  hold,
  openInApp,
  password,
  signIn,
  fits,
} from "./helpers";

const s3 = "http://127.0.0.1:4180/**";

test.afterEach(async ({ page, context }) => {
  await context.setOffline(false);
  await page.unrouteAll({ behavior: "ignoreErrors" });
});

/** A picture whose left half is one colour and right half another. */
async function picture(
  page: Page,
  type: string,
  [width, height]: [number, number],
  [left, right]: [string, string],
) {
  const base64 = await page.evaluate(
    ({ type, width, height, left, right }) => {
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d")!;
      context.fillStyle = left;
      context.fillRect(0, 0, width / 2, height);
      context.fillStyle = right;
      context.fillRect(width / 2, 0, width / 2, height);
      return canvas.toDataURL(type).split(",")[1];
    },
    { type, width, height, left, right },
  );
  return {
    name: "picture",
    mimeType: type,
    buffer: Buffer.from(base64, "base64"),
  };
}

/** Mark a JPEG as shot on a phone held upright: shown a quarter turn clockwise. */
function rotated(jpeg: Buffer) {
  const exif = Buffer.from(
    "ffe10022457869660000" + // APP1, 34 bytes, "Exif"
      "4d4d002a00000008" + // big-endian TIFF, first directory at 8
      "0001" + // one entry:
      "0112000300000001" + // Orientation, one short
      "00060000" + // 6
      "00000000", // no more directories
    "hex",
  );
  return Buffer.concat([jpeg.subarray(0, 2), exif, jpeg.subarray(2)]);
}

/** What S3 holds as the Tank's Photo: its size and the colour near each end. */
async function stored(page: Page, id: string) {
  const { photoUrl } = await api(page, `tanks/${id}`);
  const response = await page.request.get(photoUrl);
  expect(response.status()).toBe(200);
  const bytes = await response.body();
  expect(bytes.subarray(0, 3).toString("hex")).toBe("ffd8ff"); // JPEG
  return page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/jpeg;base64,${base64}`;
    await image.decode();
    const { naturalWidth: width, naturalHeight: height } = image;
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d")!;
    context.drawImage(image, 0, 0);
    const colour = (x: number, y: number) =>
      [...context.getImageData(x, y, 1, 1).data]
        .slice(0, 3)
        .map((channel) => (channel > 127 ? 1 : 0))
        .join("");
    return {
      width,
      height,
      start: colour(5, 5),
      end: colour(width - 5, height - 5),
    };
  }, bytes.toString("base64"));
}

const controls = (page: Page) => ({
  add: page.getByRole("button", { name: "Add Photo" }),
  replace: page.getByRole("button", { name: "Replace Photo" }),
  remove: page.getByRole("button", { name: "Delete Photo" }),
  retry: page.getByRole("button", { name: "Try again" }),
  input: page.locator("input[type=file]"),
  options: page.getByRole("button", { name: "Photo options" }),
  image: page.getByRole("img", { name: /^Photo of / }),
  saved: page.getByText("Photo saved."),
  alert: page.getByRole("alert"),
});

/** Reveal Replace Photo and Delete Photo; they close with each visit. */
const openOptions = async (page: Page) => {
  const { options, replace, remove } = controls(page);
  await expect(options).toHaveAttribute("aria-expanded", "false");
  await expect(replace).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  await options.click();
  await expect(options).toHaveAttribute("aria-expanded", "true");
};

/** Photo requests, as `POST`, `S3 PUT`, `PUT` and `DELETE`. */
const writesOf = (page: Page) => {
  const writes: string[] = [];
  page.on("request", (request) => {
    if (["GET", "OPTIONS"].includes(request.method())) return;
    const toS3 = request.url().startsWith("http://127.0.0.1:4180/");
    writes.push(`${toS3 ? "S3 " : ""}${request.method()}`);
  });
  return writes;
};

const loaded = (page: Page) =>
  expect
    .poll(() =>
      controls(page).image.evaluate(
        (image: HTMLImageElement) => image.complete && image.naturalWidth > 0,
      ),
    )
    .toBe(true);

const unreadable = {
  name: "picture.heic",
  mimeType: "image/heic",
  buffer: Buffer.from("not a picture"),
};

test("a Photo is re-encoded upright, shown, replaced and deleted", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Photo Tank", 100);
  const wide = await picture(page, "image/jpeg", [2400, 1200], ["red", "blue"]);
  const clear = await picture(
    page,
    "image/png",
    [400, 300],
    ["transparent", "lime"],
  );
  await page.goto(`/tanks/${id}`);
  const { add, options, replace, remove, input, image, saved } = controls(page);
  await expect(add).toBeVisible();
  await expect(options).toHaveCount(0);
  await expect(image).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  await expect(input).toHaveAttribute("accept", "image/*");
  expect(await input.getAttribute("capture")).toBeNull();

  const writes = writesOf(page);
  const upload = page.waitForRequest((r) => r.url().includes(":4180/"));
  const chooser = page.waitForEvent("filechooser");
  await add.click();
  await (
    await chooser
  ).setFiles({
    ...wide,
    buffer: rotated(wide.buffer),
  });
  const headers = await (await upload).allHeaders();
  expect(headers["content-type"]).toBe("image/jpeg");
  expect(headers.cookie).toBeUndefined();
  await expect(saved).toBeFocused();
  expect(writes).toEqual(["POST", "S3 PUT", "PUT"]);
  await expect(image).toHaveAccessibleName("Photo of Photo Tank");
  await loaded(page);
  // Stored on its side, shown upright: the left half is now the top.
  expect(await stored(page, id)).toEqual({
    width: 800,
    height: 1600,
    start: "100",
    end: "001",
  });
  expect(await fits(page)).toBe(true);
  await page.reload();
  await loaded(page);

  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  const card = page.getByRole("link", { name: /Photo Tank 100 L/ });
  await expect(
    card.getByRole("img", { name: "Photo of Photo Tank" }),
  ).toBeVisible();
  expect(await fits(page)).toBe(true);
  await card.click();

  // The old Photo stays until the new one is confirmed.
  const first = await stored(page, id);
  const release = await hold(page, "**/photo", "PUT", (route) =>
    route.continue(),
  );
  await openOptions(page);
  const chooseAgain = page.waitForEvent("filechooser");
  await replace.click();
  await (await chooseAgain).setFiles(clear);
  await expect(page.getByText("Saving your Photo…")).toBeVisible();
  await expect(replace).toBeDisabled();
  await expect(remove).toBeDisabled();
  await loaded(page);
  expect(await stored(page, id)).toEqual(first);
  const old = (await api(page, `tanks/${id}`)).photoUrl;
  release();
  await expect(saved).toBeFocused();
  // Not enlarged, and what was transparent is white.
  expect(await stored(page, id)).toEqual({
    width: 400,
    height: 300,
    start: "111",
    end: "010",
  });
  expect((await page.request.get(old)).status()).toBe(403);
  await page.unrouteAll();

  writes.length = 0;
  await remove.click();
  const dialog = page.getByRole("dialog", { name: "Delete Photo?" });
  await expect(dialog).toContainText("Photo of Photo Tank");
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(remove).toBeFocused();
  expect(writes).toEqual([]);
  await remove.click();
  await dialog.getByRole("button", { name: "Delete Photo" }).dblclick();
  await expect(page.getByText("Photo deleted.")).toBeFocused();
  expect(writes).toEqual(["DELETE"]);
  await expect(image).toHaveCount(0);
  await expect(add).toBeVisible();
  await expect(options).toHaveCount(0);
  await expect(remove).toHaveCount(0);
  expect((await api(page, `tanks/${id}`)).photoUrl).toBeNull();
});

test("the banner crops the Photo and opens it whole", async ({ page }) => {
  await signIn(page);
  const id = await createTank(page, "Banner Tank", 100);
  const tall = await picture(page, "image/png", [400, 1600], ["red", "blue"]);
  await page.goto(`/tanks/${id}`);
  const { input, saved } = controls(page);
  await input.setInputFiles(tall);
  await expect(saved).toBeVisible();
  const view = page.getByRole("button", {
    name: "View Photo of Banner Tank",
    exact: true,
  });
  const banner = (await view.boundingBox())!;
  expect(banner.x).toBe(0);
  expect(banner.y).toBe(0);
  expect(banner.width).toBe(320);
  expect(banner.height).toBeLessThan(320);

  const dialog = page.getByRole("dialog", { name: "Photo of Banner Tank" });
  const close = dialog.getByRole("button", { name: "Close" });
  for (const leave of [
    () => close.click(),
    () => page.keyboard.press("Escape"),
  ]) {
    // Clear of the links over the banner.
    await view.click({ position: { x: 160, y: 150 } });
    const whole = dialog.getByRole("img");
    await expect(whole).toBeInViewport({ ratio: 1 });
    const { width, height } = (await whole.boundingBox())!;
    expect(height / width).toBeCloseTo(4, 1);
    await expect(close).toBeInViewport({ ratio: 1 });
    await expect(close).toBeFocused();
    expect(await fits(page)).toBe(true);
    await leave();
    await expect(dialog).toHaveCount(0);
    await expect(view).toBeFocused();
  }

  // Logging a water change drains the same Photo.
  await page.goto(`/tanks/${id}/water-change`);
  await loaded(page);
  await expect(controls(page).image).toHaveAccessibleName(
    "Photo of Banner Tank",
  );
});

test("a Photo that fails while open closes its dialog, and keeps the focus", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Broken Photo Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { input, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  const release = await hold(page, s3, "GET", (route) => route.abort("failed"));
  await page.goto(`/tanks/${id}`, { waitUntil: "commit" });
  await page
    .getByRole("button", { name: "View Photo of Broken Photo Tank" })
    .click({ position: { x: 160, y: 150 } });
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  release();
  await expect(dialog).toHaveCount(0);
  await expect(page.getByText("The Photo couldn’t be loaded.")).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Photo options" }),
  ).toBeFocused();
});

test("a failure at any step keeps the current Photo and can be retried", async ({
  page,
  context,
}) => {
  await signIn(page);
  const id = await createTank(page, "Retry Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  const blue = await picture(page, "image/png", [60, 20], ["blue", "blue"]);
  await page.goto(`/tanks/${id}`);
  const { replace, remove, retry, input, saved, alert } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();
  const kept = await stored(page, id);
  await openOptions(page);
  const writes = writesOf(page);

  await input.setInputFiles(unreadable);
  await expect(alert).toContainText("can’t be opened as a picture");
  await expect(alert).toBeFocused();
  await expect(retry).toHaveCount(0);
  expect(writes).toEqual([]);

  // No link.
  await page.route("**/photo", (route) => route.fulfill({ status: 500 }));
  await input.setInputFiles(blue);
  await expect(alert).toHaveText("Your Photo was not saved. Please try again.");
  await expect(alert).toBeFocused();
  expect(writes).toEqual(["POST"]);
  await page.unrouteAll();

  // No upload.
  writes.length = 0;
  await page.route(s3, (route) =>
    route.request().method() === "PUT"
      ? route.abort("failed")
      : route.fallback(),
  );
  await retry.click();
  await expect(alert).toBeFocused();
  await expect(alert).toHaveText("Your Photo was not saved. Please try again.");
  expect(writes).toEqual(["POST", "S3 PUT"]);
  await page.unrouteAll();

  // The upload is refused at confirm.
  writes.length = 0;
  await page.route("**/photo", (route) =>
    route.request().method() === "PUT"
      ? route.fulfill({
          status: 422,
          json: { message: "The upload did not arrive" },
        })
      : route.fallback(),
  );
  await retry.click();
  await expect(alert).toBeFocused();
  await expect(alert).toHaveText("Your Photo was not saved. Please try again.");
  expect(writes).toEqual(["POST", "S3 PUT", "PUT"]);
  await page.unrouteAll();
  expect(await stored(page, id)).toEqual(kept);

  await context.setOffline(true);
  for (const button of [replace, remove, retry])
    await expect(button).toBeDisabled();
  await context.setOffline(false);

  // A double tap uploads once, afresh. The confirmation is saved but its reply is lost.
  writes.length = 0;
  const keys: string[] = [];
  await page.route("**/photo", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    keys.push(route.request().postDataJSON().key);
    await route.fetch();
    await route.abort("failed");
  });
  await retry.dblclick();
  await expect(alert).toContainText("not confirmed as saved");
  await expect(alert).toBeFocused();
  expect(writes).toEqual(["POST", "S3 PUT", "PUT"]);
  await page.unrouteAll();
  const replaced = await stored(page, id);
  expect(replaced.width).toBe(60);

  // Trying again confirms the same upload.
  writes.length = 0;
  const confirm = page.waitForRequest((r) => r.method() === "PUT");
  await retry.dblclick();
  expect([(await confirm).postDataJSON().key]).toEqual(keys);
  await expect(saved).toBeFocused();
  expect(writes).toEqual(["PUT"]);
  expect(await stored(page, id)).toEqual(replaced);
});

test("an upload outlives leaving its Tank: step, guard, failure and retry", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Slow Tank", 100);
  const other = await createTank(page, "Other Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  const blue = await picture(page, "image/png", [60, 20], ["blue", "blue"]);
  const { add, replace, retry, input, saved, alert } = controls(page);
  const heading = (name: string) => page.getByRole("heading", { name });
  const visit = async (tankId: string, name: string) => {
    await openInApp(page, `/tanks/${tankId}`);
    await expect(heading(name)).toBeVisible();
  };
  await page.goto(`/tanks/${id}`);
  await expect(add).toBeVisible();
  const writes = writesOf(page);

  let release = await hold(page, s3, "PUT", (route) => route.abort("failed"));
  await input.setInputFiles(red);
  const uploading = page.getByText("Uploading your Photo…");
  await expect(uploading).toBeVisible();
  await expect.poll(() => writes).toEqual(["POST", "S3 PUT"]);

  // Another Tank is not affected.
  await visit(other, "Other Tank");
  await expect(add).toBeEnabled();
  await expect(uploading).toHaveCount(0);

  // Back while it is held: still shown, and no second upload can start.
  await visit(id, "Slow Tank");
  await expect(uploading).toBeVisible();
  await expect(add).toBeDisabled();
  await input.setInputFiles(blue);
  await page.waitForTimeout(300); // long enough for a second upload to start
  expect(writes).toEqual(["POST", "S3 PUT"]);
  release();
  await expect(alert).toHaveText("Your Photo was not saved. Please try again.");
  await expect(alert).toBeFocused();
  await page.unrouteAll();

  // The confirm is recorded, but its reply is lost while the keeper is away.
  writes.length = 0;
  const keys: string[] = [];
  release = await hold(page, "**/photo", "PUT", async (route) => {
    keys.push(route.request().postDataJSON().key);
    await route.fetch();
    await route.abort("failed");
  });
  await retry.click();
  await expect(page.getByText("Saving your Photo…")).toBeVisible();
  await visit(other, "Other Tank");
  const lost = page.waitForEvent("requestfailed");
  release();
  await lost;
  await expect(alert).toHaveCount(0);
  await page.unrouteAll();
  await visit(id, "Slow Tank");
  await expect(alert).toContainText("not confirmed as saved");
  expect(writes).toEqual(["POST", "S3 PUT", "PUT"]);

  writes.length = 0;
  const confirm = page.waitForRequest((r) => r.method() === "PUT");
  await retry.click();
  expect([(await confirm).postDataJSON().key]).toEqual(keys);
  await expect(saved).toBeFocused();
  expect(writes).toEqual(["PUT"]);
  expect((await stored(page, id)).width).toBe(40);

  // An outcome already seen is not repeated.
  await visit(other, "Other Tank");
  await visit(id, "Slow Tank");
  await openOptions(page);
  await expect(replace).toBeEnabled();
  await expect(saved).toHaveCount(0);
});

test("signing out drops an upload before it is confirmed", async ({ page }) => {
  await signIn(page);
  const id = await createTank(page, "Signed Out Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { add, input, alert } = controls(page);
  await expect(add).toBeVisible();
  const release = await hold(page, s3, "PUT", (route) => route.continue());
  await input.setInputFiles(red);
  const uploading = page.getByText("Uploading your Photo…");
  await expect(uploading).toBeVisible();

  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await page.getByRole("link", { name: "Settings", exact: true }).click();
  await page.getByRole("button", { name: "Sign out", exact: true }).click();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
  await openInApp(page, `/tanks/${id}`);
  await expect(add).toBeEnabled();
  await expect(uploading).toHaveCount(0);

  const writes = writesOf(page);
  const uploaded = page.waitForResponse(
    (r) => r.url().includes(":4180/") && r.request().method() === "PUT",
  );
  release();
  await uploaded;
  await page.waitForTimeout(300); // long enough for a confirm to follow
  expect(writes).toEqual([]);
  await expect(add).toBeEnabled();
  await expect(alert).toHaveCount(0);
});

test("an unreadable file keeps the retry of an upload whose confirm timed out", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Timeout Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { retry, input, saved, alert } = controls(page);
  const writes = writesOf(page);
  // As CloudFront answers when the API is slow: recorded, but a 504.
  const keys: string[] = [];
  await page.route("**/photo", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    keys.push(route.request().postDataJSON().key);
    await route.fetch();
    await route.fulfill({ status: 504, body: "Gateway Timeout" });
  });
  await input.setInputFiles(red);
  await expect(alert).toContainText("not confirmed as saved");
  await page.unrouteAll();

  writes.length = 0;
  await input.setInputFiles(unreadable);
  await expect(alert).toContainText("can’t be opened as a picture");
  await expect(alert).toContainText("not confirmed as saved");
  await expect(alert).toBeFocused();
  expect(writes).toEqual([]);

  const confirm = page.waitForRequest((r) => r.method() === "PUT");
  await retry.click();
  expect([(await confirm).postDataJSON().key]).toEqual(keys);
  await expect(saved).toBeFocused();
  expect(writes).toEqual(["PUT"]);
});

test("a saved Photo is shown even when the refresh after it fails", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Stale Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { add, replace, remove, input, saved } = controls(page);
  await expect(add).toBeVisible();
  await page.route(`**/api/v1/tanks/${id}`, (route) =>
    route.fulfill({ status: 500 }),
  );
  await input.setInputFiles(red);
  await expect(saved).toBeFocused();
  await loaded(page);
  await openOptions(page);
  await expect(replace).toBeEnabled();
  await expect(remove).toBeEnabled();
});

test("a deletion with a lost reply says so, and leaves the focus on Add", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Lost Photo Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { add, remove, input, image, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();
  await page.route("**/photo", async (route) => {
    await route.fetch();
    await route.abort("failed");
  });
  await openOptions(page);
  await remove.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete Photo" }).click();
  await expect(dialog.getByRole("alert")).toContainText("was not confirmed");
  await expect(image).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toBeFocused();
});

/**
 * The list with one Tank. Each failed Photo refetches the list, so the Photos of
 * earlier tests would add reads to a test that counts them.
 */
const only = (tanks: { _id: string; photoUrl: string | null }[], id: string) =>
  tanks.filter((tank) => tank._id === id);

test("a Photo that fails to load gives way to the drawn tank, after one refetch", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Broken Photo Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { replace, remove, input, image, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  // Every read is a new URL, as when they are signed at different times.
  let reads = 0;
  const count = (tank: { photoUrl: string | null }) =>
    tank.photoUrl
      ? { ...tank, photoUrl: `${tank.photoUrl}&read=${reads}` }
      : tank;
  await page.route(/\/api\/v1\/tanks(\/[0-9a-f]+)?$/, async (route) => {
    const reply = await (await route.fetch()).json();
    reads++;
    await route.fulfill({
      json: Array.isArray(reply) ? only(reply, id).map(count) : count(reply),
    });
  });
  // Which image requests get a picture; the rest fail.
  let works: (request: number) => boolean = () => false;
  let images = 0;
  await page.route(s3, (route) =>
    works(++images)
      ? route.fulfill({ contentType: "image/png", body: red.buffer })
      : route.fulfill({ status: 403 }),
  );

  await page.reload();
  await expect(page.getByText("The Photo couldn’t be loaded.")).toBeVisible();
  await expect.poll(() => images).toBe(2);
  await page.waitForTimeout(500); // long enough for a loop to show
  expect(reads).toBe(2);
  expect(images).toBe(2);
  await expect(image).toHaveCount(0);
  await expect(page.locator('svg[viewBox="0 0 400 230"]')).toBeVisible();
  await expect(page.getByRole("button", { name: /^View Photo/ })).toHaveCount(
    0,
  );
  await openOptions(page);
  await expect(replace).toBeEnabled();
  await expect(remove).toBeEnabled();
  expect(await fits(page)).toBe(true);

  reads = 0;
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Broken Photo Tank/ });
  await expect(card).toBeVisible();
  await expect.poll(() => reads).toBe(2);
  await page.waitForTimeout(500);
  expect(reads).toBe(2);
  await expect(card.getByRole("img")).toHaveCount(0);
  await expect(card.locator("svg")).toBeVisible(); // the drawn tank

  // An expired link: the first URL fails, the refetched one works.
  reads = 0;
  images = 0;
  works = (request) => request > 1;
  await page.goto(`/tanks/${id}`);
  await loaded(page);
  expect(reads).toBe(2);
});

test("a picture is tried again after the refetch even at the same URL", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Same URL Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { input, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  // Links signed within the same second are identical.
  const tank = await api(page, `tanks/${id}`);
  let reads = 0;
  await page.route(`**/api/v1/tanks/${id}`, (route) => {
    reads++;
    return route.fulfill({ json: tank });
  });
  let works: (request: number) => boolean = () => false;
  let images = 0;
  await page.route(s3, (route) =>
    works(++images)
      ? route.fulfill({ contentType: "image/png", body: red.buffer })
      : route.abort("failed"),
  );
  await page.reload();
  await expect(page.getByText("The Photo couldn’t be loaded.")).toBeVisible();
  await expect.poll(() => images).toBe(2);
  await page.waitForTimeout(500); // long enough for a loop to show
  expect(images).toBe(2);
  expect(reads).toBe(2);

  reads = 0;
  images = 0;
  works = (request) => request > 1;
  await page.reload();
  await expect.poll(() => images).toBe(2);
  await loaded(page);
  expect(reads).toBe(2);
});

test("a picture that failed offline is tried again on reconnecting", async ({
  page,
  context,
}) => {
  await signIn(page);
  const id = await createTank(page, "Reconnect Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { input, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  let reads = 0;
  await page.route("**/api/v1/tanks", async (route) => {
    const tanks = await (await route.fetch()).json();
    reads++;
    await route.fulfill({
      json: only(tanks, id).map((tank) =>
        tank.photoUrl
          ? { ...tank, photoUrl: `${tank.photoUrl}&read=${reads}` }
          : tank,
      ),
    });
  });
  let works = true;
  await page.route(s3, (route) => {
    if (route.request().method() !== "GET") return route.fallback();
    return works
      ? route.fulfill({ contentType: "image/png", body: red.buffer })
      : route.abort("failed");
  });
  await page.goto("/");
  const card = page.getByRole("link", { name: /Reconnect Tank 100 L/ });
  await expect(card.getByRole("img")).toBeVisible();
  // The list is refreshed behind Tank detail, so its new URL was never loaded.
  await card.click();
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();
  await expect.poll(() => reads).toBe(2);

  works = false;
  await context.setOffline(true);
  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  await expect(card).toBeVisible();
  await expect(card.getByRole("img")).toHaveCount(0);
  expect(reads).toBe(2);

  works = true;
  await context.setOffline(false);
  await expect(card.getByRole("img")).toBeVisible();
  expect(reads).toBe(3);

  // Failing online uses up the one refetch; reconnecting allows another.
  works = false;
  await page.reload();
  await expect.poll(() => reads).toBe(5);
  await page.waitForTimeout(500); // for the refetched copy to fail too
  await expect(card.getByRole("img")).toHaveCount(0);
  await context.setOffline(true);
  await expect(page.getByText(/You’re offline/)).toBeVisible();
  works = true;
  await context.setOffline(false);
  await expect(card.getByRole("img")).toBeVisible();
  expect(reads).toBe(6);
});

test("a failed refetch for a picture keeps the loaded list", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Weak Signal Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { input, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  let reads = 0;
  await page.route("**/api/v1/tanks", async (route) => {
    if (++reads > 1) return route.fulfill({ status: 500 });
    const tanks = await (await route.fetch()).json();
    await route.fulfill({ json: only(tanks, id) });
  });
  await page.route(s3, (route) => route.abort("failed"));
  await page.goto("/");
  const card = page.getByRole("link", { name: /Weak Signal Tank 100 L/ });
  await expect.poll(() => reads).toBe(2);
  await page.waitForTimeout(500); // for the failure to reach the screen
  await expect(card).toBeVisible();
  await expect(page.getByText("We couldn’t load your Tanks")).toHaveCount(0);
});

test("a Photo deletion that finishes late leaves a newer upload alone", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Late Delete Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  const blue = await picture(page, "image/png", [60, 20], ["blue", "blue"]);
  await page.goto(`/tanks/${id}`);
  const { add, remove, input, saved } = controls(page);
  await input.setInputFiles(red);
  await expect(saved).toBeVisible();

  await page.getByRole("link", { name: "Back to Dashboard" }).click();
  const card = page.getByRole("link", { name: /Late Delete Tank 100 L/ });
  await card.click();
  const releaseDelete = await hold(page, "**/photo", "DELETE", (route) =>
    route.continue(),
  );
  const releaseUpload = await hold(page, "**/photo", "POST", (route) =>
    route.continue(),
  );
  await openOptions(page);
  await remove.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Delete Photo" })
    .click();
  // Back leaves even a modal dialog behind.
  await page.goBack();
  await card.click();
  await input.setInputFiles(blue);
  const uploading = page.getByText("Uploading your Photo…");
  await expect(uploading).toBeVisible();

  releaseDelete();
  await expect(add).toBeVisible();
  await page.waitForTimeout(500); // for the deletion to finish with the screen
  await expect(uploading).toBeVisible();
  releaseUpload();
  await expect(saved).toBeVisible();
  expect((await stored(page, id)).width).toBe(60);
});

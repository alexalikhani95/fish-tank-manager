import { expect, test, type Page } from "@playwright/test";
import { api, createTank, signIn } from "./helpers";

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
  image: page.getByRole("img", { name: /^Photo of / }),
  saved: page.getByText("Photo saved."),
  alert: page.getByRole("alert"),
});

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

const fitsPhone = async (page: Page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);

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
  const { add, replace, remove, input, image, saved } = controls(page);
  await expect(add).toBeVisible();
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
  await fitsPhone(page);
  await page.reload();
  await loaded(page);

  await page.getByRole("link", { name: "Dashboard", exact: true }).click();
  const card = page.getByRole("link", { name: /Photo Tank 100 L/ });
  await expect(
    card.getByRole("img", { name: "Photo of Photo Tank" }),
  ).toBeVisible();
  await fitsPhone(page);
  await card.click();

  // The old Photo stays until the new one is confirmed.
  const first = await stored(page, id);
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/photo", async (route) => {
    if (route.request().method() === "PUT") await gate;
    await route.continue();
  });
  await input.setInputFiles(clear);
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
  await expect(remove).toHaveCount(0);
  expect((await api(page, `tanks/${id}`)).photoUrl).toBeNull();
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
  const writes = writesOf(page);

  await input.setInputFiles({
    name: "picture.heic",
    mimeType: "image/heic",
    buffer: Buffer.from("not a picture"),
  });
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
  await remove.click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: "Delete Photo" }).click();
  await expect(dialog.getByRole("alert")).toContainText("was not confirmed");
  await expect(image).toHaveCount(0);
  await dialog.getByRole("button", { name: "Cancel" }).click();
  await expect(add).toBeFocused();
});

test("a Photo that fails to load is left out, after one refetch", async ({
  page,
}) => {
  await signIn(page);
  const id = await createTank(page, "Broken Photo Tank", 100);
  const red = await picture(page, "image/png", [40, 20], ["red", "red"]);
  await page.goto(`/tanks/${id}`);
  const { replace, input, image, saved } = controls(page);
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
      json: Array.isArray(reply) ? reply.map(count) : count(reply),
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
  await expect(replace).toBeEnabled();
  await fitsPhone(page);

  reads = 0;
  await page.goto("/");
  const card = page.getByRole("link", { name: /^Broken Photo Tank/ });
  await expect(card).toBeVisible();
  await expect.poll(() => reads).toBe(2);
  await page.waitForTimeout(500);
  expect(reads).toBe(2);
  await expect(card.getByRole("img")).toHaveCount(0);

  // An expired link: the first URL fails, the refetched one works.
  reads = 0;
  images = 0;
  works = (request) => request > 1;
  await page.goto(`/tanks/${id}`);
  await loaded(page);
  expect(reads).toBe(2);
});

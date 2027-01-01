import { expect, type Page, type Route } from "@playwright/test";

// One User per browser suite: sign-up closes after the first (ADR-0010).
export const email = "browser@example.com";
export const password = "  exact browser password  ";

/**
 * Sign in through Chromium's own fetch, creating the User if this spec runs
 * first, so the browser holds the real Secure cookie. The empty-install signup
 * journey itself is proved in auth.spec.ts.
 */
export async function signIn(page: Page) {
  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  const status = await page.evaluate(
    async ({ email, password }) => {
      const post = (action: string) =>
        fetch(`/api/v1/auth/${action}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, password }),
        });
      const register = await post("register");
      return register.status === 403
        ? (await post("login")).status
        : register.status;
    },
    { email, password },
  );
  expect([200, 201]).toContain(status);
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Your Tanks" })).toBeVisible();
}

/** Create a Tank through the real API, in litres, and return its id. */
export async function createTank(page: Page, name: string, litres: number) {
  return page.evaluate(
    async ({ name, litres }) => {
      const response = await fetch("/api/v1/tanks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, volumeLitres: litres }),
      });
      if (response.status !== 201) throw new Error(`create ${response.status}`);
      return (await response.json())._id as string;
    },
    { name, litres },
  );
}

/** Follow a link inside the running app, keeping its cached logs. */
export function openInApp(page: Page, path: string) {
  return page.evaluate((path) => {
    history.pushState({}, "", path);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
}

/** Call the real API from the page and return the JSON reply. */
export function api(page: Page, path: string, method = "GET", body?: object) {
  return page.evaluate(
    async ({ path, method, body }) => {
      const response = await fetch(`/api/v1/${path}`, {
        method,
        headers: { "Content-Type": "application/json" },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) throw new Error(`${method} ${path} ${response.status}`);
      return response.status === 204 ? undefined : response.json();
    },
    { path, method, body },
  );
}

/** Open every History row's "More", which reveals its Edit and Delete. */
export async function openMore(page: Page) {
  const more = page.getByRole("button", { name: /^More for / });
  await expect(more.first()).toBeVisible();
  const closed = page.getByRole("button", {
    name: /^More for /,
    expanded: false,
  });
  while ((await closed.count()) > 0) await closed.first().click();
}

/** Nothing on the page overflows the screen sideways. */
export const fits = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);

/** Return to the app after its queries went stale, and wait for the refetch. */
export async function refocus(page: Page, path: string) {
  const refetched = page.waitForResponse((response) =>
    response.url().endsWith(path),
  );
  await page.clock.fastForward(31_000);
  await page.evaluate(() =>
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true })),
  );
  await (await refetched).finished();
}

/** Hold matching requests until released, then let `finish` answer them. */
export async function hold(
  page: Page,
  url: string,
  method: string,
  finish: (route: Route) => Promise<void>,
) {
  let release!: () => void;
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route(url, async (route) => {
    if (route.request().method() !== method) return route.fallback();
    await gate;
    await finish(route);
  });
  return release;
}

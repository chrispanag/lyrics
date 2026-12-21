import { expect, test } from "@playwright/test";

import { deferred } from "../src/test/deferred";

/*
 * The guest half needs only a running seeded stack. The signed-in half needs a
 * real Prelude application (the SDK cannot be stubbed) and skips without one.
 */

const hasPreludeCredentials = Boolean(
  process.env.NEXT_PUBLIC_PRELUDE_APP_ID &&
    process.env.E2E_USER_EMAIL &&
    process.env.E2E_USER_PASSWORD,
);

// Exercise the English interface. The catalog and locale specs start in Greek.
test.beforeEach(async ({ context, baseURL }) => {
  await context.addCookies([{ name: "songfolio-locale", value: "en", url: baseURL! }]);
});

test.describe("browsing as a guest", () => {
  test("shows progress while a catalog link loads a new document", async ({ page }) => {
    const [held, release] = deferred();
    await page.route("**/people", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/catalog");
    await page.waitForFunction(
      () => performance.getEntriesByName("songfolio-session-ready").length > 0,
    );
    // Watch the outgoing document before clicking. WebKit pauses animation frames
    // while a new document is in flight, so poll with a timer.
    try {
      await Promise.all([
        page.waitForFunction(
          () => {
            const bar = document.querySelector(".navigation-progress");
            return bar && getComputedStyle(bar).opacity === "1";
          },
          undefined,
          { polling: 50, timeout: 5000 },
        ),
        page.locator('a[href="/people"]').click({ noWaitAfter: true }),
      ]);
    } finally {
      release();
    }
    await page.waitForURL("/people");
    await expect(page.locator(".navigation-progress")).toHaveCount(0);
  });

  test("shows progress over the current page while navigation waits", async ({ page }) => {
    const [held, release] = deferred();
    await page.route("**/register?*", async (route) => {
      await held;
      await route.continue();
    });
    await page.goto("/login");
    await page.waitForFunction(
      () => performance.getEntriesByName("songfolio-session-ready").length > 0,
    );
    const link = page.getByRole("link", { name: "Create one" });
    const progress = page.getByRole("progressbar", { name: "Loading", exact: true });
    await link.click();
    try {
      await expect(progress).toHaveCSS("opacity", "1");
      await expect(link).toBeVisible();
    } finally {
      release();
    }
    await expect(page).toHaveURL("/register");
    await expect(progress).toHaveCount(0);
  });

  test("only explicit Markdown requests switch the catalog and missing pages", async ({
    request,
  }) => {
    const headers = { Accept: "text/markdown" };
    const markdown = await request.get("/", { headers });
    expect(markdown.headers()["content-type"]).toContain("text/markdown");
    expect(markdown.headers().vary).toMatch(/\bAccept\b/i);
    expect(await markdown.text()).toContain("](/developers)");
    const missing = await request.get("/unknown-songfolio-page", { headers });
    expect(missing.status()).toBe(404);
    expect(missing.headers()["content-type"]).toContain("text/markdown");
    for (const accept of ["text/html", "*/*", "text/markdown;q=0"]) {
      const html = await request.get("/", { headers: { Accept: accept } });
      expect(html.headers()["content-type"]).toContain("text/html");
    }
  });

  test("the sitemap lists songs and UUID links redirect before hydration", async ({ request }) => {
    const sitemap = await request.get("/sitemap.xml");
    expect(sitemap.status()).toBe(200);
    const songUrl = (await sitemap.text()).match(/<loc>([^<]+\/songs\/[^<]+)<\/loc>/)?.[1];
    if (!songUrl) throw new Error("No songs in the sitemap");

    // Keep requests on the test host even when the sitemap uses the public domain.
    const path = new URL(songUrl).pathname;
    const song = await request.get(`/api/v1${path}`);
    expect(song.status()).toBe(200);
    const { id } = await song.json();
    const redirect = await request.get(`/songs/${id}?q=a&q=b`, { maxRedirects: 0 });
    expect(redirect.status()).toBe(308);
    const target = new URL(redirect.headers().location ?? "", redirect.url());
    expect(target.href).toBe(new URL(`${path}?q=a&q=b`, redirect.url()).href);
  });

  test("can search the catalog and open a song", async ({ page }) => {
    await page.goto("/");

    // The seeded catalog is the fixture; `make seed` must have run.
    await expect(page.getByRole("searchbox", { name: /search songs/i })).toBeVisible();

    await page.getByRole("searchbox", { name: /search songs/i }).fill("θάλασσα");

    const firstResult = page.getByRole("link").filter({ hasText: "Θάλασσα" }).first();
    await expect(firstResult).toBeVisible({ timeout: 10_000 });

    await firstResult.click();
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Θάλασσα");
    await expect(page.getByRole("region", { name: "Lyrics" })).toBeVisible();
  });

  // The only check of the title rule (CLAUDE.md, Head assets): a `metadata.title`
  // in app/layout.tsx would pin every tab, and jsdom cannot see that.
  test("a page's own name reaches the tab", async ({ page }) => {
    await page.goto("/");
    await expect(page).toHaveTitle("Greek song lyrics — Songfolio");

    await page.goto("/?q=θαλασσα");
    const song = page.getByRole("link").filter({ hasText: "Θάλασσα" }).first();
    await expect(song).toBeVisible({ timeout: 10_000 });
    await song.click();

    // Covers the title following a client-side navigation, not just first paint.
    await expect(page).toHaveTitle(/^Θάλασσα.* \| Στίχοι — Songfolio$/);
  });

  test("an unaccented query finds the accented song", async ({ page }) => {
    await page.goto("/?q=θαλασσα");
    await expect(page.getByRole("link").filter({ hasText: "Θάλασσα" }).first()).toBeVisible({
      timeout: 10_000,
    });
  });

  test("guests are asked to sign in before reaching lists", async ({ page }) => {
    await page.goto("/lists");
    await expect(page).toHaveURL(/\/login/);
  });

  test("the mobile layout has no horizontal overflow", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    await expect(page.getByRole("searchbox", { name: /search songs/i })).toBeVisible();

    // A page wider than its viewport is the classic mobile layout bug.
    const overflows = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
    );
    expect(overflows, "page scrolls horizontally on a 390px viewport").toBe(false);
  });
});

test.describe("signed in", () => {
  test.skip(
    !hasPreludeCredentials,
    "Set NEXT_PUBLIC_PRELUDE_APP_ID, E2E_USER_EMAIL, and E2E_USER_PASSWORD to run the " +
      "signed-in flow against a real Prelude application.",
  );

  test("can sign in, create a list, and save a song to it", async ({ page }) => {
    const listName = `E2E ${Date.now()}`;

    await page.goto("/login");
    await page.getByLabel("Email").fill(process.env.E2E_USER_EMAIL!);
    await page.getByLabel("Password").fill(process.env.E2E_USER_PASSWORD!);
    await page.getByRole("button", { name: /sign in/i }).click();

    await expect(page).toHaveURL("/", { timeout: 15_000 });

    await page.goto("/lists");
    await page.getByRole("button", { name: /new list/i }).click();
    await page.getByLabel("Name").fill(listName);
    await page.getByRole("button", { name: /create list/i }).click();
    await expect(page.getByText(listName)).toBeVisible();

    await page.goto("/");
    await page.getByRole("link").filter({ hasText: "Θάλασσα" }).first().click();
    await page.getByRole("button", { name: /add to list/i }).click();

    const listToggle = page.getByRole("button", { name: new RegExp(listName) });
    await listToggle.click();
    await expect(listToggle).toHaveAttribute("aria-pressed", "true");
  });
});

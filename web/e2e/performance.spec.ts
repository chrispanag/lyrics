import { expect, test } from "@playwright/test";

// These checks need the production router and an API mounted at /api.
// E2E_BASE_URL alone can also point to a warm development server.
test.skip(
  !process.env.E2E_BASE_URL || process.env.E2E_PRODUCTION !== "1",
  "Set E2E_PRODUCTION=1 and E2E_BASE_URL for a built, seeded Songfolio stack.",
);

test("the public catalog is readable before hydration and only loads a song on intent", async ({
  page,
}, testInfo) => {
  const routes = new Set<string>();
  const reads: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.searchParams.has("_rsc")) routes.add(url.pathname);
    if (request.method() === "GET" && url.pathname.startsWith("/api/v1/songs/"))
      reads.push(url.pathname);
  });
  await page.route("**/clicks", (route) => route.fulfill({ status: 204 }));
  await page.goto("/");
  await page.waitForFunction(
    () => performance.getEntriesByName("songfolio-session-ready").length > 0,
  );
  const timing = await page.evaluate(() => ({
    publicReady: performance.getEntriesByName("songfolio-public-ready")[0]?.startTime,
    sessionReady: performance.getEntriesByName("songfolio-session-ready")[0]?.startTime,
  }));
  await testInfo.attach("startup", {
    body: JSON.stringify(timing),
    contentType: "application/json",
  });
  expect(timing.publicReady).toBeDefined();
  const first = page.locator(".catalog-rows > a").first();
  await expect(first).toBeVisible();
  // Allow speculative requests to start before simulating user intent.
  await page.waitForLoadState("networkidle");
  expect([...routes]).toEqual([]);
  const href = await first.getAttribute("href");
  if (!href) throw new Error("Missing song link");
  await first.focus();
  await expect.poll(() => routes.has(href)).toBe(true);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("region", { name: "Στίχοι" })).toBeVisible();
  await expect(page.locator("article")).toHaveAttribute("aria-busy", "false");
  routes.clear();
  await page.goto(href);
  await page.waitForFunction(
    () => performance.getEntriesByName("songfolio-session-ready").length > 0,
  );
  await expect(page.locator("article")).toHaveAttribute("aria-busy", "false");
  await page.waitForLoadState("networkidle");
  expect([...routes]).toEqual([]);
  expect(reads).toEqual([]);
});

test("Tab reaches deferred rows and returns across a page boundary", async ({ page }) => {
  const pages: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/songs" && Number(url.searchParams.get("offset")) > 0)
      pages.push(request.url());
  });
  await page.goto("/");
  await page.waitForFunction(
    () => performance.getEntriesByName("songfolio-session-ready").length > 0,
  );
  const rows = page.locator(".catalog-rows > a");
  test.skip(
    (await rows.count()) <= 20 && !(await page.locator('a[rel="next"]').count()),
    "Requires at least two catalog pages.",
  );
  await page.waitForLoadState("networkidle");
  expect(pages).toEqual([]);
  await rows.nth(19).scrollIntoViewIfNeeded();
  await expect(rows.nth(20)).toBeAttached();
  await rows.first().focus();
  for (let i = 1; i <= 20; i++) {
    await page.keyboard.press("Tab");
    await expect(rows.nth(i)).toBeFocused();
  }
  await expect(rows.nth(20)).toBeInViewport();
  await page.keyboard.press("Shift+Tab");
  await expect(rows.nth(19)).toBeFocused();
});

test("a direct song mounts the catalog on first split and retains it across resizes", async ({
  page,
}) => {
  await page.route("**/clicks", (route) => route.fulfill({ status: 204 }));
  await page.setViewportSize({ width: 393, height: 851 });
  await page.goto("/");
  const href = await page.locator(".catalog-rows > a").first().getAttribute("href");
  if (!href) throw new Error("Missing song link");
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const reads: string[] = [];
  page.on("request", (request) => {
    // A short catalog can prefetch page two during navigation. Only the
    // initial page identifies a new mount of the catalog.
    const url = new URL(request.url());
    if (url.pathname === "/api/v1/songs" && Number(url.searchParams.get("offset")) === 0)
      reads.push(request.url());
  });
  await page.goto(href);
  await page.waitForFunction(
    () => performance.getEntriesByName("songfolio-reader-mounted").length > 0,
  );
  await expect(page.getByRole("region", { name: "Στίχοι" })).toBeVisible();
  const catalog = page.locator("[data-catalog-search]");
  await expect(catalog).toHaveCount(0);
  expect(reads).toEqual([]);

  await page.setViewportSize({ width: 1200, height: 851 });
  await expect(catalog).toBeVisible();
  const first = page.locator(".catalog-rows > a").first();
  await expect(first).toBeVisible();
  await page.setViewportSize({ width: 393, height: 851 });
  await expect(first).toBeHidden();
  await expect(first).toBeAttached();
  await page.setViewportSize({ width: 1200, height: 851 });
  await expect(first).toBeVisible();
  expect(reads).toHaveLength(1);
  expect(errors).toEqual([]);
});

test("Browse opens the unmounted catalog from a direct mobile song", async ({ page }) => {
  await page.route("**/clicks", (route) => route.fulfill({ status: 204 }));
  await page.setViewportSize({ width: 393, height: 851 });
  await page.goto("/");
  const first = page.locator(".catalog-rows > a").first();
  const href = await first.getAttribute("href");
  if (!href) throw new Error("Missing song link");
  await page.goto(href);
  await page.waitForFunction(
    () => performance.getEntriesByName("songfolio-session-ready").length > 0,
  );
  await expect(first).not.toBeAttached();
  await page.getByRole("link", { name: "Περιήγηση", exact: true }).click();
  await expect(page).toHaveURL("/");
  await expect(first).toBeVisible();
  await expect(page.locator("[data-catalog-search]")).toBeVisible();
});

test("production serves interchangeable Brotli, gzip and identity chunks", async ({
  page,
  request,
  baseURL,
}) => {
  test.skip(
    !baseURL || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname),
    "Check the local production server directly, before any CDN transformation.",
  );
  await page.goto("/");
  const js = await page
    .locator('script[src^="/_next/static/chunks/"][async]')
    .first()
    .getAttribute("src");
  const css = await page
    .locator('link[rel="stylesheet"][href^="/_next/static/chunks/"]')
    .first()
    .getAttribute("href");
  if (!js || !css) throw new Error("Expected JS and CSS assets");
  for (const asset of [js, css]) {
    const get = (encoding: string) =>
      request.get(asset, { headers: { "Accept-Encoding": encoding } });
    const compressed = await get("gzip, br");
    expect(compressed.status()).toBe(200);
    const headers = compressed.headers();
    expect(headers["content-encoding"]).toBe("br");
    expect(headers["content-type"]).toContain(asset === js ? "javascript" : "text/css");
    expect(headers.vary).toContain("Accept-Encoding");
    expect(headers["cache-control"]).toContain("immutable");
    expect(headers["x-content-type-options"]).toBe("nosniff");
    const plain = await get("identity");
    const gzip = await get("br;q=0, gzip");
    expect(plain.headers()["content-encoding"]).toBeUndefined();
    expect(gzip.headers()["content-encoding"]).toBe("gzip");
    expect((await compressed.body()).equals(await plain.body())).toBe(true);
    expect((await gzip.body()).equals(await plain.body())).toBe(true);
    const head = await request.head(asset, { headers: { "Accept-Encoding": "br" } });
    expect(head.headers()["content-length"]).toBe(headers["content-length"]);
    const cached = await request.get(asset, {
      headers: { "Accept-Encoding": "br", "If-None-Match": headers.etag ?? "" },
    });
    expect(cached.status()).toBe(304);
    const lastModified = headers["last-modified"];
    if (!lastModified) throw new Error(`Missing Last-Modified for ${asset}`);
    const cachedByDate = await request.get(asset, {
      headers: { "Accept-Encoding": "br", "If-Modified-Since": lastModified },
    });
    expect(cachedByDate.status()).toBe(304);
    const staleTag = await request.get(asset, {
      headers: { "Accept-Encoding": "br", "If-Match": '"stale"' },
    });
    expect(staleTag.status()).toBe(412);
    const stale = {
      "Accept-Encoding": "br",
      "If-Unmodified-Since": "Thu, 01 Jan 1970 00:00:00 GMT",
    };
    const staleDate = await request.head(asset, { headers: stale });
    expect(staleDate.status()).toBe(412);
    const match = await request.get(asset, {
      headers: {
        ...stale,
        "If-Match": "*",
        "If-None-Match": '"other"',
        "If-Modified-Since": lastModified,
      },
    });
    expect(match.status()).toBe(200);
    expect(match.headers()["content-encoding"]).toBe("br");
  }
  expect(
    (
      await request.get("/_next/static/chunks/not-present.js", {
        headers: { "Accept-Encoding": "br" },
      })
    ).status(),
  ).toBe(404);
});

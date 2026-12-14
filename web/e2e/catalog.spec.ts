import { expect, test } from "@playwright/test";

// No scripts, scroll events or API calls from the page. The sitemap supplies
// the expected inventory only, never the URLs used to navigate.
test.use({ javaScriptEnabled: false });

test("catalog links reach the songs, genres and credited people without JavaScript", async ({
  page,
  request,
}) => {
  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.ok()).toBe(true);
  const urls = Array.from(
    (await sitemap.text()).matchAll(/<loc>([^<]+)<\/loc>/g),
    (match) => new URL(match[1] ?? ""),
  );
  const expected = (prefix: string) =>
    urls
      .map((url) => url.pathname + url.search)
      .filter((path) => path.startsWith(prefix))
      .sort();
  const links = (prefix: string) =>
    page
      .locator(`a[href^="${prefix}"]`)
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute("href") ?? "").sort());

  await page.goto("/");
  const heading = page.getByRole("heading", { level: 1 });
  await expect(heading).toBeVisible();
  await expect(heading).toHaveText("Στίχοι ελληνικών τραγουδιών");
  await page.getByRole("link", { name: "Catalog", exact: true }).click();
  await page.waitForURL("/catalog");
  expect(await links("/?genre_slug=")).toEqual(expected("/?genre_slug="));
  await page.locator('a[href="/people"]').click();
  await page.waitForURL("/people");
  const artists = await links("/artists/");
  expect(artists.length).toBeGreaterThan(0);
  expect(artists).toEqual(expected("/artists/"));
  await page.getByRole("link", { name: /Μίκης Θεοδωράκης/ }).click();
  await page.waitForURL("/artists/*");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Μίκης Θεοδωράκης");
  const song = page.getByRole("link", { name: /Θάλασσα Πλατιά/ });
  await expect(song).toContainText("Composer");
  await song.click();
  await page.waitForURL("/songs/*");
  await expect(page.getByRole("link", { name: "Μίκης Θεοδωράκης", exact: true })).toHaveAttribute(
    "href",
    /^\/artists\//,
  );
  await page.goto("/people");
  await page.getByRole("link", { name: "Back to catalog" }).click();
  await page.waitForURL("/catalog");
  await page.goto("/");

  const songs = new Set<string>();
  let previous: string | undefined;
  for (;;) {
    const current = new URL(page.url());
    const canonical = await page.locator('link[rel="canonical"]').getAttribute("href");
    expect(new URL(canonical ?? "").search).toBe(current.search);
    if (previous) await expect(page.locator('a[rel="prev"]')).toHaveAttribute("href", previous);
    for (const href of await links("/songs/")) {
      const slug = new URL(href, current).pathname;
      expect(songs.has(slug), slug).toBe(false);
      songs.add(slug);
    }
    const next = page.locator('a[rel="next"]');
    if (!(await next.count())) break;
    previous = current.pathname + current.search;
    const target = await next.getAttribute("href");
    if (!target) throw new Error("Missing next page URL");
    await next.click();
    await page.waitForURL(target);
  }
  expect(songs.size).toBeGreaterThan(0);
  expect([...songs].sort()).toEqual(expected("/songs/"));
});

test("browse a decade and year and return from a song without JavaScript", async ({ page }) => {
  await page.goto("/catalog");
  await page.locator('a[href="/decades/1960"]').click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1960s");
  await page.locator('a[href="/years/1964"]').click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("1964");
  await page.getByRole("link", { name: /Το Τραγούδι της Αγάπης/ }).click();
  await page.locator('a[href="/years/1964"]').click();
  await expect(page).toHaveURL(/\/years\/1964$/);
});

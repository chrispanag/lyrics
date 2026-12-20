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
  await page.getByRole("link", { name: "Κατάλογος", exact: true }).click();
  await page.waitForURL("/catalog");
  expect(await links("/genres/")).toEqual(expected("/genres/"));
  await page.locator('a[href="/people"]').click();
  await page.waitForURL("/people");
  const artists = await links("/artists/");
  expect(artists.length).toBeGreaterThan(0);
  expect(artists).toEqual(expected("/artists/"));
  await page.getByRole("link", { name: /Μίκης Θεοδωράκης/ }).click();
  await page.waitForURL("/artists/*");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Μίκης Θεοδωράκης");
  const song = page.getByRole("link", { name: /Θάλασσα Πλατιά/ });
  await expect(song).toContainText("Συνθέτης");
  await song.click();
  await page.waitForURL("/songs/*");
  await expect(page.getByRole("link", { name: "Μίκης Θεοδωράκης", exact: true })).toHaveAttribute(
    "href",
    /^\/artists\//,
  );
  await page.goto("/people");
  await page.getByRole("link", { name: "Επιστροφή στον κατάλογο" }).click();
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

test("browse a genre and reach its artists and songs without JavaScript", async ({ page }) => {
  await page.goto("/catalog");
  await page.locator('a[href="/genres/rempetiko"]').click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Ρεμπέτικο");
  await expect(page.locator('a[href="/artists/vasilis-tsitsanis"]')).toBeVisible();
  await page.locator('a[href^="/songs/"]').first().click();
  await expect(page.locator('a[href="/genres/rempetiko"]')).toBeVisible();
});

test("related songs link directly to lyrics without JavaScript", async ({ page }) => {
  await page.goto("/songs/thalassa-platia");
  const related = page.getByRole("region", { name: "Σχετικά τραγούδια" });
  const links = related.getByRole("link");
  const count = await links.count();
  expect(count).toBeGreaterThan(0);
  expect(count).toBeLessThanOrEqual(3);
  const link = links.first();
  const title = await link.innerText();
  await expect(link).toHaveAttribute("href", /^\/songs\/[^/?#]+$/);
  await link.click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
});

test("related links sit low on short pages and clear the lyrics on small screens", async ({
  page,
}) => {
  const width = page.viewportSize()?.width ?? 390;
  await page.setViewportSize({ width, height: 1400 });
  await page.goto("/songs/thalassa-platia");
  const heading = page.getByRole("heading", { name: "Σχετικά τραγούδια" });
  await expect(heading).toBeInViewport();
  expect((await heading.boundingBox())?.y).toBeGreaterThan(1150);
  await page.setViewportSize({ width, height: 400 });
  const lyrics = await page.getByRole("region", { name: "Στίχοι" }).boundingBox();
  if (!lyrics) throw new Error("Missing lyrics");
  expect((await heading.boundingBox())?.y).toBeGreaterThanOrEqual(lyrics.y + lyrics.height + 40);
  await expect(heading).not.toBeInViewport();
});

test("release archives connect catalog, year and lyrics without JavaScript", async ({ page }) => {
  await page.goto("/catalog");
  await page.locator('a[href="/decades/1970"]').click();
  await expect(page.getByRole("heading", { level: 1 })).toContainText("1970");
  await page.locator('a[href="/years/1971"]').click();
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/years\/1971$/);
  await page.locator('a[href="/songs/thalassa-platia"]').click();
  await expect(page.locator('a[href="/years/1971"]')).toBeVisible();
});

test("role directories link the catalog to artists without JavaScript", async ({
  page,
  request,
}) => {
  for (const role of ["performer", "composer", "lyricist"]) {
    const href = `/${role}s`;
    const legacy = await request.get(`/people?role=${role}`, { maxRedirects: 0 });
    expect(legacy.status()).toBe(308);
    expect(new URL(legacy.headers().location ?? "", legacy.url()).pathname).toBe(href);
    await page.goto("/catalog");
    await page.locator(`a[href="${href}"]`).click();
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `https://songfolio.live${href}`,
    );
    await expect(
      page.getByRole("navigation", { name: "Κατάλογοι προσώπων" }).locator('[aria-current="page"]'),
    ).toHaveAttribute("href", href);
    await page.locator('a[href^="/artists/"]').first().click();
    await page.waitForURL("/artists/*");
  }
});

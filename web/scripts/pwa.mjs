import { test, expect, devices } from "@playwright/test";
import assert from "node:assert/strict";
import { readFile, writeFile } from "node:fs/promises";

test("production catalog performance", async ({ browser, baseURL }) => {
  const samples = [];
  for (let i = 0; i <= Number(process.env.SAMPLES ?? 5); i++) {
    const context = await browser.newContext();
    if (process.env.WITH_WORKER === "1") {
      const page = await context.newPage();
      await page.goto(new URL("/offline.html", baseURL).href);
      await page.evaluate(async () => {
        await navigator.serviceWorker.register("/sw.js");
        await navigator.serviceWorker.ready;
      });
      await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
      await page.close();
    }
    const page = await context.newPage();
    page.setDefaultTimeout(5000);
    await page.addInitScript(() => {
      window.metrics = { lcp: 0, cls: 0, interaction: 0 };
      for (const type of ["largest-contentful-paint", "layout-shift", "event"]) {
        new PerformanceObserver((list) => {
          for (const e of list.getEntries()) {
            if (type === "largest-contentful-paint") window.metrics.lcp = e.startTime;
            if (type === "layout-shift" && !e.hadRecentInput) window.metrics.cls += e.value;
            if (e.interactionId)
              window.metrics.interaction = Math.max(window.metrics.interaction, e.duration);
          }
        }).observe({ type, buffered: true, durationThreshold: 16 });
      }
    });
    const sample = {};
    for (const mode of ["cold", "warm"]) {
      await page.goto(baseURL);
      await page.locator('a[href="/songs/song-1"]:visible').first().waitFor();
      // Allow the browser to paint and deliver buffered entries.
      await page.waitForTimeout(500);
      Object.assign(
        sample,
        await page.evaluate((mode) => {
          const resources = performance.getEntriesByType("resource");
          const bytes = (ext) =>
            resources
              .filter((r) => new URL(r.name).pathname.endsWith(ext))
              .reduce((sum, r) => sum + r.decodedBodySize, 0);
          return {
            [`${mode}Lcp`]: window.metrics.lcp,
            [`${mode}Cls`]: window.metrics.cls,
            [`${mode}Load`]: performance.getEntriesByType("navigation")[0].loadEventEnd,
            [`${mode}Js`]: bytes(".js"),
            [`${mode}Css`]: bytes(".css"),
            [`${mode}Api`]: resources.filter((r) => new URL(r.name).pathname.startsWith("/api/"))
              .length,
          };
        }, mode),
      );
    }
    const now = () => page.evaluate(() => performance.now());
    let start = await now();
    await page.getByRole("searchbox").fill("Melody");
    await page
      .getByText(process.env.WRITE_BASELINE ? "1 song" : "1 τραγούδι", { exact: true })
      .first()
      .waitFor();
    sample.search = (await now()) - start;
    start = await now();
    await page.locator('a[href^="/songs/song-1?"]:visible').first().click();
    await page
      .getByText(/First line/)
      .first()
      .waitFor();
    sample.song = (await now()) - start;
    await page.waitForTimeout(150);
    sample.interaction = await page.evaluate(() => window.metrics.interaction);
    await context.close();
    if (i) samples.push(sample);
  }
  const median = Object.fromEntries(
    Object.keys(samples[0]).map((k) => [
      k,
      samples.map((s) => s[k]).sort((a, b) => a - b)[Math.floor(samples.length / 2)],
    ]),
  );

  process.stdout.write(`${JSON.stringify(median)}\n`);
  if (process.env.WRITE_BASELINE) {
    await writeFile(process.env.WRITE_BASELINE, JSON.stringify(median));
    return;
  }
  const baseline = process.env.CATALOG_BASELINE
    ? JSON.parse(await readFile(process.env.CATALOG_BASELINE, "utf8"))
    : null;
  // Hard payload and request limits. Timing ceilings allow for shared CI runners.
  for (const mode of ["cold", "warm"]) {
    const js = median[`${mode}Js`],
      css = median[`${mode}Css`];
    assert.ok(js > 0 && js <= 587840, `Startup JS: ${js} bytes`);
    assert.ok(css > 0 && css <= 72475, `Startup CSS: ${css} bytes`);
    expect(median[`${mode}Api`]).toBe(0);
    // Keep an absolute ceiling even when comparing against a PR base.
    const cls = `${mode}Cls`;
    expect(median[cls]).toBeLessThan(0.003);
    if (baseline) expect(median[cls]).toBeLessThan(baseline[cls] + 0.0002);
    expect(median[`${mode}Lcp`]).toBeGreaterThan(0);
    expect(median[`${mode}Lcp`]).toBeLessThan(1500);
    expect(median[`${mode}Load`]).toBeLessThan(1500);
  }
  expect(median.search).toBeLessThan(1000);
  expect(median.song).toBeLessThan(1000);
  expect(median.interaction).toBeLessThan(200);
});

test("launch metadata and icons", async ({ page, request }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="manifest"]')).toHaveAttribute("href", "/manifest.json");
  const manifest = await (await request.get("/manifest.json")).json();
  expect(manifest).toMatchObject({
    name: "Songfolio",
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
  });
  expect(manifest.icons).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ sizes: "192x192", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "any" }),
      expect.objectContaining({ sizes: "512x512", purpose: "maskable" }),
    ]),
  );
  const apple = await page.locator('link[rel="apple-touch-icon"]').getAttribute("href");
  for (const icon of [...manifest.icons, { src: apple, sizes: "180x180" }]) {
    const size = await page.evaluate(async (src) => {
      const image = new Image();
      image.src = src;
      await image.decode();
      return `${image.naturalWidth}x${image.naturalHeight}`;
    }, icon.src);
    expect(size).toBe(icon.sizes);
  }
});

for (const device of ["Desktop Chrome", "Pixel 7"]) {
  test(`Profile installation and standalone navigation on ${device}`, async ({
    browser,
    baseURL,
  }) => {
    const page = await browser.newPage({ ...devices[device], baseURL });
    await page.addInitScript(() => {
      window.addEventListener("beforeinstallprompt", (event) => {
        event.preventDefault();
        event.stopImmediatePropagation();
      });
    });
    await page.goto("/profile");
    const install = page.getByRole("button", { name: "Εγκατάσταση του Songfolio" });
    await install.click();
    const help = page.getByRole("dialog", { name: "Εγκατάσταση του Songfolio" });
    await expect(help.getByText("Android")).toBeVisible();
    await help.getByRole("button", { name: "Κλείσιμο" }).click();
    await expect(install).toBeFocused();
    await page.addInitScript(() => {
      const match = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        query === "(display-mode: standalone)" ? match("all") : match(query);
    });
    await page.reload();
    await expect(page.getByRole("group", { name: "Εμφάνιση" })).toBeVisible();
    await expect(install).toBeHidden();
    await page.getByRole("link", { name: "Περιήγηση", exact: true }).click();
    await page.locator('a[href="/songs/song-1"]:visible').first().click();
    await expect(page.getByText(/First line/).first()).toBeVisible();
    await page.reload();
    await expect(page.getByText(/First line/).first()).toBeVisible();
    await page.close();
  });
}

test("Profile remains usable if the guide cannot download", async ({ page }) => {
  await page.addInitScript(() => {
    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
    });
  });
  await page.goto("/profile");
  const button = page.getByRole("button", { name: "Εγκατάσταση του Songfolio" });
  await expect(button).toBeVisible();
  await page.route("**/_next/static/chunks/*.js*", (route) => route.abort());
  await button.click();
  await expect(page.getByText(/Δεν ήταν δυνατή η φόρτωση του οδηγού/)).toBeVisible();
  await page.getByRole("button", { name: "Κλείσιμο" }).click();
  await expect(button).toBeFocused();
});

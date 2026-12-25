// Run against a local production build with /api mounted on the same origin.
// Browser writes (including song tallies) are never forwarded.
import { chromium } from "@playwright/test";
import { markWhenVisible, visibilitySelector } from "./visibility.mjs";

const baseURL = process.env.E2E_BASE_URL;
if (!baseURL || !["localhost", "127.0.0.1", "[::1]"].includes(new URL(baseURL).hostname)) {
  throw new Error("Set E2E_BASE_URL to a local production build.");
}
const median = (samples) => samples.toSorted((a, b) => a - b)[Math.floor(samples.length / 2)];
const browser = await chromium.launch({ executablePath: process.env.AGENT_CHROMIUM || undefined });

async function openPage(throttle) {
  const page = await browser.newPage({
    baseURL,
    viewport: { width: 393, height: 851 },
    isMobile: true,
    hasTouch: true,
  });
  const client = await page.context().newCDPSession(page);
  if (throttle) {
    await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await client.send("Network.enable");
    await client.send("Network.emulateNetworkConditions", {
      offline: false,
      latency: 80,
      downloadThroughput: 500000,
      uploadThroughput: 125000,
    });
  }
  const songs = new Set();
  const details = [];
  await page.route("**/*", (route) => {
    const req = route.request();
    const url = new URL(req.url());
    if (req.method() !== "GET") return route.fulfill({ status: 204 });
    if (url.origin !== new URL(baseURL).origin) return route.abort();
    if (url.searchParams.has("_rsc") && url.pathname.startsWith("/songs/")) songs.add(url.pathname);
    if (url.pathname.startsWith("/api/v1/songs/")) details.push(url.pathname);
    return route.continue();
  });
  return { page, client, songs, details };
}

async function load(path) {
  const { page, client, songs, details } = await openPage(true);
  await client.send("Performance.enable");
  const errors = [];
  let brotliScripts = 0;
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("response", (response) => {
    if (response.request().resourceType() !== "script") return;
    if (response.headers()["content-encoding"] === "br") brotliScripts++;
    if (!response.ok()) errors.push(`Script ${response.status()} ${response.url()}`);
  });
  const selector = visibilitySelector(path);
  await page.addInitScript(() => {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) performance.mark("startup-shift", { detail: entry.value });
      }
    }).observe({ type: "layout-shift", buffered: true });
  });
  await page.addInitScript(markWhenVisible, selector);
  const response = await page.goto(path);
  if (!response?.ok()) throw new Error(`Failed to load ${path}`);
  try {
    await page.waitForFunction(() => performance.getEntriesByName("uncovered").length > 0, null, {
      timeout: 10000,
    });
  } catch (cause) {
    throw new Error(`No visible, populated content for ${path} matching ${selector}`, { cause });
  }
  // Give the router the same observation window on every cold load.
  await page.waitForTimeout(1250);
  if (errors.length) throw new Error(errors.join("\n"));
  const { metrics } = await client.send("Performance.getMetrics");
  const scriptMs = Math.round(metrics.find((m) => m.name === "ScriptDuration").value * 1000);
  const report = await page.evaluate(() => {
    const fcp = performance.getEntriesByName("first-contentful-paint")[0].startTime;
    const uncovered = performance.getEntriesByName("uncovered")[0].startTime;
    const resources = performance
      .getEntriesByType("resource")
      .filter((r) => new URL(r.name).origin === location.origin);
    const scripts = resources.filter((r) => new URL(r.name).pathname.endsWith(".js"));
    const styles = resources.filter((r) => new URL(r.name).pathname.endsWith(".css"));
    const fonts = resources.filter((r) => new URL(r.name).pathname.endsWith(".woff2"));
    const documentBytes = performance.getEntriesByType("navigation")[0].encodedBodySize;
    return {
      firstPaintMs: fcp,
      ttfbMs: Math.round(performance.getEntriesByType("navigation")[0].responseStart),
      sessionReadyMs: Math.round(
        performance.getEntriesByName("songfolio-session-ready")[0].startTime,
      ),
      startupShift: Number(
        performance
          .getEntriesByName("startup-shift")
          .reduce((n, m) => n + m.detail, 0)
          .toFixed(4),
      ),
      visibleMs: Math.round(Math.max(fcp, uncovered)),
      documentBytes,
      totalRequests: 1 + resources.length,
      totalBodyBytes: documentBytes + resources.reduce((sum, r) => sum + r.encodedBodySize, 0),
      routeRequests: resources.filter((r) => new URL(r.name).searchParams.has("_rsc")).length,
      nextPageGets: resources.filter((r) => {
        const url = new URL(r.name);
        return url.pathname === "/api/v1/songs" && Number(url.searchParams.get("offset")) > 0;
      }).length,
      styleCount: styles.length,
      styleBytes: styles.reduce((n, r) => n + r.encodedBodySize, 0),
      lastStyleMs: Math.round(Math.max(0, ...styles.map((r) => r.responseEnd))),
      fontBytes: fonts.reduce((n, r) => n + r.encodedBodySize, 0),
      readerMountedMs: Math.round(
        performance.getEntriesByName("songfolio-reader-mounted")[0].startTime,
      ),
      scriptCount: scripts.length,
      scriptBytes: scripts.reduce((n, r) => n + r.encodedBodySize, 0),
      decodedScriptBytes: scripts.reduce((n, r) => n + r.decodedBodySize, 0),
      lastScriptMs: Math.round(Math.max(...scripts.map((r) => r.responseEnd))),
    };
  });
  await page.close();
  return { ...report, scriptMs, brotliScripts, songRoutes: songs.size, detailGets: details.length };
}

async function longList() {
  const { page, client, songs } = await openPage(false);
  await client.send("Performance.enable");
  const layout = async () =>
    (await client.send("Performance.getMetrics")).metrics.find((m) => m.name === "LayoutDuration")
      .value;
  await page.goto("/");
  const rows = page.locator('a[href^="/songs/"]:has(h2)');
  for (let n = 20; n < 200; n += 20) {
    await rows.nth(n - 1).scrollIntoViewIfNeeded();
    await rows.nth(n).waitFor({ state: "attached" });
  }
  await page.evaluate(() => window.scrollTo(0, 0));
  await page.waitForTimeout(800);
  await client.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  const samples = [];
  for (let i = 0; i < 5; i++) {
    const before = await layout();
    // Stress layout independently of keyboard, scrolling and network latency.
    await page.evaluate(() => {
      const container = document.querySelector('a[href^="/songs/"] h2').closest("a").parentElement;
      for (let j = 0; j < 20; j++) {
        container.style.width = j % 2 === 0 ? "94%" : "96%";
        void container.offsetHeight;
      }
    });
    samples.push(Number((((await layout()) - before) * 1000).toFixed(2)));
  }
  const result = {
    rows: await rows.count(),
    songRoutes: songs.size,
    layoutMs: median(samples),
    samples,
  };
  await page.close();
  return result;
}

// Requires the Greek scale fixture. Wait for the matching highlight so the
// previous page retained during a fetch cannot count as a successful search.
async function searchAndNavigate(songPath, tap) {
  const { page, details } = await openPage(true);
  try {
    await page.addInitScript(() => {
      document.addEventListener("input", () => performance.mark("edit"), true);
      document.addEventListener(
        "pointerdown",
        (e) => {
          if (e.target.closest('[role="option"]')) performance.mark("choose");
        },
        true,
      );
      document.addEventListener(
        "keydown",
        (e) => {
          if (e.key === "Enter") performance.mark("choose");
        },
        true,
      );
    });
    async function ready(path) {
      await page.goto(path);
      await page.waitForFunction(
        () => performance.getEntriesByName("songfolio-session-ready").length > 0,
      );
    }
    const elapsed = (mark) =>
      page.evaluate(
        (name) =>
          Math.round(
            performance.getEntriesByName("result").at(-1).startTime -
              performance.getEntriesByName(name).at(-1).startTime,
          ),
        mark,
      );
    async function search(field, selector, query, word) {
      await field.fill(query);
      await page.waitForFunction(
        ({ selector, word }) => {
          const hit = document.querySelector(selector);
          if (
            !hit?.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
            hit.textContent.toLowerCase() !== word
          )
            return false;
          const rect = hit.getBoundingClientRect();
          if (rect.bottom <= 0 || rect.top >= innerHeight) return false;
          performance.mark("result");
          return true;
        },
        { selector, word },
        { timeout: 5000 },
      );
      return elapsed("edit");
    }
    await ready("/");
    const catalog = page.locator("[data-catalog-search]:visible");
    const rows = ".catalog-rows mark";
    const catalogMs = await search(catalog, rows, "θαλασσα", "θάλασσα");
    await search(catalog, rows, "πολη", "πόλη");
    const repeatMs = await search(catalog, rows, "θαλασσα", "θάλασσα");
    await ready(songPath);
    await page.getByRole("button", { name: /^(Search|Αναζήτηση)$/, exact: true }).click();
    const quick = page.locator('input[role="combobox"]:visible').last();
    const quickMs = await search(quick, '[role="option"] mark', "θαλασσα", "θάλασσα");
    if (!tap) await quick.press("ArrowDown");
    const selected = page.locator('[role="option"]').first();
    const target = await selected.getAttribute("href");
    const title = await selected.locator("span").first().innerText();
    if (!target || target === songPath) throw new Error("Expected a different song");
    if (tap) {
      await selected.tap();
    } else {
      await selected.and(page.locator('[aria-selected="true"]')).waitFor();
      await page.waitForTimeout(250);
      await quick.press("Enter");
    }
    await page.waitForFunction(
      ({ target, selector, title }) => {
        const line = document.querySelector(selector);
        const rect = line?.getBoundingClientRect();
        if (
          location.pathname !== target ||
          !line?.textContent.trim() ||
          !line.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
          rect.bottom <= 0 ||
          rect.top >= innerHeight ||
          line.closest("article").querySelector("h1")?.textContent.trim() !== title ||
          document.querySelector('[role="option"]')
        )
          return false;
        performance.mark("result");
        return true;
      },
      { target, selector: visibilitySelector(target), title },
      { timeout: 5000 },
    );
    return {
      catalogMs,
      repeatMs,
      quickMs,
      songMs: await elapsed("choose"),
      detailGets: details.length,
    };
  } finally {
    await page.close();
  }
}

try {
  const response = await browser.newContext({ baseURL });
  const catalog = await response.request.get("/api/v1/songs?limit=1&sort=newest");
  const { data, meta } = await catalog.json();
  await response.close();
  if (!data[0]?.slug) throw new Error("Seed the local catalog first.");
  const songPath = `/songs/${data[0].slug}`;
  const tap = process.argv.includes("--tap");
  const interactions = tap || process.argv.includes("--search");
  for (const path of interactions ? [tap ? "tap" : "search"] : ["/", songPath]) {
    const samples = [];
    for (let i = 0; i < 5; i++)
      samples.push(interactions ? await searchAndNavigate(songPath, tap) : await load(path));
    const summary = Object.fromEntries(
      Object.keys(samples[0]).map((key) => [key, median(samples.map((row) => row[key]))]),
    );
    process.stdout.write(`${JSON.stringify({ path, summary, samples })}\n`);
  }
  if (!interactions && meta.total >= 200)
    process.stdout.write(`${JSON.stringify(await longList())}\n`);
} finally {
  await browser.close();
}

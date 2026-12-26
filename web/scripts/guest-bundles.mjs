// Run from web after a production build. No database or credentials required.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { glob, readFile } from "node:fs/promises";
import { createServer } from "node:http";
import { createInterface } from "node:readline";
import { after, before, test } from "node:test";
import { chromium } from "@playwright/test";

const id = "5b2f1c0e-1d3a-4e7b-9c4d-2a1f0e3b4c5d";
const person = { id, name: "Test artist", slug: "test-artist", song_count: 1 };
const genre = { id, name: "Folk", slug: "folk", song_count: 1 };
const song = {
  id,
  slug: "test-song",
  title: "Test song",
  lyrics: "First line",
  language: "en",
  alt_title: null,
  notes: null,
  release_year: null,
  credits: [],
  genres: [],
  recordings: [],
  youtube_video_id: null,
  popularity: {
    anonymous_clicks: 0,
    authenticated_clicks: 0,
    list_adds: 0,
    list_users: 0,
    score: 0,
  },
};
const recording = { label: "Recording", performers: [], release_year: 1990 };
const media = {
  ...song,
  slug: "with-media",
  youtube_video_id: "abcdefghijk",
  recordings: [
    { ...recording, id: "one", is_first: true },
    { ...recording, id: "two" },
  ],
};
const rows = (row) => ({ data: [row], meta: { total: 1, limit: 20, offset: 0 } });
const fixtures = new Map([
  ["/api/v1/songs", rows(song)],
  ["/api/v1/songs/test-song", song],
  ["/api/v1/songs/with-media", media],
  ["/api/v1/people", rows(person)],
  ["/api/v1/release-years", rows({ year: 1990, song_count: 1 })],
  ["/api/v1/genres/folk/artists", rows(person)],
  ["/api/v1/people/by-slug/test-artist", person],
  ["/api/v1/genres", rows(genre)],
  [`/api/v1/genres/${id}/description`, { description: "Genre introduction" }],
  [
    `/api/v1/lists/${id}`,
    { id, name: "Shared list", owner_id: "owner", is_public: true, item_count: 1, songs: [song] },
  ],
]);
const missing = { error: { code: "not_found", message: "Not found" } };
const api = createServer((request, response) => {
  const data = fixtures.get(new URL(request.url, "http://localhost").pathname);
  response.writeHead(data ? 200 : 404, { "Content-Type": "application/json" });
  response.end(JSON.stringify(data ?? missing));
});

let web, browser, baseURL;
// Verify the negative checks still identify their modules after refactoring.
const restricted = [
  "No verification is in progress.",
  ".makePrivate",
  ".removeFromList(",
  ".editGenre(",
];
before(
  async () => {
    await readFile(".next/BUILD_ID");
    const unseen = new Set(restricted);
    for await (const path of glob(".next/static/chunks/**/*.js")) {
      const code = await readFile(path, "utf8");
      for (const text of unseen) if (code.includes(text)) unseen.delete(text);
      if (!unseen.size) break;
    }
    assert.deepEqual([...unseen], [], "Update missing restricted module markers");
    api.listen(0, "127.0.0.1");
    await once(api, "listening");
    web = spawn(process.execPath, ["server.mjs", "-H", "127.0.0.1", "-p", "0"], {
      env: {
        ...process.env,
        WEB_VITALS_SAMPLE_RATE: "0",
        API_ORIGIN: `http://127.0.0.1:${api.address().port}`,
      },
      stdio: ["ignore", "pipe", "inherit"],
    });
    const lines = createInterface({ input: web.stdout });
    for await (const line of lines) {
      if (line.startsWith("Listening on ")) {
        baseURL = `http://${line.slice("Listening on ".length)}`;
        break;
      }
    }
    assert.ok(baseURL, "Production server did not start");
    browser = await chromium.launch({ executablePath: process.env.AGENT_CHROMIUM || undefined });
  },
  { timeout: 30000 },
);

after(async () => {
  web?.kill();
  api.close();
  await browser?.close();
});

// Encoded JS budgets in KiB. Each row has an initial and a cumulative limit.
// Track actual requests because Next's firstLoadChunkPaths includes alternate
// chunks that the browser never downloads.
const directory = [148, 151];
const auth = [164, 164];
const routes = [
  ["/", "Test song", [155, 155]],
  ["/?q=test", "Test song", [155, 155]],
  ["/?genre_slug=folk&sort=newest", "Genre introduction", [155, 155]],
  ["/catalog", "Κατάλογος", directory],
  ["/people", person.name, directory],
  ["/composers", person.name, directory],
  ["/lyricists", person.name, directory],
  ["/performers", person.name, directory],
  ["/years/1990", song.title, directory],
  ["/decades/1990", song.title, directory],
  ["/genres/folk", "Genre introduction", directory],
  ["/lists/notes", "Συνδεθείτε για να δείτε τις σημειώσεις σας", [160, 168]],
  ["/artists/test-artist", person.name, directory],
  ["/about", "Σχετικά με το Songfolio", directory],
  ["/privacy", "Απόρρητο στο Songfolio", directory],
  ["/developers", "Songfolio API", directory],
  ["/profile", "Περιηγείστε ως επισκέπτης", [167, 170]],
  ["/login", "Καλώς ήρθατε ξανά", auth],
  ["/register", "Δημιουργία λογαριασμού", auth],
  ["/forgot-password", "Επαναφορά κωδικού πρόσβασης", auth],
  ["/songs/test-song", song.lyrics, [172, 177]],
  ["/songs/with-media", song.lyrics, [172, 179]],
  [`/songs/test-song?list=${id}`, song.lyrics, [172, 179]],
  [`/lists/${id}`, "Shared list", [160, 168]],
  ["/songs/missing", "Το τραγούδι δεν βρέθηκε", [172, 176]],
  ["/unknown-route", "Η σελίδα δεν βρέθηκε", directory],
  ["/songs/test-song", song.lyrics, [172, 177], 800],
  ["/songs/test-song", song.lyrics, [172, 179], 1280],
];

for (const [path, content, [initialLimit, totalLimit], width = 393] of routes) {
  test(`${width}px ${path}`, { timeout: 20000 }, async (t) => {
    const page = await browser.newPage({
      serviceWorkers: "block",
      baseURL,
      viewport: { width, height: 851 },
      isMobile: width === 393,
      hasTouch: width === 393,
    });
    t.after(() => page.close());
    page.setDefaultTimeout(7500);
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("response", (r) => {
      if (r.request().resourceType() === "script" && !r.ok()) errors.push(r.url());
    });
    // Hold load open through hydration. A plain useEffect() that races the
    // load event must count against the initial budget on every machine.
    const gate = Promise.withResolvers();
    t.after(() => gate.resolve());
    await page.route("**/*", async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== baseURL) {
        errors.push(url.origin);
        return route.abort();
      }
      if (url.pathname === "/hold-load") {
        await gate.promise;
        return route.fulfill({ status: 204 });
      }
      if (request.method() !== "GET") return route.fulfill({ status: 204 });
      if (url.pathname.startsWith("/api/")) {
        if (
          url.pathname === "/api/v1/songs" &&
          (path.startsWith("/lists/") || (path.startsWith("/songs/") && width < 832))
        )
          errors.push("Fetched rows for a hidden catalog");
        const data = fixtures.get(url.pathname);
        if (!data) errors.push(url.pathname);
        return route.fulfill({ json: data ?? missing, status: data ? 200 : 404 });
      }
      return route.continue();
    });
    await page.addInitScript(() => {
      const blocker = new Image();
      blocker.src = "/hold-load";
    });
    const response = await page.goto(path, { waitUntil: "domcontentloaded" });
    const notFound = path === "/songs/missing" || path === "/unknown-route";
    assert.equal(response.status(), notFound ? 404 : 200);
    await page.waitForFunction(
      () => performance.getEntriesByName("songfolio-session-ready").length > 0,
    );
    await page.getByText(content).filter({ visible: true }).first().waitFor();
    // Let hydration effects and the first viewport measurement run before load.
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );

    assert.equal(await page.evaluate(() => document.readyState), "interactive");
    gate.resolve();
    await page.waitForLoadState("load");
    if (width === 1280) await page.locator("[data-catalog-search]").waitFor();
    await page.waitForLoadState("networkidle");
    const scripts = await page.evaluate(() => {
      const end = performance.getEntriesByType("navigation")[0].loadEventEnd;
      return performance
        .getEntriesByType("resource")
        .filter((r) => new URL(r.name).pathname.endsWith(".js"))
        .map((r) => ({
          path: new URL(r.name).pathname,
          bytes: r.encodedBodySize,
          early: r.startTime < end,
        }));
    });
    const sum = (files) => files.reduce((total, file) => total + file.bytes, 0);
    const initial = sum(scripts.filter((file) => file.early));
    const total = sum(scripts);
    t.diagnostic(`JS ${width} ${path} ${initial} ${total - initial} ${total}`);
    assert.deepEqual(errors, []);
    assert.ok(initial > 0 && scripts.every((s) => s.bytes > 0));
    assert.ok(initial <= initialLimit * 1024, `Initial ${initial} bytes > ${initialLimit} KiB`);
    assert.ok(total <= totalLimit * 1024, `Total ${total} bytes > ${totalLimit} KiB`);
    // Identify modules across builds by the properties they use. Check
    // actual chunks before any user interaction, including background imports.
    const chunks = await Promise.all(
      scripts.map(async (s) => ({
        ...s,
        code: await readFile(`.next/${s.path.replace("/_next/", "")}`, "utf8"),
      })),
    );
    function deferred(text, expected) {
      const files = chunks.filter((s) => s.code.includes(text));
      assert.equal(
        files.some((s) => s.early),
        false,
        `Eager ${text}`,
      );
      assert.equal(files.length > 0, expected, `Background import of ${text}`);
    }
    const reader = path.startsWith("/songs/") && !notFound;
    deferred(".addedToList", reader);
    deferred(".watchYoutube", path === "/songs/with-media");
    deferred("autoplay; encrypted-media; picture-in-picture", path === "/songs/with-media");
    deferred(".songNavigation", path.includes("?list="));
    for (const text of restricted) deferred(text, false);
    if (path.startsWith("/lists/") || path.startsWith("/songs/"))
      deferred(".activeFilters(", path.startsWith("/lists/") || width === 1280);
    deferred(
      "aria-activedescendant",
      !path.startsWith("/?") &&
        path !== "/" &&
        width < 832 &&
        !["/login", "/register", "/forgot-password"].includes(path),
    );

    if (path === "/songs/with-media") {
      const extra = [];
      page.on("request", (r) => {
        if (r.resourceType() === "script") extra.push(r.url());
      });
      for (const [button, title] of [
        ["Στατιστικά", "Στατιστικά"],
        ["Προβολή και των 2 ηχογραφήσεων", "Ηχογραφήσεις"],
        ["Αναζήτηση", "Αναζήτηση"],
      ]) {
        await page.getByRole("button", { name: button, exact: true }).click();
        const dialog = page.getByRole("dialog", { name: title });
        await dialog.waitFor();
        if (title === "Αναζήτηση") await dialog.getByRole("combobox").waitFor();
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
      assert.deepEqual(extra, [], "Opening a warmed control fetched additional JS");
      assert.deepEqual(errors, []);
    }
  });
}

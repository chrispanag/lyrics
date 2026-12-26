import { test, expect } from "@playwright/test";

// Use the real reader, sync module and IndexedDB with a local account fixture.
// The provider's verified-session gate is tested separately in AuthProvider.test.
async function signedIn(page) {
  await page.goto("/offline.html");
  await page.evaluate(async () => {
    localStorage.setItem("lyrics:session", "");
    localStorage.setItem(
      "lyrics:last-user",
      JSON.stringify({ id: "reader", email_verified_at: "2025-01-01" }),
    );
    const { watchLists, savedLists } = await import("/list-cache.js");
    const client = {
      getMutationCache: () => ({
        subscribe(callback) {
          window.mutated = (meta) =>
            callback({ type: "updated", action: { type: "success" }, mutation: { meta } });
          return () => {};
        },
      }),
    };
    window.snapshot = () => savedLists("reader");
    window.reads = [];
    watchLists(
      "reader",
      client,
      async (path, options) => {
        window.reads.push(path);
        const response = await fetch(path, { ...options, body: JSON.stringify(options.body) });
        if (!response.ok) throw new Error("Offline");
        return response.json();
      },
      new AbortController().signal,
    );
  });
  await expect
    .poll(() => page.evaluate(async () => (await window.snapshot())?.lists.length))
    .toBe(2);
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
}

test("automatic private lists and lyrics survive an offline cold launch", async ({
  page,
  context,
}) => {
  await signedIn(page);
  expect(
    await page.evaluate(async () => {
      const names = await caches.keys();
      const cache = await caches.open(names.find((name) => name.startsWith("songfolio-reader-")));
      return (await cache.keys()).map((req) => new URL(req.url).pathname).sort();
    }),
  ).toEqual([
    "/list-cache.js",
    "/offline.css",
    "/offline.el.js",
    "/offline.en.js",
    "/offline.html",
    "/offline.js",
  ]);
  await page.close();
  await context.setOffline(true);
  const reader = await context.newPage();
  await reader.goto("/");
  await expect(reader.getByText(/Είστε εκτός σύνδεσης/)).toBeVisible();
  await expect(reader.getByRole("link", { name: /Second list/ })).toBeVisible();
  await reader.getByRole("link", { name: /Set list/ }).click();
  await reader.getByRole("link", { name: /Melody/ }).click();
  await expect(reader.getByRole("article")).toContainText("First line");
  await reader.getByRole("link", { name: /Επόμενο/ }).click();
  await expect(reader.getByRole("heading", { name: "Τραγούδι 1" })).toBeVisible();
  await reader.getByRole("link", { name: "Λίστες", exact: true }).click();
  await context.addCookies([{ url: reader.url(), name: "songfolio-locale", value: "en" }]);
  await reader.reload();
  await expect(reader.locator("html")).toHaveAttribute("lang", "en");
  await expect(reader.getByText(/You’re offline/)).toBeVisible();
  await reader.getByRole("searchbox").fill("ΤΡΑΓΟΥΔΙ");
  await expect(reader.getByRole("link", { name: /Τραγούδι/ })).toBeVisible();
  await reader.getByRole("searchbox").fill("second LINE");
  await expect(reader.getByRole("link", { name: /Melody/ })).toBeVisible();
  await reader.goto("/songs/song-1");
  await expect(reader.getByRole("article")).toContainText("Second line");
  await context.setOffline(false);
  await reader.goto("/");
  await expect(reader.getByRole("link", { name: "Melody" }).first()).toBeVisible();
});

test("cold sync batches distinct songs and keeps the previous snapshot on a partial batch", async ({
  page,
}) => {
  await signedIn(page);
  expect(await page.evaluate(() => window.reads)).toEqual([
    "/api/v1/offline-lists",
    "/api/v1/offline-songs",
  ]);
  const result = await page.evaluate(async () => {
    const { syncLists } = await import("/list-cache.js");
    const sizes = [];
    const versions = Array.from({ length: 101 }, (_, i) => ({
      id: String(i),
      updated_at: "new",
      credits: [],
    }));
    const request = async (path, options) => {
      if (path === "/api/v1/offline-lists")
        return {
          owner_id: "reader",
          lists: [
            { id: "a", name: "A", songs: versions },
            { id: "b", name: "B", songs: versions },
          ],
        };
      const ids = options.body.song_ids;
      sizes.push(ids.length);
      return {
        owner_id: "reader",
        songs: ids
          .filter((id) => id !== "100")
          .map((id) => ({ id, updated_at: "new", lyrics: "changed" })),
      };
    };
    let failed = false;
    try {
      await syncLists("reader", request, new AbortController().signal);
    } catch {
      failed = true;
    }
    return { failed, sizes, snapshot: await window.snapshot() };
  });
  expect(result.failed).toBe(true);
  expect(result.sizes).toEqual([50, 50, 1]);
  expect(result.snapshot.songs).toHaveLength(2);
});

test("a 500-song library only downloads changed bodies on subsequent syncs", async ({ page }) => {
  await signedIn(page);
  const counts = await page.evaluate(async () => {
    const { syncLists } = await import("/list-cache.js");
    const songs = Array.from({ length: 500 }, (_, i) => ({
      id: String(i),
      updated_at: "v1",
      credits: [],
    }));
    const lists = Array.from({ length: 20 }, (_, i) => ({
      id: String(i),
      name: String(i),
      songs: songs.slice(i * 25, i * 25 + 25),
    }));
    const sync = async () => {
      let reads = 0;
      const request = async (path, options) => {
        reads++;
        if (path === "/api/v1/offline-lists") return { owner_id: "reader", lists };
        return {
          owner_id: "reader",
          songs: options.body.song_ids.map((id) => ({
            ...songs[Number(id)],
            title: id,
            lyrics: "Lyrics",
          })),
        };
      };
      await syncLists("reader", request, new AbortController().signal);
      return reads;
    };
    const cold = await sync();
    const warm = await sync();
    lists[0].songs.reverse();
    const reorder = await sync();
    songs[42].updated_at = "v2";
    const edit = await sync();
    const snapshot = await window.snapshot();
    return {
      cold,
      warm,
      reorder,
      edit,
      first: snapshot.lists[0].ids[0],
      version: snapshot.songs.find((s) => s.id === "42").updated_at,
    };
  });
  expect(counts).toEqual({ cold: 11, warm: 1, reorder: 1, edit: 2, first: "24", version: "v2" });
});

test("unrelated mutations leave the offline library alone", async ({ page }) => {
  await signedIn(page);
  await page.clock.install();
  await page.evaluate(() => {
    window.reads = [];
    window.mutated();
  });
  await page.clock.runFor(1000);
  expect(await page.evaluate(() => window.reads)).toEqual([]);
});

test("changes refresh automatically, reuse unchanged lyrics and drop deleted lists", async ({
  page,
}) => {
  await signedIn(page);
  await page.route("**/api/v1/offline-lists", (route) =>
    route.fulfill({
      json: {
        owner_id: "reader",
        lists: [
          {
            id: "sample",
            name: "Renamed",
            songs: [{ id: "2", updated_at: "2025-01-01T00:00:00Z", credits: ["New credit"] }],
          },
        ],
      },
    }),
  );
  await page.evaluate(() => {
    window.reads = [];
    window.mutated({ syncOfflineLists: true });
  });
  await expect
    .poll(() => page.evaluate(async () => (await window.snapshot()).lists.length))
    .toBe(1);
  const state = await page.evaluate(async () => ({
    snapshot: await window.snapshot(),
    reads: window.reads,
  }));
  expect(state.snapshot.lists).toEqual([{ id: "sample", name: "Renamed", ids: ["2"] }]);
  expect(state.snapshot.songs).toHaveLength(1);
  expect(state.snapshot.songs[0].credits).toBe("New credit");
  expect(state.reads).toEqual(["/api/v1/offline-lists"]);
});

test("an interrupted sync preserves the previous complete snapshot", async ({ page }) => {
  await signedIn(page);
  await page.route("**/api/v1/offline-lists", (route) => route.fulfill({ status: 503 }));
  const failed = page.waitForResponse((response) => response.status() === 503);
  await page.evaluate(() => window.dispatchEvent(new Event("online")));
  await failed;
  await expect
    .poll(() => page.evaluate(async () => (await window.snapshot()).songs.length))
    .toBe(2);
});

test("another account or sign-out immediately hides private lyrics in open tabs", async ({
  page,
  context,
}) => {
  await signedIn(page);
  await context.setOffline(true);
  const reader = await context.newPage();
  await reader.goto("/songs/song-1");
  await expect(reader.getByRole("article")).toBeVisible();
  await page.evaluate(() => localStorage.removeItem("lyrics:session"));
  await expect(reader.getByRole("article")).toHaveCount(0);
  await page.evaluate(() => {
    localStorage.setItem(
      "lyrics:last-user",
      JSON.stringify({ id: "another", email_verified_at: "yes" }),
    );
    localStorage.setItem("lyrics:session", "");
  });
  await reader.reload();
  await expect(reader.getByText(/Συνδεθείτε στο διαδίκτυο/)).toBeVisible();
  await expect(reader.getByText(/First line/)).toHaveCount(0);
});

test("guests see no offline controls and start no worker", async ({ page }) => {
  for (const path of ["/profile", "/songs/song-1"]) {
    await page.goto(path);
    await expect(page.getByRole("heading").first()).toBeVisible();
    await expect(page.getByText(/Save song offline|Offline library/)).toHaveCount(0);
  }
  expect(
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistrations()).length),
  ).toBe(0);
});

test("notes coexist with synced lyrics, survive a cold launch and hide on sign-out", async ({
  page,
  context,
}) => {
  await signedIn(page);
  await page.evaluate(() =>
    localStorage.setItem(
      "lyrics:notes:reader",
      JSON.stringify([
        { id: "a", title: "Το λιμάνι", slug: "limani", language: "el", body: "Am" },
        { id: "1", title: "Melody", slug: "song-1", language: "el", body: "Capo 2" },
      ]),
    ),
  );
  await context.setOffline(true);
  await page.goto("/songs/song-1?list=sample");
  await expect(page.getByRole("article")).toContainText("First line");
  await expect(page.getByRole("button", { name: /Capo 2/ })).toBeVisible();
  await page.goto("/");
  await page.getByRole("link", { name: /Οι σημειώσεις μου/ }).click();
  await page.getByRole("link", { name: /Το λιμάνι/ }).click();
  await page.getByRole("button", { name: /Am/ }).click();
  await page.getByRole("textbox").fill("Am · Capo 2");
  await page.getByRole("button", { name: "Αποθήκευση" }).click();
  await expect(page.getByRole("status")).toContainText("Αποθηκεύτηκε");
  await page.close();
  const reader = await context.newPage();
  await reader.goto("/songs/limani");
  await expect(reader.getByRole("button", { name: /Am · Capo 2/ })).toBeVisible();
  expect(
    await reader.evaluate(
      () =>
        JSON.parse(localStorage.getItem("lyrics:notes:reader")).find((n) => n.id === "a").pending,
    ),
  ).toBe(true);
  await reader.evaluate(() => localStorage.removeItem("lyrics:session"));
  await reader.reload();
  await expect(reader.getByText("Am · Capo 2")).toHaveCount(0);
  await expect(reader.getByText(/Συνδεθείτε στο διαδίκτυο/)).toBeVisible();
});

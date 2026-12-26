// @vitest-environment node
import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CreditedPerson, Genre, PublicList } from "@/lib/types";
import { API, list, makeGenre, makePerson } from "@/test/handlers";
import { hanging, shortenReadBudget } from "@/test/readBudget";
import { server } from "@/test/server";

import { generateMetadata as artistMetadata } from "./(shell)/(plain)/artists/[slug]/page";
import { generateMetadata as genreMetadata } from "./(shell)/(plain)/genres/[slug]/page";
import { createSitemap } from "@/api/sitemap";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

// The node environment exercises `api/client.ts`'s server branch, which jsdom
// never takes.

const ORIGIN = "https://songfolio.live";

/** A person id as the API answers with one: lower case, dashed. */
const personId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

/**
 * A paginated collection answered as the API would, oldest first. `failFrom`
 * is the zero-based request from which every request fails. Asserts the limit
 * on every request: a wrong one passes until a collection outgrows a page.
 */
function walkOf<T>(path: string, total: number, row: (index: number) => T, failFrom: number) {
  let asked = 0;
  return http.get(`${API}${path}`, ({ request }) => {
    if (asked++ >= failFrom) return HttpResponse.error();

    const query = new URL(request.url).searchParams;
    expect(query.get("limit")).toBe("100");
    expect(query.has("sort")).toBe(false);

    const offset = Number(query.get("offset"));
    const rows = Array.from({ length: Math.min(100, total - offset) }, (_, index) =>
      row(offset + index),
    );
    return HttpResponse.json(list(rows, { total, offset, limit: 100 }));
  });
}

function catalogOf(total: number, failFrom = Infinity) {
  return walkOf(
    "/api/v1/song-addresses",
    total,
    (index) => ({ slug: `song-${index}`, updated_at: "2024-05-05T00:00:00Z" }),
    failFrom,
  );
}

function publicListsOf(total: number, failFrom = Infinity) {
  return walkOf<PublicList>(
    "/api/v1/public-lists",
    total,
    (index) => ({ id: `list-${index}`, updated_at: "2024-06-06T00:00:00Z" }),
    failFrom,
  );
}

function creditedPeopleOf(total: number, failFrom = Infinity) {
  return walkOf<CreditedPerson>(
    "/api/v1/credited-people",
    total,
    (index) => ({ id: personId(index), slug: `artist-${index}` }),
    failFrom,
  );
}

/** `/genres` as the API answers it: every genre at once, unpaginated. */
function genresOf(genres: Genre[]) {
  return http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(genres)));
}

const rempetiko = makeGenre({ song_count: 4 });
const laiko = makeGenre({ id: "genre-2", name: "Λαϊκό", slug: "laiko", song_count: 1 });
// The API's own shape for a genre on no song: the count is omitted, not zero.
const { song_count: _, ...unsung } = makeGenre({ id: "genre-3", name: "Κενό", slug: "keno" });

// No people, genres or public lists unless a case says otherwise.
let sitemap: ReturnType<typeof createSitemap>;
beforeEach(() => {
  sitemap = createSitemap();
  server.use(publicListsOf(0), creditedPeopleOf(0), genresOf([]));
});

describe("sitemap", () => {
  it("shares catalog walks for five minutes and sees unpublished lists immediately", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1000);
    let walks = 0;
    server.use(
      publicListsOf(1),
      http.get(`${API}/api/v1/song-addresses`, () => {
        walks++;
        return HttpResponse.json({ data: [], next: "" });
      }),
    );
    const [first, second] = await Promise.all([sitemap(), sitemap()]);
    expect(first.at(-1)?.url).toBe(`${ORIGIN}/lists/list-0`);
    expect(second).toEqual(first);
    server.use(publicListsOf(0));
    now.mockReturnValue(300999);
    expect(await sitemap()).toEqual(first.slice(0, -1));
    expect(walks).toBe(1);
    now.mockReturnValue(301000);
    await sitemap();
    expect(walks).toBe(2);
  });

  it("retries a failed catalog walk immediately and discards malformed list responses", async () => {
    server.use(catalogOf(250, 1));
    await expectStaticRoutesOnly();
    server.use(catalogOf(1));
    expect(await sitemap()).toHaveLength(3);
    server.use(http.get(`${API}/api/v1/public-lists`, () => HttpResponse.json(list([{}]))));
    await expectStaticRoutesOnly();
  });

  it("does not cache a catalog missing the optional release years endpoint", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    server.use(
      catalogOf(1),
      http.get(`${API}/api/v1/release-years`, () => HttpResponse.error()),
    );
    expect(await sitemap()).toHaveLength(3);
    server.use(
      http.get(`${API}/api/v1/release-years`, () =>
        HttpResponse.json(list([{ year: 1959, song_count: 1 }])),
      ),
    );
    expect(await sitemap()).toContainEqual({ url: `${ORIGIN}/years/1959` });
  });

  it("retries malformed release years without caching broken archive addresses", async () => {
    server.use(
      catalogOf(1),
      http.get(`${API}/api/v1/release-years`, () => HttpResponse.json(list([{}]))),
    );
    await expectStaticRoutesOnly();
    server.use(http.get(`${API}/api/v1/release-years`, () => HttpResponse.json(list([]))));
    expect(await sitemap()).toHaveLength(3);
  });

  it("lists one archive per populated decade and year", async () => {
    server.use(
      catalogOf(0),
      http.get(`${API}/api/v1/release-years`, () =>
        HttpResponse.json(
          list([
            { year: 1958, song_count: 1 },
            { year: 1959, song_count: 3 },
            { year: 1960, song_count: 2 },
          ]),
        ),
      ),
    );
    expect((await sitemap()).map((entry) => entry.url)).toEqual(
      [
        "/",
        "/catalog",
        "/decades/1950",
        "/years/1958",
        "/years/1959",
        "/decades/1960",
        "/years/1960",
      ].map((path) => ORIGIN + path),
    );
  });
  it("lists the catalog, each genre's and person's page, every song and every public list", async () => {
    server.use(catalogOf(1), publicListsOf(1), creditedPeopleOf(1), genresOf([rempetiko, unsung]));

    // The genre on no song is left out: its page is an empty catalog.
    expect(await sitemap()).toEqual([
      { url: `${ORIGIN}/` },
      { url: `${ORIGIN}/catalog` },
      { url: `${ORIGIN}/people` },
      { url: `${ORIGIN}/performers` },
      { url: `${ORIGIN}/composers` },
      { url: `${ORIGIN}/lyricists` },
      { url: `${ORIGIN}/genres/rempetiko` },
      { url: `${ORIGIN}/artists/artist-0` },
      { url: `${ORIGIN}/songs/song-0`, lastModified: "2024-05-05T00:00:00Z" },
      { url: `${ORIGIN}/lists/list-0`, lastModified: "2024-06-06T00:00:00Z" },
    ]);
  });

  // The two are built by one helper each, and this is what says they agree:
  // every catalog page listed is the address its own route names canonical,
  // not a duplicate of it, and not one the route marks noindex.
  it("lists each catalog page under the canonical its route declares", async () => {
    server.use(
      catalogOf(0),
      creditedPeopleOf(2),
      genresOf([rempetiko, laiko]),
      http.get(`${API}/api/v1/people/by-slug/:slug`, ({ params }) =>
        HttpResponse.json(makePerson({ slug: String(params.slug), song_count: 3 })),
      ),
    );

    const landing = (await sitemap()).filter(({ url }) => {
      const parsed = new URL(url);
      return parsed.pathname.startsWith("/genres/") || parsed.pathname.startsWith("/artists/");
    });
    expect(landing).toHaveLength(4);

    for (const { url } of landing) {
      const parsed = new URL(url);
      const searchParams = Promise.resolve(Object.fromEntries(parsed.searchParams));
      const metadata = parsed.pathname.startsWith("/artists/")
        ? await artistMetadata({
            params: Promise.resolve({ slug: parsed.pathname.slice("/artists/".length) }),
            searchParams,
          })
        : await genreMetadata({
            params: Promise.resolve({ slug: parsed.pathname.slice("/genres/".length) }),
            searchParams,
          });
      expect(`${ORIGIN}${metadata.alternates?.canonical}`).toBe(url);
      expect(metadata).not.toHaveProperty("robots", expect.anything());
    }
  });

  it("walks past the first page rather than stopping at the API's limit", async () => {
    server.use(catalogOf(250), publicListsOf(150), creditedPeopleOf(150));

    const entries = await sitemap();

    // Every person, song and list, in order, and each one once.
    expect(entries).toHaveLength(556);
    expect(entries[155]).toEqual({ url: `${ORIGIN}/artists/artist-149` });
    expect(entries[405]).toEqual({
      url: `${ORIGIN}/songs/song-249`,
      lastModified: "2024-05-05T00:00:00Z",
    });
    expect(entries.at(-1)).toEqual({
      url: `${ORIGIN}/lists/list-149`,
      lastModified: "2024-06-06T00:00:00Z",
    });
    expect(new Set(entries.map((entry) => entry.url)).size).toBe(556);
  });

  it("bounds concurrent address reads and keeps the pages in order", async () => {
    let active = 0;
    let peak = 0;
    server.use(
      http.get(`${API}/api/v1/song-addresses`, async ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"));
        active++;
        peak = Math.max(peak, active);
        await new Promise((resolve) => setTimeout(resolve, offset === 100 ? 10 : 0));
        active--;
        return HttpResponse.json(
          list(
            Array.from({ length: 100 }, (_, i) => ({
              slug: `song-${offset + i}`,
              updated_at: "2024-05-05T00:00:00Z",
            })),
            { limit: 100, offset, total: 600 },
          ),
        );
      }),
    );
    const entries = await sitemap();
    expect(peak).toBeLessThanOrEqual(2);
    expect(entries.slice(2).map((entry) => entry.url)).toEqual(
      Array.from({ length: 600 }, (_, i) => `${ORIGIN}/songs/song-${i}`),
    );
  });

  it("follows song cursors without fetching a total or an extra page", async () => {
    const cursors: (string | null)[] = [];
    server.use(
      http.get(`${API}/api/v1/song-addresses`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        cursors.push(cursor);
        return HttpResponse.json({
          data: [{ slug: `song-${cursors.length}`, updated_at: "2024-05-05T00:00:00Z" }],
          next: cursor === "start" ? personId(1) : "",
        });
      }),
    );
    expect((await sitemap()).slice(2).map((entry) => entry.url)).toEqual([
      `${ORIGIN}/songs/song-1`,
      `${ORIGIN}/songs/song-2`,
    ]);
    expect(cursors).toEqual(["start", personId(1)]);
  });

  it("restarts in offset order if a later page reaches an older API", async () => {
    const song = (slug: string) => ({ slug, updated_at: "2024-05-05T00:00:00Z" });
    const cursors: (string | null)[] = [];
    server.use(
      http.get(`${API}/api/v1/song-addresses`, ({ request }) => {
        const cursor = new URL(request.url).searchParams.get("cursor");
        cursors.push(cursor);
        if (cursor === "start")
          return HttpResponse.json({ data: [song("second")], next: personId(1) });
        return HttpResponse.json(list([song("first"), song("second")]));
      }),
    );
    expect((await sitemap()).slice(2).map((entry) => entry.url)).toEqual([
      `${ORIGIN}/songs/first`,
      `${ORIGIN}/songs/second`,
    ]);
    expect(cursors).toEqual(["start", personId(1), null]);
  });

  it("discards a walk when the next cursor stops advancing", async () => {
    server.use(
      http.get(`${API}/api/v1/song-addresses`, () =>
        HttpResponse.json({
          data: [{ slug: "first", updated_at: "2024-05-05T00:00:00Z" }],
          next: personId(1),
        }),
      ),
    );
    await expectStaticRoutesOnly();
  });

  it("falls back when a page hangs", async () => {
    shortenReadBudget();
    server.use(hanging(`${API}/api/v1/song-addresses`));
    await expectStaticRoutesOnly();
  });

  it("answers with the static routes alone when the API cannot be reached", async () => {
    server.use(http.get(`${API}/api/v1/song-addresses`, () => HttpResponse.error()));

    await expectStaticRoutesOnly();
  });

  it("keeps nothing from a walk that failed part-way", async () => {
    // The first page arrives and the rest fail; a partial sitemap must not ship.
    server.use(catalogOf(250, 1));

    await expectStaticRoutesOnly();
  });

  // The songs all arrive, and still nothing ships: a sitemap with every song
  // and no list reads as a catalog with no public lists.
  it("keeps no songs when the lists' walk failed part-way", async () => {
    server.use(catalogOf(1), publicListsOf(150, 1));

    await expectStaticRoutesOnly();
  });

  // Every song and half the people reads as half the artists having no page.
  it("keeps no songs when the people's walk failed part-way", async () => {
    server.use(catalogOf(1), creditedPeopleOf(150, 1));

    await expectStaticRoutesOnly();
  });

  it("keeps no songs when the genres could not be read", async () => {
    server.use(
      catalogOf(1),
      http.get(`${API}/api/v1/genres`, () => HttpResponse.error()),
    );

    await expectStaticRoutesOnly();
  });

  it("refuses a catalog whose songs carry no address", async () => {
    // An API older than migration 000010 omits the field; `songHref` would
    // build `/songs/undefined` for every song.
    server.use(http.get(`${API}/api/v1/song-addresses`, () => HttpResponse.json(list([{}]))));

    await expectStaticRoutesOnly();
  });

  it("refuses a genre with no slug", async () => {
    server.use(catalogOf(1), genresOf([{ ...rempetiko, slug: "" }]));

    await expectStaticRoutesOnly();
  });

  it("refuses a person with no id", async () => {
    server.use(
      catalogOf(1),
      http.get(`${API}/api/v1/credited-people`, () => HttpResponse.json(list([{}]))),
    );

    await expectStaticRoutesOnly();
  });
});

/**
 * A failed walk yields the static routes and a logged cause; the log is the
 * route's only report, so it is asserted (and silenced).
 */
async function expectStaticRoutesOnly() {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sitemap()).toEqual([{ url: `${ORIGIN}/` }]);
  expect(logged).toHaveBeenCalled();
}

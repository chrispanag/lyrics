import { HttpResponse, http } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { CreditedPerson, Genre, PublicList } from "@/lib/types";
import { API, list, makeGenre, makePerson } from "@/test/handlers";
import { hanging, shortenReadBudget } from "@/test/readBudget";
import { server } from "@/test/server";

import { generateMetadata as artistMetadata } from "./(shell)/(plain)/artists/[slug]/page";
import { generateMetadata as genreMetadata } from "./(shell)/(plain)/genres/[slug]/page";
import sitemap from "./sitemap";
vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

const ORIGIN = "https://songfolio.live";

const personId = (index: number) => `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;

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

function genresOf(genres: Genre[]) {
  return http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(genres)));
}

const rempetiko = makeGenre({ song_count: 4 });
const laiko = makeGenre({ id: "genre-2", name: "Λαϊκό", slug: "laiko", song_count: 1 });
const { song_count: _, ...unsung } = makeGenre({ id: "genre-3", name: "Κενό", slug: "keno" });

beforeEach(() => server.use(publicListsOf(0), creditedPeopleOf(0), genresOf([])));

describe("sitemap", () => {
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
    server.use(catalogOf(250, 1));

    await expectStaticRoutesOnly();
  });

  it("keeps no songs when the lists' walk failed part-way", async () => {
    server.use(catalogOf(1), publicListsOf(150, 1));

    await expectStaticRoutesOnly();
  });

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

async function expectStaticRoutesOnly() {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  expect(await sitemap()).toEqual([{ url: `${ORIGIN}/` }]);
  expect(logged).toHaveBeenCalled();
}

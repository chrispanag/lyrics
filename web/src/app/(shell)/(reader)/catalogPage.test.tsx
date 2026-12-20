// @vitest-environment node

import { HttpResponse, http } from "msw";
import type { ReactElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { keys } from "@/api/hooks";
import { SongsPane } from "@/routes/SongsPane";
import { catalogGenres, catalogSongs, rempetiko } from "@/test/catalog";
import { API, apiError, list, makePerson, makeSong, notFound } from "@/test/handlers";
import { server } from "@/test/server";
import { hanging, shortenReadBudget } from "@/test/readBudget";
import { handover, structuredData } from "@/test/serverTree";
import { TestProviders } from "@/test/TestProviders";

import CatalogPage, { generateMetadata } from "./catalogPage";

/*
 * Pins the catalog route's wiring: the reads handed to the page under the keys
 * its hooks use, the page surviving an API that cannot answer, which views are
 * indexable and under what address, and the WebSite JSON-LD. The async
 * component is called and its tree inspected, then rendered to a string the
 * way the server sends it. Under Node: this module is server code.
 */

// A real id: the route asks the API about nothing else.
const PERSON = makePerson({ id: "a5ec6a45-541c-4b8f-b3a0-c8ac8aa57e81", song_count: 12 });

const props = (search: Record<string, string | string[]> = {}) => ({
  searchParams: Promise.resolve(search),
});

/** Each handed-over entry's key, beside its data and when it was read. */
function entries(tree: ReactElement) {
  return (handover(tree)?.props.state?.queries ?? []).map(({ queryKey, state }) => ({
    queryKey,
    data: state.data,
    updatedAt: state.dataUpdatedAt,
  }));
}

/** Renders the route's tree at an address, as the server sends it. */
async function html(search: Record<string, string>) {
  const tree = await CatalogPage(props(search));
  const route = `/?${new URLSearchParams(search)}`;
  return renderToString(
    <TestProviders locale="el" route={route}>
      {tree}
    </TestProviders>,
  );
}

afterEach(() => vi.restoreAllMocks());

beforeEach(() =>
  server.use(
    http.get(`${API}/api/v1/songs`, () => HttpResponse.json(list(catalogSongs))),
    http.get(`${API}/api/v1/genres`, () =>
      HttpResponse.json(list(catalogGenres.map((g) => ({ ...g, song_count: 41 })))),
    ),
    http.get(`${API}/api/v1/people/:id`, ({ params }) =>
      params.id === PERSON.id ? HttpResponse.json(PERSON) : notFound("Person not found."),
    ),
  ),
);

describe("the catalog's server render", () => {
  it("hands the page its reads, keyed as its hooks key them", async () => {
    const before = Date.now();
    const tree = await CatalogPage(
      props({ person: PERSON.id, sort: "title", genre_slug: "rempetiko" }),
    );

    expect(handover(tree)?.props.children.type).toBe(SongsPane);
    // Written out rather than derived: deriving it here would pass whatever
    // the route derived.
    expect(entries(tree).map((entry) => entry.queryKey)).toEqual(
      expect.arrayContaining([
        keys.songPages({
          person: PERSON.id,
          genre_slug: "rempetiko",
          sort: "title",
          limit: 20,
        }),
        keys.genres(),
        keys.person(PERSON.id),
      ]),
    );
    expect(entries(tree)).toHaveLength(3);
    // Fresh reads, stamped as such, so the browser does not ask again on load.
    for (const entry of entries(tree)) expect(entry.updatedAt).toBeGreaterThanOrEqual(before);
  });

  it("asks for no person when the address names none", async () => {
    const tree = await CatalogPage(props({ q: "θάλασσα" }));

    expect(entries(tree).map((entry) => entry.queryKey)).toEqual([
      keys.songPages({ q: "θάλασσα", sort: "relevance", limit: 20 }),
      keys.genres(),
    ]);
  });

  // What a crawler, an agent or a reader before any JavaScript gets: the songs
  // themselves, linked, and the view named — which only happens if the page's
  // hooks found the entries under the keys they were handed under.
  it("sends a person's songs, linked, under a title naming them", async () => {
    const page = await html({ person: PERSON.id });

    expect(page).toContain(`<title>${PERSON.name} – Τραγούδια και στίχοι — Songfolio</title>`);
    for (const song of catalogSongs) {
      expect(page).toContain(song.title);
      // The person's filter stays on the song, so the list beside it is still theirs.
      expect(page).toContain(`href="/songs/${song.slug}?person=${PERSON.id}"`);
    }
    // The chip names the person rather than standing in with "Artist".
    expect(page).toMatch(new RegExp(`>${PERSON.name}<`));
    expect(page).toContain("5 τραγούδια");
    expect(page).not.toContain("Αναζήτηση…");
  });

  it("names a genre's view by the genre", async () => {
    expect(await html({ genre_slug: "rempetiko", sort: "title" })).toContain(
      "<title>Ρεμπέτικο – Στίχοι τραγουδιών — Songfolio</title>",
    );
  });

  it("loads only the selected introduction for the page and its metadata", async () => {
    const ids: string[] = [];
    const description = "Selected introduction";
    server.use(
      http.get(`${API}/api/v1/genres/:id/description`, ({ params }) => {
        ids.push(String(params.id));
        return HttpResponse.json({ description });
      }),
    );
    expect(await html({})).not.toContain(description);
    await generateMetadata(props({ q: "jazz", genre_slug: rempetiko.slug }));
    expect(ids).toEqual([]);
    const search = { genre_slug: rempetiko.slug, sort: "title" };
    expect(await html(search)).toContain(description);
    expect((await generateMetadata(props(search))).description).toBe(description);
    expect(ids).toEqual([rempetiko.id, rempetiko.id]);
  });

  it("names a search by its query", async () => {
    expect(await html({ q: "θάλασσα" })).toContain(
      "<title>Αναζήτηση για «θάλασσα» — Songfolio</title>",
    );
  });

  it("serves the page, with nothing handed over, when the API cannot answer", async () => {
    server.use(
      http.get(`${API}/api/v1/songs`, () => HttpResponse.error()),
      http.get(`${API}/api/v1/genres`, () => apiError(500, "internal", "Something broke.")),
      http.get(`${API}/api/v1/people/:id`, () => HttpResponse.error()),
    );

    const tree = await CatalogPage(props({ person: PERSON.id }));

    // The browser asks again and says so in its own words; never a 500 here.
    expect(handover(tree)?.props.children.type).toBe(SongsPane);
    expect(entries(tree)).toEqual([]);
    // An outage is no reason to deindex the person's page.
    expect((await generateMetadata(props({ person: PERSON.id }))).alternates?.canonical).toBe(
      `/?person=${PERSON.id}`,
    );
  });

  it("gives up on an API that hangs rather than fails, within its budget", async () => {
    shortenReadBudget();
    server.use(hanging(`${API}/api/v1/songs`));

    const tree = await CatalogPage(props());

    // The songs read gave up and is not handed over; the genres still are.
    expect(entries(tree).map((entry) => entry.queryKey)).toEqual([keys.genres()]);
  });

  it("keeps an unread person's canonical in the one spelling the API answers with", async () => {
    server.use(http.get(`${API}/api/v1/people/:id`, () => HttpResponse.error()));
    const shouted = PERSON.id.toUpperCase().replaceAll("-", "");

    const metadata = await generateMetadata(props({ person: shouted }));

    expect(metadata.alternates?.canonical).toBe(`/?person=${PERSON.id}`);
  });

  it("describes the site as the WebSite a search engine names results by", async () => {
    const body = structuredData(await CatalogPage(props())) ?? "";

    expect(JSON.parse(body)).toMatchObject({ "@type": "WebSite", url: "https://songfolio.live/" });
    // jsonLd.test.ts pins the escaping; this pins that the page uses it.
    expect(body).not.toContain("<");
  });
});

describe("what the catalog tells a crawler", () => {
  const NOINDEX = { index: false, follow: true };

  it("is the canonical home, described as the site", async () => {
    const metadata = await generateMetadata(props());

    // A metadata title would win `document.title` and never change again.
    expect(metadata).not.toHaveProperty("title");
    expect(metadata).not.toHaveProperty("robots");
    expect(metadata.alternates?.canonical).toBe("/");
    // A route's openGraph replaces the layout's, so these must be restated.
    expect(metadata.openGraph).toMatchObject({
      siteName: "Songfolio",
      title: "Στίχοι ελληνικών τραγουδιών",
      locale: "el_GR",
      url: "/",
    });
    expect(metadata.openGraph?.images).toBeDefined();
    expect(metadata.description).toMatch(/στίχους ελληνικών τραγουδιών/);
    expect(metadata.openGraph?.description).toBe(metadata.description);
    const home = await html({});
    expect(home.match(/<title>/g)).toHaveLength(1);
    expect(home).toContain("<title>Στίχοι ελληνικών τραγουδιών — Songfolio</title>");
  });

  it.each([
    [{}, "/"],
    [{ person: PERSON.id }, `/?person=${PERSON.id}`],
  ] as const)("links through server-rendered pages of %s", async (filter, base) => {
    const songs = Array.from({ length: 41 }, (_, i) =>
      makeSong({ id: String(i), slug: `nth-${i}`, title: `Title ${i}` }),
    );
    server.use(
      http.get(`${API}/api/v1/songs`, ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"));
        return HttpResponse.json(list(songs.slice(offset, offset + 20), { total: 41, offset }));
      }),
    );
    const address = base === "/" ? "/?page=" : `${base}&page=`;
    const href = address.replace("&", "&amp;");
    const first = await html(filter);
    expect(first).toContain(`href="${href}2"`);
    expect(first).not.toContain("Προηγούμενη σελίδα");
    const second = await html({ ...filter, page: "2" });
    expect(second).toContain("/songs/nth-20");
    expect(second).not.toContain("/songs/nth-19");
    expect(second).toContain(`href="${base}" rel="prev"`);
    expect(second).toContain(`href="${href}3" rel="next"`);
    const metadata = await generateMetadata(props({ ...filter, page: "2" }));
    expect(metadata.alternates?.canonical).toBe(`${address}2`);
    expect(metadata.openGraph?.title).toMatch(/– Σελίδα 2$/);
    expect(second).toContain(`<title>${metadata.openGraph?.title} — Songfolio</title>`);
    expect(metadata.description).toMatch(/^Σελίδα 2\./);
    const last = await html({ ...filter, page: "3" });
    expect(last).toContain("/songs/nth-40");
    expect(last).not.toContain("Επόμενη σελίδα");
    await expect(CatalogPage(props({ ...filter, page: "4" }))).rejects.toThrow(/404/);
  });

  it("redirects old artist links and keeps additional filters available", async () => {
    server.use(
      http.get(`${API}/api/v1/people/:id`, () =>
        HttpResponse.json({ ...PERSON, slug: "mikis-theodorakis", song_count: 28 }),
      ),
    );
    await expect(CatalogPage(props({ person: PERSON.id, page: "2" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/artists/mikis-theodorakis?page=2;308"),
    });
    expect(
      (await generateMetadata(props({ person: PERSON.id, sort: "title" }))).alternates?.canonical,
    ).toBe("/artists/mikis-theodorakis");
    await expect(CatalogPage(props({ person: PERSON.id, language: "el" }))).resolves.toBeDefined();
  });

  it("redirects the first page without dropping filters", async () => {
    await expect(CatalogPage(props({ genre_slug: "laiko", page: "1" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/?genre_slug=laiko;308"),
    });
  });

  it.each(["0", "-2", "2.5", "1e10", "999999999999999999"])("rejects page %s", async (page) => {
    await expect(CatalogPage(props({ page }))).rejects.toThrow(/404/);
  });

  it("makes a person's songs a page of their own, whatever the order", async () => {
    const metadata = await generateMetadata(props({ person: PERSON.id, sort: "title" }));

    expect(metadata).not.toHaveProperty("robots");
    // The sort is folded in: the same songs, reordered, are the same page.
    expect(metadata.alternates?.canonical).toBe(`/?person=${PERSON.id}`);
    expect(metadata.description).toContain(`${PERSON.name} – 12 τραγούδια`);
    expect(metadata.openGraph).toMatchObject({
      title: `${PERSON.name} – Τραγούδια και στίχοι`,
      url: `/?person=${PERSON.id}`,
    });
  });

  it("uses the singular for one song", async () => {
    server.use(
      http.get(`${API}/api/v1/people/:id`, () => HttpResponse.json({ ...PERSON, song_count: 1 })),
    );
    const metadata = await generateMetadata(props({ person: PERSON.id }));
    expect(metadata.description).toContain("1 τραγούδι.");
  });

  it("makes a genre's songs a page of their own", async () => {
    const metadata = await generateMetadata(props({ genre_slug: "laiko" }));

    expect(metadata).not.toHaveProperty("robots");
    expect(metadata.alternates?.canonical).toBe("/genres/laiko");
    await expect(CatalogPage(props({ genre_slug: "laiko", page: "2" }))).rejects.toMatchObject({
      digest: expect.stringContaining("/genres/laiko?page=2;308"),
    });
    expect(metadata.openGraph?.title).toBe("Λαϊκό – Στίχοι τραγουδιών");
  });

  it.each([
    ["a search", { q: "θάλασσα" }],
    ["a language", { language: "el" }],
    ["a combination of filters", { person: PERSON.id, genre_slug: "laiko" }],
    ["a person the API does not know", { person: "3f2504e0-4f89-11d3-9a0c-0305e82c3301" }],
    ["a person id the API could not parse", { person: "person-1" }],
    ["a genre the API does not know", { genre_slug: "no-such-genre" }],
  ])("keeps %s out of the index, without a canonical to contradict it", async (_, search) => {
    const metadata = await generateMetadata(props(search));

    expect(metadata.robots).toEqual(NOINDEX);
    expect(metadata).not.toHaveProperty("alternates");
    expect(metadata.openGraph).not.toHaveProperty("url");
  });

  it("does not take a person's id for a name it could not read", async () => {
    server.use(http.get(`${API}/api/v1/people/:id`, () => HttpResponse.error()));

    const metadata = await generateMetadata(props({ person: PERSON.id }));

    expect(metadata).not.toHaveProperty("description");
    expect(metadata.openGraph?.title).toBe("Songfolio");
  });
});

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

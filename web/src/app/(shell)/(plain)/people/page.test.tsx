// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

import CatalogIndex, { generateMetadata as getCatalogMetadata } from "../catalog/page";
import { API, list, makeGenre, makePerson } from "@/test/handlers";
import { server } from "@/test/server";

import PeoplePage, { generateMetadata as peopleMetadata } from "./page";
import Performers, { generateMetadata as performers } from "../performers/page";
import Composers, { generateMetadata as composers } from "../composers/page";
import Lyricists, { generateMetadata as lyricists } from "../lyricists/page";

const peopleApi = `${API}/api/v1/people`;

describe("catalog directories in the server HTML", () => {
  it("links to the directory and every populated genre without needing the filter sheet", async () => {
    const genres = [
      makeGenre({ song_count: 7 }),
      makeGenre({ id: "2", name: "Pop", slug: "pop", song_count: 1 }),
      makeGenre({ id: "3", name: "Empty", slug: "empty" }),
    ];
    server.use(http.get(`${API}/api/v1/genres`, () => HttpResponse.json(list(genres))));
    const html = renderToStaticMarkup(await CatalogIndex());
    const catalogMetadata = await getCatalogMetadata();
    expect(html).toContain("<title>Κατάλογος ελληνικών τραγουδιών — Songfolio</title>");
    expect(catalogMetadata.openGraph).toMatchObject({
      locale: "el_GR",
      title: "Κατάλογος ελληνικών τραγουδιών",
      description: catalogMetadata.description,
      url: "/catalog",
    });
    expect(catalogMetadata.description).toContain("δεκαετία");
    for (const href of ["/people", "/performers", "/composers", "/lyricists"]) {
      expect(html).toContain(`href="${href}"`);
    }
    expect(html).toContain('href="/genres/rempetiko"');
    expect(html).toContain('href="/genres/pop"');
    expect(html).not.toContain("/genres/empty");
  });

  it.each([
    ["performer", "Ερμηνευτές", Performers, performers],
    ["composer", "Συνθέτες", Composers, composers],
    ["lyricist", "Στιχουργοί", Lyricists, lyricists],
  ] as const)(
    "filters the %s directory and redirects old links",
    async (role, label, Directory, generate) => {
      const metadata = await generate();
      const href = `/${role}s`;
      await expect(PeoplePage({ searchParams: Promise.resolve({ role }) })).rejects.toMatchObject({
        digest: expect.stringContaining(`${href};308`),
      });
      await expect(
        PeoplePage({ searchParams: Promise.resolve({ role, page: "2" }) }),
      ).rejects.toMatchObject({
        digest: expect.stringContaining(`${href}?page=2;308`),
      });
      server.use(
        http.get(peopleApi, ({ request }) => {
          expect(new URL(request.url).searchParams.get("role")).toBe(role);
          return HttpResponse.json(
            list([makePerson({ name: "Alice", slug: "alice", song_count: 7, role_song_count: 2 })]),
          );
        }),
      );
      expect(metadata.alternates.canonical).toBe(href);
      expect(metadata.openGraph).toMatchObject({
        locale: "el_GR",
        title: expect.stringContaining(label),
        description: metadata.description,
        url: href,
      });
      expect(metadata.description).toMatch(/\p{Script=Greek}/u);
      const html = renderToStaticMarkup(await Directory());
      expect(html).toContain(`<title>${metadata.openGraph.title} — Songfolio</title>`);
      expect(html).toContain('href="/artists/alice"');
      expect(html).toContain("2 τραγούδια");
      expect(html).not.toContain("7 τραγούδια");
      expect(html).toContain(`href="${href}" aria-current="page"`);
      expect(html).toContain('href="/people"');
    },
  );
  it("keeps the combined directory for unknown or repeated roles", async () => {
    expect((await peopleMetadata()).openGraph).toMatchObject({
      title: "Ερμηνευτές, συνθέτες και στιχουργοί",
      locale: "el_GR",
      url: "/people",
    });
    server.use(http.get(peopleApi, () => HttpResponse.json(list([]))));
    for (const role of ["unknown", ["composer", "lyricist"]]) {
      expect(
        renderToStaticMarkup(await PeoplePage({ searchParams: Promise.resolve({ role }) })),
      ).toContain("Καλλιτέχνες και δημιουργοί");
    }
  });

  it("combines all API pages into one alphabetical index with counts and canonical links", async () => {
    const people = [
      makePerson({ id: "first", name: "Άρης", song_count: 1 }),
      ...Array.from({ length: 98 }, () => makePerson({ name: "Uncredited" })),
      makePerson({ id: "second", name: "Alice", song_count: 2 }),
      makePerson({ id: "last", name: "Αλέξης", song_count: 3 }),
    ];
    server.use(
      http.get(peopleApi, ({ request }) => {
        const offset = Number(new URL(request.url).searchParams.get("offset"));
        return HttpResponse.json(
          list(people.slice(offset, offset + 100), { limit: 100, offset, total: people.length }),
        );
      }),
    );

    const html = renderToStaticMarkup(await PeoplePage({ searchParams: Promise.resolve({}) }));
    expect(html).toContain("Ερμηνευτές, συνθέτες και στιχουργοί — Songfolio");
    expect(html).toContain('href="/catalog"');
    expect(html).toContain('href="#letter-Α"');
    expect(html).toContain('href="#letter-A"');
    expect(html).not.toContain('href="#letter-Ά"');
    expect(html).not.toContain("Uncredited");
    expect(html).toMatch(
      /href="\/\?person=last".*Αλέξης.*3 τραγούδια.*href="\/\?person=first".*Άρης.*1 τραγούδι</,
    );
    expect(html).toMatch(/href="\/\?person=second".*Alice.*2 τραγούδια/);
  });

  it("reads just the requested page and links letters across page boundaries", async () => {
    const calls: string[] = [];
    server.use(
      http.get(peopleApi, ({ request }) => {
        const query = new URL(request.url).searchParams;
        calls.push(query.get("offset") ?? "");
        expect(query.get("directory")).toBe("1");
        expect(query.get("role")).toBe("composer");
        return HttpResponse.json({
          ...list(
            [
              makePerson({ name: "Άννα", song_count: 1 }),
              makePerson({ name: "Bert", song_count: 2 }),
            ],
            { limit: 100, offset: 100, total: 102 },
          ),
          letters: [
            { letter: "Α", count: 101 },
            { letter: "B", count: 1 },
          ],
        });
      }),
    );
    const props = { searchParams: Promise.resolve({ page: "2" }) };
    const html = renderToStaticMarkup(await Composers(props));
    expect(calls).toEqual(["100"]);
    expect(html).toContain('href="/composers#letter-Α"');
    expect(html).toContain('href="#letter-B"');
    expect(html).toContain('rel="prev"');
    expect(html).not.toContain('rel="next"');
    expect(html).toMatch(/id="letter-Α".*Άννα.*id="letter-B".*Bert/);
    expect((await composers(props)).alternates.canonical).toBe("/composers?page=2");
  });

  it("links to the next page and letters starting there without rendering their rows", async () => {
    server.use(
      http.get(peopleApi, () =>
        HttpResponse.json({
          ...list(
            Array.from({ length: 100 }, (_, i) =>
              makePerson({ id: String(i), name: `Anna ${i}`, song_count: 1 }),
            ),
            { limit: 100, offset: 0, total: 101 },
          ),
          letters: [
            { letter: "A", count: 100 },
            { letter: "B", count: 1 },
          ],
        }),
      ),
    );
    const html = renderToStaticMarkup(await Performers());
    expect(html).toContain('href="/performers?page=2#letter-B"');
    expect(html).not.toContain('id="letter-B"');
    expect(html).toContain('rel="next"');
    expect(html).not.toContain('rel="prev"');
  });

  it.each(["0", "2", "9999999999999999"])(
    "rejects invalid or absent directory page %s",
    async (page) => {
      server.use(http.get(peopleApi, () => HttpResponse.json({ ...list([]), letters: [] })));
      await expect(Lyricists({ searchParams: Promise.resolve({ page }) })).rejects.toMatchObject({
        digest: expect.stringContaining("404"),
      });
    },
  );

  it("shows a role-specific empty directory", async () => {
    server.use(http.get(peopleApi, () => HttpResponse.json({ ...list([]), letters: [] })));
    expect(renderToStaticMarkup(await Lyricists())).not.toContain('id="alphabet"');
  });

  it("distinguishes an empty catalog from a failed read", async () => {
    server.use(http.get(peopleApi, () => HttpResponse.json(list([]))));
    expect(renderToStaticMarkup(await PeoplePage({ searchParams: Promise.resolve({}) }))).toContain(
      "Δεν έχουν καταχωριστεί ακόμη συντελεστές τραγουδιών.",
    );

    server.use(http.get(peopleApi, () => HttpResponse.error()));
    await expect(PeoplePage({ searchParams: Promise.resolve({}) })).rejects.toThrow();
  });
});

vi.mock("next/headers", () => ({ cookies: async () => ({ get: () => undefined }) }));

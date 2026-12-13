// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import { CatalogDirectoryLinks } from "@/components/CatalogDirectoryLinks";
import { API, list, makeGenre, makePerson } from "@/test/handlers";
import { server } from "@/test/server";

import PeoplePage, { metadata } from "./page";

const peopleApi = `${API}/api/v1/people`;

describe("catalog directories in the server HTML", () => {
  it("links to the directory and every populated genre without needing the filter sheet", () => {
    const genres = [
      makeGenre({ song_count: 7 }),
      makeGenre({ id: "2", name: "Pop", slug: "pop", song_count: 1 }),
      makeGenre({ id: "3", name: "Empty", slug: "empty" }),
    ];
    const html = renderToStaticMarkup(<CatalogDirectoryLinks genres={genres} />);
    expect(html).toContain(`href="${metadata.alternates.canonical}"`);
    expect(html).toContain('href="/?genre_slug=rempetiko">Ρεμπέτικο');
    expect(html).toContain('href="/?genre_slug=pop">Pop');
    expect(html).not.toContain("empty");
    expect(renderToStaticMarkup(<CatalogDirectoryLinks genres={undefined} />)).toContain(
      'href="/people"',
    );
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

    const html = renderToStaticMarkup(await PeoplePage());
    expect(html).toContain("Artists and writers — Songfolio");
    expect(html).toContain('href="/"');
    expect(html).toContain('href="#letter-Α"');
    expect(html).toContain('href="#letter-A"');
    expect(html).not.toContain('href="#letter-Ά"');
    expect(html).not.toContain("Uncredited");
    expect(html).toMatch(
      /href="\/\?person=last".*Αλέξης.*3 songs.*href="\/\?person=first".*Άρης.*1 song</,
    );
    expect(html).toMatch(/href="\/\?person=second".*Alice.*2 songs/);
  });

  it("distinguishes an empty catalog from a failed read", async () => {
    server.use(http.get(peopleApi, () => HttpResponse.json(list([]))));
    expect(renderToStaticMarkup(await PeoplePage())).toContain("No songs have credits yet.");

    server.use(http.get(peopleApi, () => HttpResponse.error()));
    await expect(PeoplePage()).rejects.toThrow();
  });
});

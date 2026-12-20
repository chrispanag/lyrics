// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it, vi } from "vitest";
import { API, list, makeSong } from "@/test/handlers";
import { server } from "@/test/server";
import Catalog from "./catalog/page";
import Decade, { generateMetadata as decadeMeta } from "./decades/[year]/page";
import Year, { generateMetadata as yearMeta } from "./years/[year]/page";
const props = (year: string, page?: string | string[]) => ({
  params: Promise.resolve({ year }),
  searchParams: Promise.resolve({ page }),
});
const endpoint = `${API}/api/v1/release-years`;
beforeEach(() =>
  server.use(
    http.get(endpoint, () =>
      HttpResponse.json(
        list([
          { year: 1961, song_count: 1 },
          { year: 1964, song_count: 24 },
        ]),
      ),
    ),
    http.get(`${API}/api/v1/songs`, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get("view")).toBe("card");
      expect(q.get("sort")).toBe("title");
      return HttpResponse.json(
        list(
          [makeSong({ title: `${q.get("year_from")}-${q.get("year_to")}-${q.get("offset")}` })],
          { total: 24 },
        ),
      );
    }),
  ),
);
it("groups years into linked decades and paginates only within the selected range", async () => {
  const catalog = renderToStaticMarkup(await Catalog());
  expect(catalog).toContain("/decades/1960");
  expect(catalog).toContain("25 τραγούδια");
  const html = renderToStaticMarkup(await Decade(props("1960")));
  for (const part of [
    "1960-1969-0",
    "/years/1961",
    "/years/1964",
    "/decades/1960?page=2",
    "/songs/thalassa-platia",
  ])
    expect(html).toContain(part);
  expect(html).not.toContain("/years/1962");
  expect((await decadeMeta(props("1960"))).description).toContain("1969");
});
it("links back to the decade and identifies the selected year and canonical page", async () => {
  const p = props("1964", "2");
  const html = renderToStaticMarkup(await Year(p));
  for (const part of ["1964-1964-20", "/decades/1960", 'aria-current="page"', 'href="/years/1964"'])
    expect(html).toContain(part);
  const meta = await yearMeta(p);
  expect(meta.alternates.canonical).toBe("/years/1964?page=2");
  expect(meta.openGraph.title).toContain("Σελίδα 2");
  expect((await yearMeta(props("1961"))).description).toContain("1 τραγούδι ");
});
it("rejects malformed, empty and out-of-range archives", async () => {
  for (const p of [
    props("196x"),
    props("1962"),
    props("1970"),
    props("1964", "3"),
    props("1964", ["1", "2"]),
  ])
    await expect(Year(p)).rejects.toThrow(/404/);
  await expect(Decade(props("1961"))).rejects.toThrow(/404/);
  await expect(Decade(props("1960", "1"))).rejects.toMatchObject({
    digest: expect.stringContaining("/decades/1960;308"),
  });
});
it("keeps the catalog available on a failed read without reporting missing years", async () => {
  server.use(http.get(endpoint, () => HttpResponse.error()));
  expect(renderToStaticMarkup(await Catalog())).not.toContain("/decades/");
  await expect(Year(props("1964"))).rejects.toThrow(/fetch/i);
});

let preference: string | undefined;
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => (preference ? { value: preference } : undefined) }),
}));
it("keeps English release pages, counts and previews consistent with the language cookie", async () => {
  preference = "en";
  try {
    const decade = renderToStaticMarkup(await Decade(props("1960")));
    expect(decade).toContain("Songs from the 1960s");
    expect(decade).toContain("Page 1 of 2");
    expect(decade).toContain("24 songs");
    const year = renderToStaticMarkup(await Year(props("1964", "2")));
    expect(year).toContain("1960s");
    expect(year).toContain("Songs from 1964 – Lyrics – Page 2");
    expect((await decadeMeta(props("1960"))).description).toContain(
      "25 songs released between 1960 and 1969",
    );
    expect((await yearMeta(props("1961"))).description).toContain("1 song released in 1961");
  } finally {
    preference = undefined;
  }
});

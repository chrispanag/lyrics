// @vitest-environment node
import { HttpResponse, http } from "msw";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, expect, it } from "vitest";
import { API, list, makeSong } from "@/test/handlers";
import { server } from "@/test/server";
import { ArchivePage } from "./ArchivePage";
import { archiveMetadata } from "./releaseArchive";
import Catalog from "./catalog/page";

function props(year: string, page?: string | string[]) {
  return { params: Promise.resolve({ year }), searchParams: Promise.resolve({ page }) };
}
beforeEach(() =>
  server.use(
    http.get(`${API}/api/v1/release-years`, () =>
      HttpResponse.json(
        list([
          { year: 1959, song_count: 6 },
          { year: 1960, song_count: 2 },
          { year: 1965, song_count: 20 },
          { year: 1971, song_count: 1 },
        ]),
      ),
    ),
    http.get(`${API}/api/v1/songs`, ({ request }) => {
      const q = new URL(request.url).searchParams;
      expect(q.get("sort")).toBe("title");
      expect(q.get("limit")).toBe("20");
      const title = ["year_from", "year_to", "offset"].map((key) => q.get(key)).join("/");
      return HttpResponse.json(list([makeSong({ title })], { total: 22 }));
    }),
  ),
);

it("links all decades, even sparse ones, and counts songs across years", async () => {
  const catalog = renderToStaticMarkup(await Catalog());
  expect(catalog).toContain('href="/decades/1970"');
  expect(catalog).toContain("22 songs");
  const html = renderToStaticMarkup(await ArchivePage({ kind: "decade", ...props("1960", "2") }));
  expect(html).toContain("1960/1969/20");
  expect(html).toContain('href="/years/1965"');
  expect(html).not.toContain('href="/years/1959"');
  expect(html).toContain('href="/decades/1960"');
  expect(html).toContain("Μίκης Θεοδωράκης");
  const meta = await archiveMetadata("decade", props("1960", "2"));
  expect(meta.alternates.canonical).toBe("/decades/1960?page=2");
  expect(meta.openGraph.title).toContain("Σελίδα 2");
  expect(meta.robots).toBeUndefined();
});

it("links across gaps and decade boundaries, filtering exactly one year", async () => {
  const html = renderToStaticMarkup(await ArchivePage({ kind: "year", ...props("1965") }));
  expect(html).toContain("1965/1965/0");
  for (const path of ["years/1960", "years/1971", "decades/1960", "songs/thalassa-platia"])
    expect(html).toContain(`href="/${path}"`);
  expect((await archiveMetadata("year", props("1965"))).robots).toBeUndefined();
});

it("keeps sparse archives and years duplicating their decade out of search", async () => {
  for (const year of ["1959", "1960", "1971"])
    expect((await archiveMetadata("year", props(year))).robots?.index).toBe(false);
  expect((await archiveMetadata("decade", props("1970"))).robots?.index).toBe(false);
});
it("redirects explicit page one and rejects empty, malformed or excessive requests", async () => {
  await expect(archiveMetadata("year", props("1965", "1"))).rejects.toMatchObject({
    digest: expect.stringContaining("/years/1965;308"),
  });
  await expect(archiveMetadata("decade", props("1965"))).rejects.toThrow(/404/);
  for (const input of [
    props("1961"),
    props("1965", "2"),
    props("1965", ["2", "3"]),
    props("1965x"),
    props("1920"),
  ])
    await expect(archiveMetadata("year", input)).rejects.toThrow(/404/);
});

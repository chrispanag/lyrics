// @vitest-environment node
import { expect, it, vi } from "vitest";
import { SITE_ORIGIN } from "@/lib/site";
import { GET } from "./route";

const load = vi.hoisted(() => vi.fn());
vi.mock("@/api/sitemap", () => ({ createSitemap: () => load }));

const read = (suffix = "") => GET(new Request(`${SITE_ORIGIN}/sitemap.xml${suffix}`));
const home = { url: `${SITE_ORIGIN}/` };

it("keeps a small sitemap at the root and escapes XML text", async () => {
  load.mockResolvedValue([
    home,
    { url: `${SITE_ORIGIN}/songs/a&b<"'>`, lastModified: "2025-01-02" },
  ]);
  const response = await read();
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toContain("application/xml");
  expect(response.headers.get("cache-control")).toBe("no-store");
  const body = await response.text();
  expect(body).toContain("<urlset ");
  expect(body).toContain("/songs/a&amp;b&lt;&quot;&apos;&gt;</loc><lastmod>2025-01-02</lastmod>");
});

it("indexes large catalogs and covers each URL once in order", async () => {
  const songs = Array.from({ length: 50001 }, (_, i) => ({ url: `${SITE_ORIGIN}/songs/${i}` }));
  load.mockResolvedValue(songs);
  const index = await (await read()).text();
  expect(index).toContain("<sitemapindex ");
  const links = Array.from(index.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]);
  expect(links).toEqual([1, 2].map((n) => `${SITE_ORIGIN}/sitemap.xml?part=${n}`));
  const parts = [];
  for (const link of links) {
    const body = await (await GET(new Request(String(link)))).text();
    expect(body).toContain("<urlset ");
    parts.push(...Array.from(body.matchAll(/<loc>(.*?)<\/loc>/g), (match) => match[1]));
  }
  expect(parts).toEqual(songs.map((song) => song.url));
  expect((await read("?part=3")).status).toBe(404);
  expect((await read("?part=0")).status).toBe(404);
});

it("splits long addresses before the byte limit even below the URL count limit", async () => {
  const entry = { url: `${SITE_ORIGIN}/songs/${"a".repeat(1500)}` };
  load.mockResolvedValue(Array(10000).fill(entry));
  expect(await (await read()).text()).toContain("<sitemapindex ");
});

it("asks crawlers to retry a failed walk even on a previously linked shard", async () => {
  load.mockResolvedValue([home]);
  const response = await read("?part=2");
  expect(response.status).toBe(503);
  expect(await response.text()).toContain(`<loc>${SITE_ORIGIN}/</loc>`);
});

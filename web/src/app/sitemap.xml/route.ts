import { createSitemap } from "@/api/sitemap";
import { SITE_ORIGIN } from "@/lib/site";

export const dynamic = "force-dynamic";
const sitemap = createSitemap();
const namespace = "http://www.sitemaps.org/schemas/sitemap/0.9";
const maxUrls = 40000;
const maxBytes = 50 * 1024 * 1024;

function escapeXml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

function xml(root: "urlset" | "sitemapindex", children: string, status = 200) {
  return new Response(
    `<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="${namespace}">\n${children}</${root}>\n`,
    {
      status,
      headers: { "Content-Type": "application/xml; charset=utf-8", "Cache-Control": "no-store" },
    },
  );
}

export async function GET(request: Request) {
  const part = new URL(request.url).searchParams.get("part");
  if (part !== null && !/^[1-9]\d*$/.test(part)) return new Response(null, { status: 404 });

  const entries = await sitemap();
  // Only a failed core read returns the homepage alone. Ask crawlers to
  // retry, including when they followed a previously published index.
  if (entries.length === 1) return xml("urlset", `<url><loc>${SITE_ORIGIN}/</loc></url>\n`, 503);

  // Count conservatively so we don't have to render every shard just to
  // produce the index. Each UTF-16 unit needs at most six escaped bytes.
  const starts = [0];
  let bytes = 256;
  let count = 0;
  for (const [i, entry] of entries.entries()) {
    const size = 64 + 6 * (entry.url.length + String(entry.lastModified ?? "").length);
    if (count === maxUrls || bytes + size > maxBytes) {
      starts.push(i);
      bytes = 256;
      count = 0;
    }
    bytes += size;
    count++;
  }

  if (part === null && starts.length > 1) {
    return xml(
      "sitemapindex",
      starts
        .map((_, i) => `<sitemap><loc>${SITE_ORIGIN}/sitemap.xml?part=${i + 1}</loc></sitemap>\n`)
        .join(""),
    );
  }
  const i = part === null ? 0 : Number(part) - 1;
  const start = starts[i];
  if (start === undefined) return new Response(null, { status: 404 });
  return xml(
    "urlset",
    entries
      .slice(start, starts[i + 1])
      .map(({ url, lastModified }) => {
        const date = lastModified ? `<lastmod>${escapeXml(String(lastModified))}</lastmod>` : "";
        return `<url><loc>${escapeXml(url)}</loc>${date}</url>\n`;
      })
      .join(""),
  );
}

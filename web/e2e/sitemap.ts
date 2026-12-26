import { expect, type APIRequestContext } from "@playwright/test";

// Keep all reads on the test host, including links in a sitemap index.
export async function sitemapUrls(request: APIRequestContext): Promise<URL[]> {
  async function read(path: string) {
    const response = await request.get(path);
    expect(response.status()).toBe(200);
    const xml = await response.text();
    const urls = Array.from(
      xml.matchAll(/<loc>([^<]+)<\/loc>/g),
      (match) => new URL(match[1] ?? ""),
    );
    return { urls, index: xml.includes("<sitemapindex") };
  }
  const root = await read("/sitemap.xml");
  if (!root.index) return root.urls;
  const urls: URL[] = [];
  for (const part of root.urls) {
    const page = await read(part.pathname + part.search);
    urls.push(...page.urls);
  }
  return urls;
}

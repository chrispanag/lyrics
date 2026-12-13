import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle, titleFace } from "@/components/textStyles";
import { SITE_ORIGIN } from "@/lib/site";

export const metadata = {
  description:
    "Search Songfolio’s song catalog, read credits and compare recordings with the free JSON API.",
  alternates: { canonical: "/developers" },
};

const example = "/api/v1/songs?q=θάλασσα&limit=5";

export default function Developers() {
  return (
    <Page width="form">
      <PageTitle name="Songfolio API documentation" />
      <article className="space-y-5 leading-relaxed wrap-anywhere">
        <header>
          <h1 className={pageTitle}>Songfolio API</h1>
          <p className="mt-2 text-fg-secondary">
            Search Greek and English songs, check credits and compare recordings. Public reads are
            free. No account or API key is required.
          </p>
        </header>
        <p>
          <a className={linkClasses()} href="/openapi.json">
            OpenAPI specification
          </a>{" "}
          ·{" "}
          <a className={linkClasses()} href="/llms.txt">
            Agent guide
          </a>
        </p>
        <h2 className={`${titleFace} text-2xl`}>Find a song</h2>
        <p>
          Try a Greek word for “sea”. This request returns up to five matches. You can omit accents
          and use a line you remember from the lyrics.
        </p>
        <pre className="whitespace-pre-wrap break-all rounded-compact border border-current/15 p-4 text-sm">
          <code>{`curl -G '${SITE_ORIGIN}/api/v1/songs' \\\n  --data-urlencode 'q=θάλασσα' -d 'limit=5'`}</code>
        </pre>
        <p>
          <a className={linkClasses()} href={example}>
            View the JSON response
          </a>
          . Pick a result from <code>data</code> and use its <code>slug</code> in{" "}
          <code>GET /api/v1/songs/{"{slug}"}</code>. The first recording comes first. Link readers
          to <code>/songs/{"{slug}"}</code> and credit the writers when quoting a short excerpt.
        </p>
        <h2 className={`${titleFace} text-2xl`}>Browse the catalog</h2>
        <p>
          All endpoints below use <code>/api/v1</code>. Search results include{" "}
          <code>meta.total</code>. Request the next page by increasing <code>offset</code> by the
          number of items returned. The default limit is 20 and the maximum is 100.
        </p>
        <dl className="space-y-4">
          {[
            [
              "GET /songs",
              "Combine q with language, genre_slug or person. Sort by title, relevance, popularity, newest or oldest.",
            ],
            [
              "GET /people",
              "Search by name with q. Filter by role to find a composer, lyricist or performer. Use /people/{id} to check one person.",
            ],
            ["GET /genres", "Look up the available genre names and slugs."],
            [
              "GET /lists/{id}",
              "Read a shared list in its owner’s order. A private list returns 404 to a guest.",
            ],
          ].map(([endpoint, description]) => (
            <div key={endpoint}>
              <dt className="font-mono text-sm font-medium">{endpoint}</dt>
              <dd className="text-fg-secondary">{description}</dd>
            </div>
          ))}
        </dl>
        <h2 className={`${titleFace} text-2xl`}>Authentication and errors</h2>
        <p>
          Use anonymous requests for public data. In the signed-in app, a verified owner can read
          their own lists at <code>GET /api/v1/lists</code> with a Prelude bearer token. Keep
          session tokens private.
        </p>
        <p>
          Check <code>error.code</code> and <code>error.message</code> on failure. For a 400, check
          the filters. For a 404, check the slug or UUID. Send one request at a time and pause
          before retrying server errors.
        </p>
      </article>
    </Page>
  );
}

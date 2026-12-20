import { requestArticles } from "@/i18n/server";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle, titleFace } from "@/components/textStyles";
import { SITE_ORIGIN } from "@/lib/site";

export async function generateMetadata() {
  const { description } = (await requestArticles()).developers;
  return { description, alternates: { canonical: "/developers" } };
}

const example = "/api/v1/songs?q=θάλασσα&limit=5";

export default async function Developers() {
  const copy = (await requestArticles()).developers;

  return (
    <Page width="form">
      <PageTitle name={copy.title} />
      <article className="space-y-5 leading-relaxed wrap-anywhere">
        <header>
          <h1 className={pageTitle}>Songfolio API</h1>
          <p className="mt-2 text-fg-secondary">{copy.intro}</p>
        </header>
        <p>
          <a className={linkClasses()} href="/openapi.json">
            {copy.spec}
          </a>{" "}
          ·{" "}
          <a className={linkClasses()} href="/llms.txt">
            {copy.guide}
          </a>
        </p>
        <h2 className={`${titleFace} text-2xl`}>{copy.find}</h2>
        <p>{copy.example}</p>
        <pre className="whitespace-pre-wrap break-all rounded-compact border border-current/15 p-4 text-sm">
          <code>{`curl -G '${SITE_ORIGIN}/api/v1/songs' \\\n  --data-urlencode 'q=θάλασσα' -d 'limit=5'`}</code>
        </pre>
        <p>
          <a className={linkClasses()} href={example}>
            {copy.response}
          </a>
          {copy.result}
        </p>
        <h2 className={`${titleFace} text-2xl`}>{copy.browse}</h2>
        <p>{copy.pagination}</p>
        <dl className="space-y-4">
          {[
            ["GET /songs", copy.songs],
            ["GET /people", copy.people],
            ["GET /genres", copy.genres],
            ["GET /lists/{id}", copy.lists],
          ].map(([endpoint, description]) => (
            <div key={endpoint}>
              <dt className="font-mono text-sm font-medium">{endpoint}</dt>
              <dd className="text-fg-secondary">{description}</dd>
            </div>
          ))}
        </dl>
        <h2 className={`${titleFace} text-2xl`}>{copy.authentication}</h2>
        <p>{copy.tokens}</p>
        <p>{copy.errors}</p>
      </article>
    </Page>
  );
}

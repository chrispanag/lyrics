import { requestArticles, requestMessages } from "@/i18n/server";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle } from "@/components/textStyles";

export async function generateMetadata() {
  const { description } = (await requestArticles()).about;
  return { description, alternates: { canonical: "/about" } };
}

export default async function About() {
  const copy = (await requestArticles()).about;
  const t = await requestMessages();
  return (
    <Page width="form">
      <PageTitle name={t.about} />
      <article className="space-y-5 leading-relaxed">
        <h1 className={pageTitle}>{copy.heading}</h1>
        <p>{copy.intro}</p>
        <p>
          {copy.search}{" "}
          <a href="/" className={linkClasses()}>
            {copy.catalog}
          </a>
          {copy.accents}
        </p>
        <p>{copy.recordings}</p>
        <p>{copy.lists}</p>
        <p>{copy.credits}</p>
        <p>
          <a href="/developers" className={linkClasses()}>
            Songfolio API
          </a>{" "}
          ·{" "}
          <a href="/privacy" className={linkClasses()}>
            {t.privacy}
          </a>
        </p>
      </article>
    </Page>
  );
}

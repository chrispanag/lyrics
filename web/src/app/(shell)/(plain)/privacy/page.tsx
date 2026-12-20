import { requestArticles, requestMessages } from "@/i18n/server";
import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { pageTitle, titleFace } from "@/components/textStyles";

export async function generateMetadata() {
  const { description } = (await requestArticles()).privacy;
  return { description, alternates: { canonical: "/privacy" } };
}

export default async function Privacy() {
  const copy = (await requestArticles()).privacy;
  const t = await requestMessages();
  return (
    <Page width="form">
      <PageTitle name={t.privacy} />
      <article className="space-y-5 leading-relaxed">
        <h1 className={pageTitle}>{copy.heading}</h1>
        <p>{copy.intro}</p>
        <h2 className={`${titleFace} text-2xl`}>{copy.reading}</h2>
        <p>{copy.views}</p>
        <p>{copy.preferences}</p>
        <h2 className={`${titleFace} text-2xl`}>{copy.offline}</h2>
        <p>{copy.sync}</p>
        <p>{copy.personalNotes}</p>
        <h2 className={`${titleFace} text-2xl`}>{copy.accounts}</h2>
        <p>{copy.profile}</p>
        <p>{copy.lists}</p>
      </article>
    </Page>
  );
}

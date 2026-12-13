import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { linkClasses, pageTitle } from "@/components/textStyles";

export const metadata = {
  description: "Find Greek and English song lyrics, credits and recordings in Songfolio.",
  alternates: { canonical: "/about" },
};

export default function About() {
  return (
    <Page width="form">
      <PageTitle name="About" />
      <article className="space-y-5 leading-relaxed">
        <h1 className={pageTitle}>About Songfolio</h1>
        <p>
          Songfolio is a catalog of song lyrics, mostly in Greek, with English songs too. You can
          read the words, find out who wrote them and explore different recordings of the same song.
        </p>
        <p>
          Remember a line but forgot the title? Try a few words in the{" "}
          <a href="/" className={linkClasses()}>
            catalog
          </a>
          . Greek searches work with or without accents. Select a name in the credits to find more
          music by that writer or performer.
        </p>
        <p>
          A song can have several recordings. The first recording leads the list, followed by other
          performances. When a video is available, you can listen on YouTube as you read.
        </p>
        <p>
          Anyone can browse without an account. Sign in to collect songs into lists, arrange them in
          playing order and share a public list with friends. Public lists can appear in search
          results.
        </p>
        <p>
          Contributors add lyrics and recording details. The lyrics belong to their writers. When
          sharing a song, use its page link so readers can find the credits and any corrections.
        </p>
        <p>
          <a href="/developers" className={linkClasses()}>
            Songfolio API
          </a>{" "}
          ·{" "}
          <a href="/privacy" className={linkClasses()}>
            Privacy
          </a>
        </p>
      </article>
    </Page>
  );
}

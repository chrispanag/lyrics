import { Page } from "@/components/Page";
import { PageTitle } from "@/components/PageTitle";
import { pageTitle, titleFace } from "@/components/textStyles";

export const metadata = {
  description: "How Songfolio uses browser storage, counts song views and shares public lists.",
  alternates: { canonical: "/privacy" },
};

export default function Privacy() {
  return (
    <Page width="form">
      <PageTitle name="Privacy" />
      <article className="space-y-5 leading-relaxed">
        <h1 className={pageTitle}>Privacy on Songfolio</h1>
        <p>
          You can search and read songs without signing in. Search terms appear in the page address,
          so they can be visible in browser history and in links you share.
        </p>
        <h2 className={`${titleFace} text-2xl`}>Reading and listening</h2>
        <p>
          Songfolio counts song openings to calculate popularity. For guests, the browser stores a
          random identifier and sends it when a song opens. For signed-in readers, the server uses
          the account instead. Reopening the same song within 30 minutes counts once.
        </p>
        <p>
          Your browser also remembers settings such as theme and text size. Clearing site data
          removes those local preferences and the guest identifier. Playing an embedded video
          connects your browser to YouTube.
        </p>
        <h2 className={`${titleFace} text-2xl`}>Offline reading</h2>
        <p>
          When you sign in, Songfolio automatically stores your lists, including private lists, and
          their lyrics in this browser. Anyone using the device while you’re signed in can read them
          offline. Sign out before sharing your device. Signing out or switching accounts removes
          the previous account’s local copy.
        </p>
        <h2 className={`${titleFace} text-2xl`}>Accounts and lists</h2>
        <p>
          Songfolio uses Prelude for sign-in. Your profile includes your email address and any
          display name or photo you add. A copy of the profile is kept in browser storage to display
          while your session is restored. Sign out after using a shared device.
        </p>
        <p>
          Private lists are visible to their owner. Public lists can be read without signing in and
          included in the sitemap. Check the name, description and songs before making a list
          public. Adding songs to lists also contributes to their popularity counts.
        </p>
      </article>
    </Page>
  );
}

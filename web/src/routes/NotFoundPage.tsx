import type { Messages } from "@/i18n/messages";
import { buttonClasses } from "@/components/buttonStyles";
import { PageTitle } from "@/components/PageTitle";
import { EmptyState } from "@/components/ui";

import PlainLayout from "@/app/(shell)/(plain)/layout";
import ShellLayout from "@/app/(shell)/layout";

/*
 * Every address no route answers, with a real 404 and Next's `noindex`. The
 * root's not-found renders inside the root layout alone, outside the route
 * groups, so it mounts the two group layouts itself: a reader who followed a
 * dead link still needs a way off it on a phone. A song the API says does not
 * exist has its own, under `(shell)/(reader)/songs/[id]`.
 */
export default function NotFoundPage({ t }: { t: Messages }) {
  return (
    <ShellLayout>
      <PlainLayout>
        {/* Named, or the tab keeps the previous page's title. */}
        <PageTitle name={t.pageNotFound} />
        <EmptyState
          title={t.pageNotFound}
          description={t.brokenLink}
          action={
            <a href="/" className={buttonClasses("secondary", "sm")}>
              {t.browseSongs}
            </a>
          }
        />
      </PlainLayout>
    </ShellLayout>
  );
}

import type { Messages } from "@/i18n/messages";
import { buttonClasses } from "@/components/buttonStyles";
import { PageTitle } from "@/components/PageTitle";
import { EmptyState } from "@/components/ui";

import PlainLayout from "@/app/(shell)/(plain)/layout";
import ShellLayout from "@/app/(shell)/layout";

export default function NotFoundPage({ t }: { t: Messages }) {
  return (
    <ShellLayout>
      <PlainLayout>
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

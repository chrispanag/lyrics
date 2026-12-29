import type { Messages } from "@/i18n/messages";
import { linkClasses } from "@/components/textStyles";
import { HomeIntro } from "@/components/HomeIntro";
import { SixteenthNotes } from "lucide-react";

import { EmptyState } from "@/components/ui";
import { Wordmark } from "@/components/Wordmark";

export function EmptyReadingPane({ t }: { t: Messages }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-10">
      <div aria-hidden>
        <Wordmark size="lg" />
      </div>
      <EmptyState
        icon={<SixteenthNotes className="size-12" />}
        title={t.selectSong}
        description={t.lyricsHere}
      />
    </div>
  );
}

export function CatalogHome({ t }: { t: Messages }) {
  return (
    <div className="flex min-h-0 flex-1 flex-col @3xl/app:overflow-y-auto">
      <HomeIntro fallback={<EmptyReadingPane t={t} />} />
      <footer className="hidden justify-center gap-5 py-4 text-xs @3xl/app:flex">
        <a className={linkClasses("quiet")} href="/about">
          {t.about}
        </a>
        <a className={linkClasses("quiet")} href="/privacy">
          {t.privacy}
        </a>
        <a className={linkClasses("quiet")} href="/developers">
          {t.apiDocs}
        </a>
      </footer>
    </div>
  );
}

import type { Messages } from "@/i18n/messages";
import { ChevronRight } from "lucide-react";
import { linkClasses, titleFace } from "@/components/textStyles";
import { catalogPageHref, PAGE_SIZE } from "@/lib/browse";
import { cn } from "@/lib/cn";
import { songHref } from "@/lib/listContext";
import type { CatalogSong, ListResponse } from "@/lib/types";

type Props<T extends CatalogSong> = {
  t: Messages;
  songs: ListResponse<T>;
  page: number;
  base: string;
  order: string;
  showYear?: boolean;
  subtitle: (song: T) => string;
};

export function ArchiveSongs<T extends CatalogSong>({
  t,
  songs: { data, meta },
  page,
  base,
  order,
  showYear = true,
  subtitle,
}: Props<T>) {
  return (
    <>
      <div className="flex items-baseline justify-between border-b border-line pb-3">
        <h2 className={cn(titleFace, "text-2xl")}>{t.songs}</h2>
        <span className="text-sm text-fg-muted">{order}</span>
      </div>
      <ul className="divide-y divide-line">
        {data.map((song) => (
          <li key={song.id}>
            <a href={songHref(song)} className="group flex items-center gap-4 py-4">
              <div className="min-w-0 flex-1">
                <h3
                  lang={song.language}
                  className="break-words font-semibold group-hover:text-fg-accent"
                >
                  {song.title}
                </h3>
                <p className="mt-1 text-sm text-fg-muted">{subtitle(song)}</p>
              </div>
              {showYear && song.release_year && (
                <span className="text-sm text-fg-muted tabular-nums">{song.release_year}</span>
              )}
              <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
            </a>
          </li>
        ))}
      </ul>
      {meta.total > PAGE_SIZE && (
        <nav aria-label={t.songPages} className="mt-5 flex items-center justify-between text-sm">
          {page > 1 && (
            <a rel="prev" className={linkClasses()} href={catalogPageHref(base, page - 1)}>
              {t.previousPage}
            </a>
          )}
          <span className="text-fg-muted">{t.pageOf(page, Math.ceil(meta.total / PAGE_SIZE))}</span>
          {page * PAGE_SIZE < meta.total && (
            <a rel="next" className={linkClasses()} href={catalogPageHref(base, page + 1)}>
              {t.nextPage}
            </a>
          )}
        </nav>
      )}
    </>
  );
}

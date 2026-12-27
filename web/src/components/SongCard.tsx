import { memo, useCallback } from "react";

import { litFill, searchResultRule, songRowInset } from "./cardStyles";
import { GenreTag } from "./GenreTag";
import { SongSearchResult } from "./SongSearchResult";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import { songHref, songMatchesRef, songRefFromPath } from "@/lib/listContext";
import { Link, usePathname, useRouter } from "@/lib/navigation";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";
import type { CatalogSong } from "@/lib/types";

/**
 * Memoized: browse re-renders on every keystroke, and song objects from the
 * query cache have stable identity.
 *
 * `listId` (passed by list rows only) keeps `?list=` on the song's address.
 *
 * Search results use the same content as the dropdown. Ordinary catalog
 * and list rows stay compact and reserve a fixed column for the year.
 */
export const SongCard = memo(function SongCard({
  song,
  listId,
  search,
  query,
}: {
  song: CatalogSong;
  listId?: string;
  /** Catalog filters to keep on the song's address, as a query string. */
  search?: string;
  query?: string;
}) {
  const open = songRefFromPath(usePathname());
  const current = open !== null && songMatchesRef(song, open);

  // The prefetched route already hands the song to React Query. A separate
  // client prefetch would race the same read and transfer the lyrics twice.
  const router = useRouter();
  const href = songHref(song, listId, search);
  const prefetch = useCallback(() => {
    if (!current) router.prefetch(href);
  }, [router, href, current]);
  const intent = useIntentPrefetch(prefetch);

  const result = Boolean(query || song.snippet);
  return (
    <Link
      prefetch={false}
      href={href}
      aria-current={current ? "page" : undefined}
      {...intent}
      className={cn(
        "group rounded-control transition-colors active:bg-accent-subtle",
        result ? "block py-4" : "flex items-baseline gap-3 py-2",
        result && searchResultRule,
        songRowInset,
        litFill(current),
      )}
    >
      {result ? <SongSearchResult song={song} query={query ?? ""} /> : <CatalogRow song={song} />}
    </Link>
  );
});

function CatalogRow({ song }: { song: CatalogSong }) {
  const byline = songByline(song);
  return (
    <>
      <div className="min-w-0 flex-1">
        <h2 className="truncate font-semibold text-fg">{song.title}</h2>
        {byline && <p className="truncate text-sm text-fg-tertiary">{byline}</p>}

        {/* A chip is drawn on `subtle`, the row's own fill under the pointer,
            so there the chips step up a shade to keep their shape. */}
        {song.genres.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5 group-hover:*:bg-muted">
            {song.genres.map((genre) => (
              <GenreTag key={genre.id} genre={genre} />
            ))}
          </div>
        )}
      </div>

      {/* A column of its own, as wide with a year as without, so years line
          up down the list and every title has the same room. On the title's
          baseline: `items-baseline` takes the left column's first line. */}
      <span className="w-[4ch] shrink-0 text-right text-sm tabular-nums text-fg-tertiary">
        {song.release_year ?? ""}
      </span>
    </>
  );
}

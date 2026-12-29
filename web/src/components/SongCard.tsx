import { memo, useCallback } from "react";

import { litFill, songRowInset } from "./cardStyles";
import { GenreTag } from "./GenreTag";
import { SongSearchResult } from "./SongSearchResult";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import { songHref, songMatchesRef, songRefFromPath } from "@/lib/listContext";
import { Link, usePathname, useRouter } from "@/lib/navigation";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";
import type { CatalogSong } from "@/lib/types";

export const SongCard = memo(function SongCard({
  song,
  listId,
  search,
  query,
}: {
  song: CatalogSong;
  listId?: string;
  search?: string;
  query?: string;
}) {
  const open = songRefFromPath(usePathname());
  const current = open !== null && songMatchesRef(song, open);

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
        result ? "search-result relative block py-4" : "flex items-baseline gap-3 py-2",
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

        {song.genres.length > 0 && (
          <div className="mt-1.5 flex flex-wrap gap-1.5 group-hover:*:bg-muted">
            {song.genres.map((genre) => (
              <GenreTag key={genre.id} genre={genre} />
            ))}
          </div>
        )}
      </div>

      <span className="w-[4ch] shrink-0 text-right text-sm tabular-nums text-fg-tertiary">
        {song.release_year ?? ""}
      </span>
    </>
  );
}

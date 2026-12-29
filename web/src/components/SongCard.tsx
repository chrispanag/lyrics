import { memo, useCallback } from "react";

import { litFill, songRowInset } from "./cardStyles";
import { GenreTag } from "./GenreTag";
import { Snippet } from "./Snippet";
import { SongHeading } from "./SongHeading";
import { cn } from "@/lib/cn";
import { songHref, songMatchesRef, songRefFromPath } from "@/lib/listContext";
import { Link, usePathname, useRouter } from "@/lib/navigation";
import { useIntentPrefetch } from "@/lib/useIntentPrefetch";
import type { CatalogSong } from "@/lib/types";

export const SongCard = memo(function SongCard({
  song,
  listId,
  search,
}: {
  song: CatalogSong;
  listId?: string;
  search?: string;
}) {
  const open = songRefFromPath(usePathname());
  const current = open !== null && songMatchesRef(song, open);

  const router = useRouter();
  const href = songHref(song, listId, search);
  const prefetch = useCallback(() => {
    if (!current) router.prefetch(href);
  }, [router, href, current]);
  const intent = useIntentPrefetch(prefetch);

  return (
    <Link
      prefetch={false}
      href={href}
      aria-current={current ? "page" : undefined}
      {...intent}
      className={cn(
        "group flex items-baseline gap-3 rounded-control py-2 transition-colors active:bg-accent-subtle",
        songRowInset,
        litFill(current),
      )}
    >
      <div className="min-w-0 flex-1">
        <SongHeading song={song} />

        {song.snippet && (
          <Snippet
            text={song.snippet}
            className="mt-1 line-clamp-2 text-sm leading-relaxed whitespace-pre-line text-fg-tertiary"
          />
        )}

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
    </Link>
  );
});

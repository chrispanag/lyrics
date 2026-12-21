import { useCommon } from "@/i18n/common";
import { personPageHref } from "@/lib/browse";
import { Link } from "@/lib/navigation";
import type { SongResults } from "@/lib/types";

/** Separate from the song list, whose total also includes lyric matches. */
export function ArtistResult({ artist }: { artist: NonNullable<SongResults["artist"]> }) {
  const t = useCommon();
  return (
    <Link
      href={personPageHref(artist.id, artist.slug)}
      prefetch={false}
      className="flex min-h-11 items-center gap-2 rounded-control bg-subtle px-3 py-2 text-sm hover:underline"
    >
      <span className="text-fg-muted">{t.artist}</span>{" "}
      <span className="flex-1 truncate font-medium text-fg-accent">{artist.name}</span>{" "}
      <span className="shrink-0 text-fg-muted">{t.songCount(artist.song_count)}</span>
    </Link>
  );
}

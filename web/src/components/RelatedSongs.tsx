import { useContext } from "react";

import { useMessages } from "@/i18n/client";
import { PreviousSongSlug } from "@/lib/catalogPane";
import { songHref } from "@/lib/listContext";
import { Link } from "@/lib/navigation";
import type { RelatedSong } from "@/lib/types";

export function RelatedSongs({ songs }: { songs: RelatedSong[] }) {
  const t = useMessages();
  const previousSlug = useContext(PreviousSongSlug);
  const links = songs.filter((song) => song.slug !== previousSlug).slice(0, 3);
  if (!links.length) return null;
  return (
    <section aria-labelledby="related-songs" className="mt-auto pt-12 pb-4 text-fg-muted">
      <h2 id="related-songs" className="text-xs font-normal">
        {t.relatedSongs}
      </h2>
      <p className="mt-1 text-sm leading-7">
        {links.map((song, index) => (
          <span key={song.slug} className="inline-block max-w-full break-words">
            <Link
              href={songHref(song)}
              prefetch={false}
              lang={song.language}
              className="hover:text-fg-accent hover:underline underline-offset-4"
            >
              {song.title}
            </Link>
            {index < links.length - 1 && (
              <span aria-hidden className="mx-2">
                ·
              </span>
            )}
          </span>
        ))}
      </p>
    </section>
  );
}

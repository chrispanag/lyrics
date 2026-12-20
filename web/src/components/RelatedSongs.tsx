"use client";

import { useQueryClient } from "@tanstack/react-query";
import { createContext, type ReactNode, useContext, useState } from "react";

import { keys } from "@/api/hooks";
import { useMessages } from "@/i18n/client";
import { songHref, songRefFromPath } from "@/lib/listContext";
import { Link, usePathname } from "@/lib/navigation";
import type { RelatedSong, Song } from "@/lib/types";

const PreviousSongSlug = createContext<string | null>(null);

export function SongHistory({ children }: { children: ReactNode }) {
  const client = useQueryClient();
  const songRef = songRefFromPath(usePathname());
  const [currentRef, setCurrentRef] = useState(songRef);
  const [previousSlug, setPreviousSlug] = useState<string | null>(null);
  if (currentRef !== songRef) {
    // Related links use slugs even when the previous song was opened by ID.
    const previous = currentRef && client.getQueryData<Song>(keys.song(currentRef));
    setPreviousSlug(previous ? previous.slug : currentRef);
    setCurrentRef(songRef);
  }
  return <PreviousSongSlug value={previousSlug}>{children}</PreviousSongSlug>;
}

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

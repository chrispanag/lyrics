import { ChevronRight } from "lucide-react";
import { titleFace } from "@/components/textStyles";
import { cn } from "@/lib/cn";
import { songHref } from "@/lib/listContext";
import { Link } from "@/lib/navigation";
import type { RelatedSong } from "@/lib/types";

const labels = {
  composer: "Music by",
  lyricist: "Lyrics by",
  performer: "Performed by",
  genre: "More in",
};

function reason(song: RelatedSong) {
  return `${labels[song.match]} ${song.name}`;
}

export function RelatedSongs({ songs }: { songs: RelatedSong[] }) {
  const first = songs[0];
  if (!first) return null;
  const shared = songs.every((s) => s.match === first.match && s.name === first.name);
  return (
    <section aria-labelledby="related-songs" className="mt-10 border-t border-line pt-6 pb-4">
      <h2 id="related-songs" className={cn(titleFace, "text-2xl")}>
        Related songs
      </h2>
      {shared && <p className="mt-1 text-sm text-fg-muted">{reason(first)}</p>}
      <ul className="mt-3 divide-y divide-line">
        {songs.map((song) => (
          <li key={song.slug}>
            <Link
              href={songHref(song)}
              aria-label={[song.title, !shared && reason(song), song.release_year]
                .filter(Boolean)
                .join(", ")}
              prefetch={false}
              className="group flex items-center gap-3 py-3"
            >
              <span className="min-w-0 flex-1">
                <span
                  lang={song.language}
                  className="block break-words font-medium group-hover:text-fg-accent"
                >
                  {song.title}
                </span>
                {!shared && (
                  <span className="mt-1 block text-sm text-fg-muted">{reason(song)}</span>
                )}
              </span>
              {song.release_year && (
                <span className="text-sm text-fg-muted tabular-nums">{song.release_year}</span>
              )}
              <ChevronRight
                className="size-4 shrink-0 text-fg-muted group-hover:text-fg-accent"
                aria-hidden
              />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}

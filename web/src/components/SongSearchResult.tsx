import { lazy, Suspense } from "react";

import { GenreTag } from "./GenreTag";
import { useCommon } from "@/i18n/common";
import { titleKey } from "@/lib/alternativeTitle";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import type { CatalogSong } from "@/lib/types";

// The phone warms search on most pages. Only lyric hits need the renderer.
const Snippet = lazy(() => import("./Snippet").then((m) => ({ default: m.Snippet })));

const highlight = "rounded-inline bg-highlight text-fg";

/** Only mark fields the server matched. For spelling corrections and Greeklish
 * without a literal prefix, keep the server's whole-field indication. */
function matchedText(text: string, query: string) {
  const terms = titleKey(query).split(" ").filter(Boolean);
  const words = [...text.matchAll(/[\p{L}\p{M}\p{N}]+/gu)];
  const hits = words.filter(([word]) => {
    const key = titleKey(word);
    return terms.some((term) => key.startsWith(term));
  });
  if (!hits.length || hits.length === words.length) {
    return <mark className={highlight}>{text}</mark>;
  }

  const parts = [];
  let start = 0;
  for (const hit of hits) {
    parts.push(
      text.slice(start, hit.index),
      <mark className={highlight} key={hit.index}>
        {hit[0]}
      </mark>,
    );
    start = hit.index + hit[0].length;
  }
  return [...parts, text.slice(start)];
}

/** Shared by the quick-search option and the full catalog search link. */
export function SongSearchResult({
  song,
  query,
  compact = false,
}: {
  song: CatalogSong;
  query: string;
  compact?: boolean;
}) {
  const t = useCommon();
  const match = "byline" in song ? song : undefined;
  const names = match?.matched_credits;
  const rest = match?.remaining_byline ?? songByline(song);
  const Title = compact ? "span" : "h2";
  const secondary = compact ? "text-[0.8125rem] text-fg-tertiary" : "text-sm text-fg-tertiary";

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <Title
          className={cn(
            "min-w-0 wrap-anywhere font-semibold leading-snug text-fg",
            compact ? "text-base" : "text-lg",
          )}
        >
          {match?.matched_title ? matchedText(song.title, query) : song.title}
        </Title>
        {song.release_year != null && (
          <span className="shrink-0 text-right text-[0.8125rem] tabular-nums text-fg-tertiary">
            {song.release_year}
          </span>
        )}
      </div>
      {match?.matched_alt_title && (
        <p className={cn("mt-1 wrap-anywhere", secondary)}>
          {t.alsoKnownAs} {matchedText(match.matched_alt_title, query)}
        </p>
      )}
      {(names?.length || rest || song.genres.length > 0) && (
        <div
          className={cn(
            "mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 wrap-anywhere",
            secondary,
          )}
        >
          {names?.length || rest ? (
            <span className="min-w-0">
              {names?.length ? matchedText(names.join(" · "), query) : null}
              {names?.length && rest ? " · " : null}
              {rest}
            </span>
          ) : null}
          {song.genres.length > 0 && (
            <div className="flex flex-wrap gap-1.5 group-hover:*:bg-muted">
              {song.genres.map((genre) => (
                <GenreTag key={genre.id} genre={genre} />
              ))}
            </div>
          )}
        </div>
      )}
      {song.snippet && (
        <Suspense fallback={<span aria-hidden className={compact ? "block h-8" : "block h-10"} />}>
          <Snippet text={song.snippet} compact={compact} />
        </Suspense>
      )}
    </>
  );
}

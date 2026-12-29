import { lazy, Suspense } from "react";

import { searchMatch } from "./cardStyles";
import { useCommon } from "@/i18n/common";
import { titleKey } from "@/lib/alternativeTitle";
import { cn } from "@/lib/cn";
import { songByline } from "@/lib/credits";
import type { CatalogSong } from "@/lib/types";

// The phone warms search on most pages. Only lyric hits need the renderer.
const Snippet = lazy(() => import("./Snippet").then((m) => ({ default: m.Snippet })));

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
    return <mark className={searchMatch}>{text}</mark>;
  }

  const parts = [];
  let start = 0;
  for (const hit of hits) {
    parts.push(
      text.slice(start, hit.index),
      <mark className={searchMatch} key={hit.index}>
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
  const lyricOnly = !match?.matched_title && !match?.matched_alt_title && !names?.length;
  const secondary = "wrap-anywhere text-[0.8125rem] text-fg-tertiary";

  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <Title
          className={cn(
            "min-w-0 wrap-anywhere font-semibold leading-snug text-fg",
            compact ? "text-[0.9375rem]" : "text-base",
          )}
        >
          {match?.matched_title ? matchedText(song.title, query) : song.title}
        </Title>
        {!compact && song.release_year != null && (
          <span className="shrink-0 text-right text-[0.8125rem] tabular-nums text-fg-tertiary">
            {song.release_year}
          </span>
        )}
      </div>
      {match?.matched_alt_title && (
        <p className={secondary}>
          {t.alsoKnownAs} {matchedText(match.matched_alt_title, query)}
        </p>
      )}
      {(names?.length || rest) && (
        <p className={secondary}>
          {names?.length ? matchedText(names.join(" · "), query) : null}
          {names?.length && rest ? " · " : null}
          {rest}
        </p>
      )}
      {lyricOnly && song.snippet && (
        <Suspense fallback={<span aria-hidden className={compact ? "block h-5" : "block h-6"} />}>
          <Snippet text={song.snippet} compact={compact} />
        </Suspense>
      )}
    </>
  );
}

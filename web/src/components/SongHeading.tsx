import { useCommon } from "@/i18n/common";
import { songByline } from "@/lib/credits";
import type { CatalogSong } from "@/lib/types";

const highlight = "rounded-inline bg-highlight text-fg";

/** A matched performer may only appear on a later recording. Lead with
 * matching names while preserving the other credits on the card. */
export function SongHeading({ song, compact = false }: { song: CatalogSong; compact?: boolean }) {
  const t = useCommon();
  const match = "byline" in song ? song : undefined;
  const names = match?.matched_credits;
  const byline = songByline(song);
  const rest = names?.length
    ? byline
        .split(" · ")
        .filter((name) => !names.includes(name))
        .join(" · ")
    : byline;
  const Title = compact ? "span" : "h2";
  const Line = compact ? "span" : "p";
  const secondary = compact
    ? "block truncate text-xs text-fg-tertiary"
    : "truncate text-sm text-fg-tertiary";

  return (
    <>
      <Title className={compact ? "block truncate font-medium" : "truncate font-semibold text-fg"}>
        {match?.matched_title ? <mark className={highlight}>{song.title}</mark> : song.title}
      </Title>
      {match?.matched_alt_title && (
        <Line className={secondary}>
          {t.alsoKnownAs} <mark className={highlight}>{match.matched_alt_title}</mark>
        </Line>
      )}
      {names?.length || rest ? (
        <Line className={secondary}>
          {names?.length ? <mark className={highlight}>{names.join(" · ")}</mark> : null}
          {names?.length && rest ? " · " : null}
          {rest}
        </Line>
      ) : null}
    </>
  );
}

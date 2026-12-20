import { useMessages } from "@/i18n/client";
import { Fact, FactList } from "@/components/FactList";
import { Sheet } from "@/components/ui";
import type { Song, SongPopularity } from "@/lib/types";

/**
 * A song's tallies, as rows, in the Stats sheet. Views are the song page's opens, each
 * visitor counted once (`useRecordSongClick`). `list_adds` counts every
 * placement and never falls; `list_users` is who has it in a list now.
 *
 * No "added on" date: `created_at` is when a row was inserted, which for the
 * imported catalog is the import, the same for nearly every song.
 */
export function SongStats({ popularity }: { popularity: SongPopularity }) {
  const t = useMessages();

  const tally = new Intl.NumberFormat(t.locale);
  const { anonymous_clicks, authenticated_clicks, list_adds, list_users } = popularity;

  return (
    <FactList layout="justified">
      <Fact
        label={t.views}
        detail={
          authenticated_clicks > 0 ? t.memberViews(tally.format(authenticated_clicks)) : undefined
        }
      >
        {tally.format(anonymous_clicks + authenticated_clicks)}
      </Fact>
      <Fact label={t.addedToList}>{t.times(list_adds)}</Fact>
      <Fact label={t.inListsOf}>{t.peopleCount(list_users)}</Fact>
    </FactList>
  );
}

/** The tallies out of the way of reading the song: the cards carry none. */
export function SongStatsSheet({
  song,
  open,
  onClose,
}: {
  song: Song;
  open: boolean;
  onClose: () => void;
}) {
  const t = useMessages();

  return (
    <Sheet open={open} onClose={onClose} title={t.stats}>
      <SongStats popularity={song.popularity} />
    </Sheet>
  );
}

import { memo, type ReactNode } from "react";
import { Globe, Lock, ListMusic } from "lucide-react";

import { ListBar } from "./ListBar";
import { PaneHeading, ReaderPane } from "./ReaderSplit";
import { SongCard } from "./SongCard";
import { songStack, songStackBleed, tagChrome } from "./cardStyles";
import { pageSubtitle, pageTitle } from "./textStyles";
import { EmptyState, ErrorMessage } from "./ui";
import { cn } from "@/lib/cn";
import { useListMessages } from "@/i18n/lists";
import type { Song, SongList } from "@/lib/types";

/** Cards track the open song independently as the reader steps through a list. */
const StaticSongList = memo(function StaticSongList({
  songs,
  listId,
}: {
  songs: Song[];
  listId: string;
}) {
  return (
    <ul className={cn(songStack, songStackBleed)}>
      {songs.map((song) => (
        <li key={song.id}>
          <SongCard song={song} listId={listId} />
        </li>
      ))}
    </ul>
  );
});

/** Whether anyone but the owner can read a list, said in words and not only an icon. */
export function VisibilityTag({ isPublic }: { isPublic: boolean }) {
  const t = useListMessages();

  const Icon = isPublic ? Globe : Lock;
  return (
    <span className={cn(tagChrome, "inline-flex shrink-0 items-center gap-1")}>
      <Icon aria-hidden className="size-3" />
      {isPublic ? t.public : t.private}
    </span>
  );
}

/** The shared page stays readable during session restoration and chunk loading. */
export function ListView({
  list,
  actions,
  isOwner = false,
  copyError,
  rows,
  children,
}: {
  list: SongList;
  actions?: ReactNode;
  isOwner?: boolean;
  copyError?: string;
  rows?: ReactNode;
  children?: ReactNode;
}) {
  const t = useListMessages();
  const songs = list.songs ?? [];
  return (
    <ReaderPane header={<ListBar actions={actions} />} title={list.name}>
      {/* Not a <header>: the bar above is the pane's banner. */}
      <div className="mb-6">
        {/* Set as a song's title and its other title are. */}
        <PaneHeading className={pageTitle}>{list.name}</PaneHeading>
        {list.description && <p className={pageSubtitle}>{list.description}</p>}
        <div className="mt-3 flex items-center gap-2">
          <p className="text-sm text-fg-muted">{t.songCount(list.item_count)}</p>
          <VisibilityTag isPublic={list.is_public} />
        </div>

        {copyError && (
          <div className="mt-4">
            <ErrorMessage>{copyError}</ErrorMessage>
          </div>
        )}
      </div>

      {/* `songs` is `omitempty` in Go, hence the `?? []` above. */}
      {songs.length === 0 ? (
        <EmptyState
          icon={<ListMusic className="size-12" />}
          title={t.emptyList}
          description={isOwner ? t.emptyListHint : undefined}
        />
      ) : (
        (rows ?? <StaticSongList songs={songs} listId={list.id} />)
      )}
      {children}
    </ReaderPane>
  );
}

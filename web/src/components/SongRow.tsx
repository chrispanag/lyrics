import type { ReactNode } from "react";

import { RemoveFromListButton } from "./RemoveFromListButton";
import { SongCard } from "./SongCard";
import type { Song } from "@/lib/types";

/** An owner's row. Passing the handle as a node keeps dnd-kit in the sortable chunk. */
export function SongRow({
  song,
  listId,
  handle,
  onRemove,
  pendingRemoval,
}: {
  song: Song;
  /** The list these rows belong to, so opening a song keeps the reader in it. */
  listId: string;
  handle?: ReactNode;
  onRemove: (songId: string) => void;
  /** The song whose removal is in flight, if any. */
  pendingRemoval?: string | undefined;
}) {
  return (
    <div className="flex items-center gap-2">
      {handle}
      <div className="min-w-0 flex-1">
        <SongCard song={song} listId={listId} />
      </div>
      {/* Opposite the handle, so a slip off the grip cannot remove the song. */}
      <RemoveFromListButton
        title={song.title}
        pending={pendingRemoval === song.id}
        onRemove={() => onRemove(song.id)}
      />
    </div>
  );
}

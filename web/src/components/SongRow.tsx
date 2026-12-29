import type { ReactNode } from "react";

import { RemoveFromListButton } from "./RemoveFromListButton";
import { SongCard } from "./SongCard";
import type { Song } from "@/lib/types";

export function SongRow({
  song,
  listId,
  handle,
  onRemove,
  pendingRemoval,
}: {
  song: Song;
  listId: string;
  handle?: ReactNode;
  onRemove: (songId: string) => void;
  pendingRemoval?: string | undefined;
}) {
  return (
    <div className="flex items-center gap-2">
      {handle}
      <div className="min-w-0 flex-1">
        <SongCard song={song} listId={listId} />
      </div>
      <RemoveFromListButton
        title={song.title}
        pending={pendingRemoval === song.id}
        onRemove={() => onRemove(song.id)}
      />
    </div>
  );
}

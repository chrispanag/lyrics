"use client";

import { useState } from "react";
import { Trash } from "lucide-react";

import { useDeleteSong } from "@/api/catalogMutations";
import { errorMessage } from "@/api/client";
import { MenuItem, MoreActionsMenu } from "@/components/MoreActionsMenu";
import { ConfirmSheet } from "@/components/ui";
import { useMessages } from "@/i18n/client";
import { useRouter } from "@/lib/navigation";
import type { Song } from "@/lib/types";

export default function SongAdminActions({ song }: { song: Song | undefined }) {
  const t = useMessages();
  const router = useRouter();
  const deleteSong = useDeleteSong();
  const [confirmDelete, setConfirmDelete] = useState(false);

  return (
    <>
      {/* Wait for the song so the confirmation can name it. */}
      <MoreActionsMenu disabled={!song}>
        <MenuItem icon={Trash} danger onSelect={() => setConfirmDelete(true)}>
          {t.deleteSong}
        </MenuItem>
      </MoreActionsMenu>
      {song && confirmDelete && (
        <ConfirmSheet
          open
          onClose={() => {
            setConfirmDelete(false);
            // The mutation outlives the sheet. Clear any previous refusal.
            deleteSong.reset();
          }}
          title={t.confirmDeleteSong}
          pending={deleteSong.isPending}
          // A refused delete is otherwise silent.
          error={
            deleteSong.isError ? errorMessage(t, deleteSong.error, t.deleteSongFailed) : undefined
          }
          onConfirm={() => deleteSong.mutate(song.id, { onSuccess: () => router.push("/") })}
        >
          {t.removeSong(song.title)}
        </ConfirmSheet>
      )}
    </>
  );
}

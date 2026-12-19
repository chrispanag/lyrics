"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { apiFetch } from "@/api/client";
import { keys } from "@/api/hooks";
import { visitorId } from "@/lib/popularity";
import type { Song, SongPopularity } from "@/lib/types";

/**
 * Records one opening of the song the page is showing. `enabled` waits until
 * the song has loaded and the session has settled, so a signed-in reader is
 * not counted as anonymous during the restore. A failure is swallowed: the
 * page is already up, and a missed tally is not a reason to say it failed.
 *
 * Lives apart from `hooks.ts`: that module is imported by server components,
 * and a `useEffect` import there makes the whole module client-only.
 */
export function useRecordSongClick(songRef: string | undefined, enabled: boolean) {
  const queryClient = useQueryClient();
  const recorded = useRef<string | undefined>(undefined);

  useEffect(() => {
    if (!enabled || !songRef || recorded.current === songRef) return;
    recorded.current = songRef;
    void apiFetch<SongPopularity>(`/api/v1/songs/${songRef}/clicks`, {
      method: "POST",
      body: { visitor_id: visitorId() },
    })
      .then(async (popularity) => {
        // The response is the tally including this opening. Fold it into the
        // song already on screen; a 204 (no tally) leaves that song as it was.
        if (!popularity) return;
        const queryKey = keys.song(songRef);
        const query = queryClient.getQueryCache().find<Song>({ queryKey });
        const pending = query?.state.fetchStatus === "fetching" && query.promise;
        const updateTally = () =>
          queryClient.setQueryData<Song>(queryKey, (song) => {
            if (!song) return;
            // Clicks and lifetime adds only increase. Repeat visits can have
            // the same counts but a different number of current list owners.
            const current = song.popularity;
            if (
              current.anonymous_clicks > popularity.anonymous_clicks ||
              current.authenticated_clicks > popularity.authenticated_clicks ||
              current.list_adds > popularity.list_adds
            )
              return;
            return { ...song, popularity };
          });
        updateTally();

        // A client read can start before hydration. Cancelling it would
        // restore an empty query state and discard the server's lyrics.
        // Let it finish, then include this click in the refreshed song too.
        if (pending) {
          await pending;
          if (queryClient.getQueryCache().find({ queryKey }) === query) updateTally();
        }
      })
      .catch(() => {
        // See the comment above.
      });
  }, [enabled, songRef, queryClient]);
}

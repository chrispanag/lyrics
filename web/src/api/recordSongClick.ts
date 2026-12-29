"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import { apiFetch } from "@/api/client";
import { keys } from "@/api/hooks";
import { visitorId } from "@/lib/popularity";
import type { Song, SongPopularity } from "@/lib/types";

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
        if (!popularity) return;
        const queryKey = keys.song(songRef);
        const query = queryClient.getQueryCache().find<Song>({ queryKey });
        const pending = query?.state.fetchStatus === "fetching" && query.promise;
        const updateTally = () =>
          queryClient.setQueryData<Song>(queryKey, (song) => {
            if (!song) return;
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

        if (pending) {
          await pending;
          if (queryClient.getQueryCache().find({ queryKey }) === query) updateTally();
        }
      })
      .catch(() => {});
  }, [enabled, songRef, queryClient]);
}

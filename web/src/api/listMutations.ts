import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "./client";
import { keys } from "./hooks";
import { songMatchesRef } from "@/lib/listContext";
import type { Song, SongList } from "@/lib/types";

// Copy and delete change membership for potentially many songs at once.
function refreshListsAndMembership(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: keys.lists() }),
    queryClient.invalidateQueries({ queryKey: ["song-lists"] }),
  ]);
}

export function useCreateList() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (input: { name: string; description?: string; is_public?: boolean }) =>
      apiFetch<SongList>("/api/v1/lists", { method: "POST", body: input }),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: keys.lists() }),
  });
}

/**
 * Copies a list the caller can read into one they own. Omitting the name keeps
 * the original's. The body is `{}`, never absent: the API rejects an empty body.
 */
export function useCopyList() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: ({ id, name }: { id: string; name?: string | undefined }) =>
      apiFetch<SongList>(`/api/v1/lists/${id}/copy`, {
        method: "POST",
        body: name === undefined ? {} : { name },
      }),
    onSuccess: () => refreshListsAndMembership(queryClient),
  });
}

export function useUpdateList(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (input: { name?: string; description?: string | null; is_public?: boolean }) =>
      apiFetch<SongList>(`/api/v1/lists/${id}`, { method: "PATCH", body: input }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.lists() });
      void queryClient.invalidateQueries({ queryKey: keys.list(id) });
    },
  });
}

/** Large lists send only the move. Keep the permutation locally for optimistic rendering. */
export type ListOrder = string[] | { ids: string[]; movedId: string };

export function listOrder(ids: string[], movedId: string): ListOrder {
  return ids.length > 2000 ? { ids, movedId } : ids;
}

function reorderBody(order: ListOrder) {
  if (Array.isArray(order)) return { song_ids: order };
  const index = order.ids.indexOf(order.movedId);
  return { song_id: order.movedId, before_id: order.ids[index + 1] ?? null };
}

/**
 * Saves a new order for a list's songs, optimistically; a failure rolls back
 * and refetches. The response is not written to the cache: an older reply
 * landing last would reinstate a superseded order.
 */
export function useReorderList(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    meta: { syncOfflineLists: true },
    mutationKey: ["reorder", id],
    // Serializes one list's saves so two drags cannot race at the server.
    // onMutate still runs immediately.
    scope: { id: `reorder-${id}` },
    mutationFn: (order: ListOrder) =>
      apiFetch<SongList>(`/api/v1/lists/${id}/reorder`, {
        method: "POST",
        body: reorderBody(order),
      }),
    onMutate: async (order) => {
      const songIds = Array.isArray(order) ? order : order.ids;
      // An in-flight read would otherwise land after this write and undo it.
      await queryClient.cancelQueries({ queryKey: keys.list(id) });

      const previous = queryClient.getQueryData<SongList>(keys.list(id));
      if (previous?.songs) {
        const bySongId = new Map(previous.songs.map((song) => [song.id, song]));
        const reordered = songIds.flatMap((songId) => bySongId.get(songId) ?? []);
        // Only for an exact permutation of the cache; otherwise a song would
        // vanish on screen while the server keeps it.
        if (reordered.length === songIds.length && reordered.length === previous.songs.length) {
          queryClient.setQueryData<SongList>(keys.list(id), { ...previous, songs: reordered });
        }
      }
      return { previous };
    },
    onSettled: (_data, error, _order, context) => {
      // onSettled includes this save in the count. Only the last queued save
      // may undo an optimistic move or read the authoritative order.
      if (queryClient.isMutating({ mutationKey: ["reorder", id] }) !== 1) return;
      if (error && context?.previous) queryClient.setQueryData(keys.list(id), context.previous);
      return queryClient.invalidateQueries({ queryKey: keys.list(id) });
    },
  });
}

export function useDeleteList() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/lists/${id}`, { method: "DELETE" }),
    onSuccess: (_data, id) => {
      queryClient.removeQueries({ queryKey: keys.list(id), exact: true });
      return refreshListsAndMembership(queryClient);
    },
  });
}

/**
 * Unsettles everything a song's membership of a list is visible through. Shared
 * by every mutation that changes membership, so none goes stale. Returned from
 * `onSuccess`, it keeps the mutation pending until the refetch lands: a row
 * read off the old membership cannot be pressed in between.
 */
function invalidateMembership(
  queryClient: QueryClient,
  listId: string,
  songId: string,
): Promise<unknown> {
  return Promise.all([
    // A row sends the UUID. The open song and its sheet may use a slug,
    // especially while the full song is loading.
    queryClient.invalidateQueries({ queryKey: ["song-lists"] }),
    queryClient.invalidateQueries({
      queryKey: ["song"],
      predicate: ({ queryKey }) => {
        const song = queryClient.getQueryData<Song>(queryKey);
        return queryKey[1] === songId || (!!song && songMatchesRef(song, songId));
      },
    }),
    queryClient.invalidateQueries({ queryKey: keys.lists() }),
    queryClient.invalidateQueries({ queryKey: keys.list(listId) }),
  ]);
}

/** Adds or removes a song from a list, from the song's page. */
export function useToggleSongInList(songId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: ({ listId, present }: { listId: string; present: boolean }) =>
      apiFetch<void>(`/api/v1/lists/${listId}/songs/${songId}`, {
        method: present ? "DELETE" : "PUT",
      }),
    onSuccess: (_data, { listId }) => invalidateMembership(queryClient, listId, songId),
  });
}

/**
 * Takes a song out of one list, from that list's own page. Keyed by list, so
 * one mutation serves every row and `variables` names the row in flight.
 */
export function useRemoveSongFromList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (songId: string) =>
      apiFetch<void>(`/api/v1/lists/${listId}/songs/${songId}`, { method: "DELETE" }),
    onSuccess: (_data, songId) => invalidateMembership(queryClient, listId, songId),
  });
}

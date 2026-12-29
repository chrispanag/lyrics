import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "./client";
import { keys } from "./hooks";
import { songMatchesRef } from "@/lib/listContext";
import type { Song, SongList } from "@/lib/types";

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

export type ListOrder = string[] | { ids: string[]; movedId: string };

export function listOrder(ids: string[], movedId: string): ListOrder {
  return ids.length > 2000 ? { ids, movedId } : ids;
}

function reorderBody(order: ListOrder) {
  if (Array.isArray(order)) return { song_ids: order };
  const index = order.ids.indexOf(order.movedId);
  return { song_id: order.movedId, before_id: order.ids[index + 1] ?? null };
}

export function useReorderList(id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    meta: { syncOfflineLists: true },
    mutationKey: ["reorder", id],
    scope: { id: `reorder-${id}` },
    mutationFn: (order: ListOrder) =>
      apiFetch<SongList>(`/api/v1/lists/${id}/reorder`, {
        method: "POST",
        body: reorderBody(order),
      }),
    onMutate: async (order) => {
      const songIds = Array.isArray(order) ? order : order.ids;
      await queryClient.cancelQueries({ queryKey: keys.list(id) });

      const previous = queryClient.getQueryData<SongList>(keys.list(id));
      if (previous?.songs) {
        const bySongId = new Map(previous.songs.map((song) => [song.id, song]));
        const reordered = songIds.flatMap((songId) => bySongId.get(songId) ?? []);
        if (reordered.length === songIds.length && reordered.length === previous.songs.length) {
          queryClient.setQueryData<SongList>(keys.list(id), { ...previous, songs: reordered });
        }
      }
      return { previous };
    },
    onSettled: (_data, error, _order, context) => {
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

function invalidateMembership(
  queryClient: QueryClient,
  listId: string,
  songId: string,
): Promise<unknown> {
  return Promise.all([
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

export function useRemoveSongFromList(listId: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (songId: string) =>
      apiFetch<void>(`/api/v1/lists/${listId}/songs/${songId}`, { method: "DELETE" }),
    onSuccess: (_data, songId) => invalidateMembership(queryClient, listId, songId),
  });
}

import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "./client";
import { keys } from "./hooks";
import type { Genre, Song, SongInput } from "@/lib/types";

/** The chips themselves, which is all a brand new genre can be seen in. */
function invalidateGenreList(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: keys.genres() });
}

/**
 * Unsettles everything a genre's name is visible through, for rename and delete.
 * `["list"]` is the easy one to forget: the genre sits in `songs[].genres`.
 * Creating needs only `invalidateGenreList`. Callers return the promise so the
 * mutation settles when the caches do.
 */
function invalidateGenres(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    invalidateGenreList(queryClient),
    queryClient.invalidateQueries({ queryKey: ["songs"] }),
    queryClient.invalidateQueries({ queryKey: ["song"] }),
    queryClient.invalidateQueries({ queryKey: ["list"] }),
  ]);
}

export function useCreateGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (name: string) =>
      apiFetch<Genre>("/api/v1/genres", { method: "POST", body: { name } }),
    onSuccess: () => invalidateGenreList(queryClient),
  });
}

export function useUpdateGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) =>
      apiFetch<Genre>(`/api/v1/genres/${id}`, { method: "PATCH", body: { name } }),
    onSuccess: () => invalidateGenres(queryClient),
  });
}

export function useDeleteGenre() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/genres/${id}`, { method: "DELETE" }),
    onSuccess: () => invalidateGenres(queryClient),
  });
}

/**
 * Unsettles everything an edited song is visible through, including `["list"]`,
 * whose cached recordings feed each byline. Genre and artist pages carry
 * counts, so adding a song also invalidates them.
 */
function invalidateCatalog(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: ["songs"] }),
    queryClient.invalidateQueries({ queryKey: ["people"] }),
    queryClient.invalidateQueries({ queryKey: ["person"] }),
    invalidateGenreList(queryClient),
  ]);
}

function invalidateSongs(queryClient: QueryClient): Promise<unknown> {
  return Promise.all([
    invalidateCatalog(queryClient),
    queryClient.invalidateQueries({ queryKey: ["list"] }),
  ]);
}

export function useCreateSong() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (input: SongInput) =>
      apiFetch<Song>("/api/v1/songs", { method: "POST", body: input }),
    onSuccess: () => invalidateCatalog(queryClient),
  });
}

export function useUpdateSong(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (input: SongInput & { expected_updated_at: string }) =>
      apiFetch<Song>(`/api/v1/songs/${id}`, { method: "PATCH", body: input }),
    onSuccess: (song) => {
      // Also refresh the other address when it was previously visited.
      queryClient.setQueryData(keys.song(id), song);
      queryClient.setQueriesData({ queryKey: keys.song(song.id) }, song);
      queryClient.setQueriesData({ queryKey: keys.song(song.slug) }, song);
      return invalidateSongs(queryClient);
    },
  });
}

export function useDeleteSong() {
  const queryClient = useQueryClient();
  return useMutation({
    meta: { syncOfflineLists: true },
    mutationFn: (id: string) => apiFetch<void>(`/api/v1/songs/${id}`, { method: "DELETE" }),
    onSuccess: () =>
      Promise.all([
        invalidateSongs(queryClient),
        queryClient.invalidateQueries({ queryKey: keys.lists() }),
      ]),
  });
}

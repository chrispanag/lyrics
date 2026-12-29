import { type QueryClient, useMutation, useQueryClient } from "@tanstack/react-query";

import { apiFetch } from "./client";
import { keys } from "./hooks";
import type { Genre, Song, SongInput } from "@/lib/types";

function invalidateGenreList(queryClient: QueryClient): Promise<void> {
  return queryClient.invalidateQueries({ queryKey: keys.genres() });
}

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

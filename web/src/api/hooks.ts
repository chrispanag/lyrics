import {
  infiniteQueryOptions,
  queryOptions,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type InfiniteData,
  type QueryClient,
  type UseQueryOptions,
} from "@tanstack/react-query";

import { useMemo } from "react";

import { type RequestOptions, apiFetch, toQuery } from "./client";
import { songMatchesRef } from "@/lib/listContext";
import type {
  CatalogSong,
  Genre,
  ListResponse,
  Person,
  Song,
  SongFilters,
  SongResults,
  SongList,
} from "@/lib/types";

export const keys = {
  songs: (filters: SongFilters) => ["songs", filters] as const,
  songPages: (filters: SongFilters) => ["songs", "pages", filters] as const,
  song: (id: string) => ["song", id] as const,
  people: (query: string) => ["people", query] as const,
  person: (id: string) => ["person", id] as const,
  genres: () => ["genres"] as const,
  genreDescription: (id: string) => ["genre-description", id] as const,
  lists: () => ["lists"] as const,
  list: (id: string) => ["list", id] as const,
  songLists: (songId: string) => ["song-lists", songId] as const,
  users: (query: string, role: string) => ["users", query, role] as const,
};

function songCards(filters: SongFilters, options: RequestOptions): Promise<SongResults> {
  if (filters.q && !/[\p{L}\p{Nd}]/u.test(filters.q)) {
    return Promise.resolve({
      data: [],
      meta: { total: 0, limit: filters.limit ?? 20, offset: filters.offset ?? 0 },
    });
  }
  return apiFetch(`/api/v1/songs${toQuery({ ...filters, view: "card" })}`, options);
}

export const queries = {
  songs: (filters: SongFilters, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.songs(filters),
      queryFn: ({ signal }) => songCards(filters, request ?? { signal }),
    }),
  songPages: (filters: SongFilters, request?: RequestOptions) =>
    infiniteQueryOptions({
      queryKey: keys.songPages(filters),
      queryFn: ({ pageParam, signal }) =>
        songCards({ ...filters, offset: pageParam }, request ?? { signal }),
      initialPageParam: filters.offset ?? 0,
      getNextPageParam: (last) => {
        const next = last.meta.offset + last.data.length;
        return last.data.length > 0 && next < last.meta.total ? next : undefined;
      },
      staleTime: 5 * 60_000,
    }),
  person: (id: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.person(id),
      queryFn: () => apiFetch<Person>(`/api/v1/people/${encodeURIComponent(id)}`, request),
      staleTime: 5 * 60_000,
    }),
  genres: (request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.genres(),
      queryFn: () => apiFetch<ListResponse<Genre>>("/api/v1/genres", request),
      staleTime: 5 * 60_000,
    }),
  genreDescription: (id: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.genreDescription(id),
      queryFn: async ({ signal }) => {
        const { description } = await apiFetch<{ description: string }>(
          `/api/v1/genres/${encodeURIComponent(id)}/description`,
          request ?? { signal },
        );
        return description;
      },
    }),
  song: (ref: string, request?: RequestOptions) =>
    queryOptions({
      queryKey: keys.song(ref),
      queryFn: () => apiFetch<Song>(`/api/v1/songs/${encodeURIComponent(ref)}`, request),
    }),
  lists: () =>
    queryOptions({
      queryKey: keys.lists(),
      queryFn: () => apiFetch<ListResponse<SongList>>("/api/v1/lists"),
    }),
};

export function useSongs(filters: SongFilters, enabled = true) {
  return useQuery({
    ...queries.songs(filters),
    enabled,
  });
}

export function useSongPages(filters: SongFilters) {
  return useInfiniteQuery({
    ...queries.songPages(filters),
    select: loadedSongs,
  });
}

function loadedSongs(data: InfiniteData<SongResults, number>) {
  return {
    artist: data.pages[0]?.artist,
    pageCount: data.pages.length,
    songs: uniqueById(data.pages.flatMap((page) => page.data)),
    total: data.pages.at(-1)?.meta.total ?? 0,
  };
}

export function uniqueById<T extends { id: string }>(rows: T[]): T[] {
  const seen = new Set<string>();
  return rows.filter((row) => {
    if (seen.has(row.id)) return false;
    seen.add(row.id);
    return true;
  });
}

function cachedSummary(queryClient: QueryClient, ref: string): CatalogSong | undefined {
  const matches = (song: CatalogSong) => songMatchesRef(song, ref);
  const pages = queryClient.getQueriesData<
    ListResponse<CatalogSong> | InfiniteData<ListResponse<CatalogSong>, number>
  >({ queryKey: ["songs"] });
  for (const [, data] of pages) {
    for (const page of data && "pages" in data ? data.pages : data ? [data] : []) {
      const found = page.data.find(matches);
      if (found) return found;
    }
  }
  for (const [, list] of queryClient.getQueriesData<SongList>({ queryKey: ["list"] })) {
    const found = list?.songs?.find(matches);
    if (found) return found;
  }
  return undefined;
}

export function useSong(id: string | undefined, { fromCachedCard = false } = {}) {
  const queryClient = useQueryClient();
  const placeholder = useMemo(
    () => (fromCachedCard && id ? cachedSummary(queryClient, id) : undefined),
    [queryClient, id, fromCachedCard],
  );
  const preview = placeholder && "byline" in placeholder ? placeholder : undefined;
  const { data, error, isPlaceholderData, isLoading } = useQuery({
    ...queries.song(id ?? ""),
    enabled: Boolean(id),
    ...(placeholder && "recordings" in placeholder && { placeholderData: placeholder }),
  });
  return { data, error, isPlaceholderData, isLoading, preview: isLoading ? preview : undefined };
}

export function usePeople(query: string, options?: Partial<UseQueryOptions<ListResponse<Person>>>) {
  return useQuery({
    queryKey: keys.people(query),
    queryFn: ({ signal }) =>
      apiFetch<ListResponse<Person>>(`/api/v1/people${toQuery({ q: query, limit: 20 })}`, {
        signal,
      }),
    staleTime: 60_000,
    ...options,
  });
}

export function usePerson(id: string | undefined) {
  return useQuery({ ...queries.person(id ?? ""), enabled: Boolean(id) });
}

export function useGenres() {
  return useQuery(queries.genres());
}

export function useGenreDescription(id: string | undefined) {
  return useQuery({ ...queries.genreDescription(id ?? ""), enabled: Boolean(id) });
}

export function useLists(enabled: boolean) {
  return useQuery({ ...queries.lists(), enabled });
}

export function useList(id: string | undefined, ready: boolean) {
  return useQuery({
    queryKey: keys.list(id ?? ""),
    queryFn: () => apiFetch<SongList>(`/api/v1/lists/${id}`),
    enabled: Boolean(id) && ready,
  });
}

export function useSongLists(songId: string | undefined, enabled: boolean) {
  return useQuery({
    queryKey: keys.songLists(songId ?? ""),
    queryFn: () => apiFetch<{ list_ids: string[] }>(`/api/v1/songs/${songId}/lists`),
    enabled: Boolean(songId) && enabled,
  });
}
